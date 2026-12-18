// VOZ: conversa com o XiaoZhi (o "amiguinho" que ouve, pensa e fala).
// OTA -> (ativacao com codigo) -> WebSocket -> hello -> ouvir/falar. Ferramentas (MCP) vao para comandos.js.
import { agora, pede, aoEvento } from './ponte.js';
import { cfg, log, avisa, espera, guarda, guardado, VERSAO, simples } from './nucleo.js';
import { mic, saida } from './audio.js';
import { dicaJeito } from './jeito.js';
import { memoria } from './memoria.js';

export const voz = {
  estado: 'desligado',     // desligado | conectando | ativar | ouvindo | pensando | falando
  codigo: '',              // codigo de ativacao para digitar no xiaozhi.me
  erro: '',
  visao: null,             // {url, token} do servidor de visao do XiaoZhi
  mcp: null,               // (payload) => Promise<resposta>  (ligado por inicio.js)
};
let ids = null, conexao = guardado('conexao', {}), sessao = '', querLigado = false, tentativas = 0, timerReconecta = 0, timerHello = 0;
let falaTerminou = true;
const recentes = new Map();   // frases ditas ha pouco (nao repetir)

function vai(e) {
  if (voz.estado === e) return;
  voz.estado = e;
  mic.envia = e === 'ouvindo' ? b => agora('wsAudio', { b64: base64(b) }) : null;
  avisa('voz:estado', e);
}
const base64 = b => { let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); };
function manda(o) { if (sessao && o.session_id === undefined) o.session_id = sessao; return agora('wsTexto', { t: JSON.stringify(o) }) === 'ok'; }

// ------------------------------------------------------------------ OTA e ativacao
function cabecalhos() {
  return { 'Device-Id': ids.mac, 'Client-Id': ids.uuid, 'Activation-Version': '1', 'User-Agent': 'bread-compact-wifi/' + VERSAO, 'Accept-Language': 'pt-BR', 'Content-Type': 'application/json' };
}
function corpoOta() {
  return JSON.stringify({
    version: 2, language: 'pt-BR', flash_size: 4194304, minimum_free_heap_size: '100000',
    mac_address: ids.mac, uuid: ids.uuid, chip_model_name: 'esp32', chip_info: { model: 1, cores: 2, revision: 3, features: 50 },
    application: { name: 'xiaozhi', version: VERSAO, compile_time: 'Dec 08 2026T00:00:00Z', idf_version: 'v5.4', elf_sha256: '0'.repeat(64) },
    partition_table: [], ota: { label: 'ota_0' },
    board: { type: 'bread-compact-wifi', name: 'tanque-amiguinho', mac: ids.mac },
    protocol: { features: { mcp: true } },
  });
}
async function pegaEndereco() {
  if (conexao.mac === ids.mac && conexao.ota === cfg.ota && conexao.url) return true;
  const r = await pede('http', { metodo: 'POST', url: cfg.ota, cab: cabecalhos(), corpo: corpoOta() });
  if (r.status !== 200) { voz.erro = r.status ? 'o servidor recusou (' + r.status + ')' : 'sem internet'; log('OTA:', r.status, String(r.texto).slice(0, 300)); return false; }
  let j; try { j = JSON.parse(r.texto); } catch (e) { voz.erro = 'resposta estranha do servidor'; return false; }
  if (j.activation && j.activation.code) return (await ativa(j.activation.code)) && pegaEndereco();
  if (!j.websocket || !j.websocket.url) { voz.erro = 'o servidor não ofereceu conexão'; return false; }
  conexao = { mac: ids.mac, ota: cfg.ota, url: j.websocket.url, token: j.websocket.token || '' };
  guarda('conexao', conexao);
  return true;
}
async function ativa(codigo) {
  voz.codigo = codigo; vai('ativar');
  log('ativação: digite o código', codigo, 'em xiaozhi.me');
  const url = cfg.ota.replace(/\/?$/, '/') + 'activate';
  for (let i = 0; i < 100 && querLigado; i++) {
    const r = await pede('http', { metodo: 'POST', url, cab: cabecalhos(), corpo: '{}' });
    if (r.status === 200) { voz.codigo = ''; log('ativado!'); return true; }
    await espera(3000);
  }
  voz.codigo = '';
  return false;
}

// ------------------------------------------------------------------ ligar / desligar
voz.liga = async function () {
  querLigado = true;
  clearTimeout(timerReconecta);
  if (!['desligado'].includes(voz.estado)) return;
  vai('conectando'); voz.erro = '';
  try {
    ids = ids || JSON.parse(agora('ids'));
    await mic.inicia();
    if (!await pegaEndereco()) throw new Error(voz.erro || 'não deu');
    const cab = { 'Protocol-Version': '1', 'Device-Id': ids.mac, 'Client-Id': ids.uuid };
    if (conexao.token) cab.Authorization = conexao.token.includes(' ') ? conexao.token : 'Bearer ' + conexao.token;
    agora('wsAbre', { url: conexao.url, cab });
    clearTimeout(timerHello);
    timerHello = setTimeout(() => { if (voz.estado === 'conectando') { voz.erro = 'o servidor não respondeu'; agora('wsFecha'); caiu(); } }, 12000);
  } catch (e) {
    voz.erro = String(e.message || e); log('voz:', voz.erro); caiu();
  }
};
voz.desliga = function () {
  querLigado = false; clearTimeout(timerReconecta);
  agora('wsFecha'); saida.cala(); vai('desligado');
};
function caiu() {
  vai('desligado'); saida.cala(); sessao = '';
  if (!querLigado) return;
  const ms = Math.min(60000, 2000 * 2 ** tentativas++);
  log('reconectando em', Math.round(ms / 1000), 's');
  timerReconecta = setTimeout(() => voz.liga(), ms);
}

aoEvento('ws:aberto', () => {
  manda({ type: 'hello', version: 1, features: { mcp: true }, transport: 'websocket', audio_params: { format: 'opus', sample_rate: 16000, channels: 1, frame_duration: 60 } });
});
aoEvento('ws:fechou', motivo => {
  log('conexão fechou:', motivo);
  if (/401|403/.test(motivo)) { conexao = {}; guarda('conexao', conexao); }
  caiu();
});
aoEvento('ws:audio', b64 => {
  if (voz.estado === 'ouvindo' || saida.bloqueada) return;
  const s = atob(b64), b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  saida.pacote(b);
});
aoEvento('ws:texto', async t => {
  let m; try { m = JSON.parse(t); } catch (e) { return; }
  switch (m.type) {
    case 'hello':
      clearTimeout(timerHello); sessao = m.session_id || ''; tentativas = 0;
      saida.inicia((m.audio_params && m.audio_params.sample_rate) || 24000);
      log('conectado ao XiaoZhi');
      avisa('voz:conectou');
      ouvir();
      setTimeout(lembraTudo, 800);
      break;
    case 'stt':
      if (!m.text || String(m.text).startsWith('(')) break;   // pedido do proprio app
      const lixo = voz.ecoDaPropria(m.text) ? 'era a minha própria voz' : ouvidoLixo(m.text);
      if (lixo) {   // eco da propria voz ou "alucinacao" do reconhecimento no barulho: nao responde
        log(lixo + ', ignorei:', m.text);
        aguardando = 0; manda({ type: 'abort' }); saida.cala(); seguraResposta(); ouvir();
        break;
      }
      cortando = false; aguardando = 0; silencioAte = 0; saida.segura(false); vai('pensando');
      const certo = voz.corrige(m.text);
      memoria.anota('pessoa', certo);
      avisa('voz:ouviu', certo);
      if (certo !== m.text && !cortando && voz.estado === 'pensando') {   // o app nao cuidou sozinho: a IA responde ao texto corrigido
        log('corrigi o que ouvi:', m.text, '->', certo);
        manda({ type: 'abort' }); saida.cala();
        manda({ type: 'listen', state: 'detect', text: certo }); aguardando = Date.now() + 6000;
      }
      break;
    case 'llm': if (m.emotion) avisa('voz:emocao', m.emotion); break;
    case 'tts':
      if (m.state === 'start') { aguardando = 0; if (enviadoEm) { lat.resposta.push(Date.now() - enviadoEm); if (lat.resposta.length > 50) lat.resposta.shift(); enviadoEm = 0; } }
      if (cortando && !dizendo) { if (m.state !== 'stop') saida.aceita(false); else silencioAte = 0; break; }   // a IA ia anunciar o que o app ja esta fazendo
      if (m.state === 'start') { falaTerminou = false; dizendo = false; saida.segura(false); saida.aceita(true); vai('falando'); }
      else if (m.state === 'sentence_start' && m.text) { lembraDito(m.text); avisa('voz:frase', m.text); memoria.anota('eu', m.text); }
      else if (m.state === 'stop') falaTerminou = true;
      break;
    case 'mcp':
      if (voz.mcp && m.payload) {
        const resp = await voz.mcp(m.payload);
        if (resp) manda({ type: 'mcp', payload: resp });
      }
      break;
    case 'alert': log('XiaoZhi avisa:', m.message || m.status || ''); break;
    default: break;
  }
});
// a fala so acabou quando o som parou de tocar
setInterval(() => {
  if (voz.estado === 'falando' && falaTerminou && !saida.estado().tocando) {
    avisa('voz:calou'); calouEm = Date.now();
    if (cfg.conversaSempre) ouvirDepois(); else vai('pausa');
  }
}, 120);

function ouvir() { clearTimeout(tOuvir); manda({ type: 'listen', state: 'start', mode: 'auto' }); vai('ouvindo'); }
// depois de falar, espera o finalzinho do som sair do alto-falante (e o eco morrer) antes de abrir o microfone:
// senao o servidor ouve o proprio robo e responde a ele mesmo ("duas pessoas conversando")
let tOuvir = 0;
function ouvirDepois() { vai('pausa'); clearTimeout(tOuvir); tOuvir = setTimeout(() => { if (voz.estado === 'pausa') ouvir(); }, 450); }

// ------------------------------------------------------------------ escuta continua: da para interromper enquanto ele fala
// O microfone nunca para. Enquanto o robo fala, compara o que entra no microfone com o que sai no alto-falante:
// o eco da propria voz e proporcional ao que sai (aprende essa proporcao); voz de gente por cima passa do limite
// por ~0,3 s seguidos -> corta a fala e ja comeca a ouvir, mandando junto o comecinho gravado (nao perde a 1a palavra).
let somAlto = 0, alto = 0, ecoK = guardado('ecoK', 1), ultFala = 0;
mic.aoQuadro = m => {
  if (voz.estado === 'ouvindo' && (mic.temVoz || m > 0.3)) { if (++somAlto >= 3) ultGente = Date.now(); } else somAlto = 0;   // tem gente falando (porteiro de voz): o app nao fala por cima
  if (voz.estado !== 'falando' || cfg.interromper === false) { alto = 0; ultFala = 0; return; }
  const s = saida.estado().nivel || 0, agoraMs = Date.now();
  if (!ultFala) ultFala = agoraMs;
  if (s > 0.03) {                                   // aprende o eco: desce rapido, sobe devagar (gente falando nao ensina eco)
    const r = Math.min(3, m / s);
    ecoK = r < ecoK ? ecoK * 0.8 + r * 0.2 : ecoK * 0.995 + r * 0.005;
  }
  const limiar = Math.max(0.1, s * ecoK * 2.2 + 0.05);
  alto = m > limiar && (mic.temVoz || cfg.porteiroVoz === false) ? alto + 1 : Math.max(0, alto - 2);   // so voz interrompe (palma e motor nao)
  if (alto >= 6 && agoraMs - ultFala > 800) { alto = 0; interrompe(); }   // ~0,36 s de voz de gente por cima
};
let ecoGuardado = ecoK;
setInterval(() => { if (Math.abs(ecoK - ecoGuardado) > 0.05) guarda('ecoK', (ecoGuardado = Math.max(0.05, Math.min(2, ecoK)))); }, 15000);
function interrompe() {
  log('interrompeu a fala');
  manda({ type: 'abort' }); saida.cala(); saida.aceita(false);
  dizendo = false; cortando = false; falaTerminou = true; aguardando = 0;
  for (let i = fila.length - 1; i >= 0; i--) if (!fila[i].ja) fila.splice(i, 1);   // quem interrompeu quer falar: reacoes e comentarios perdem a hora (o "pronto" de uma acao fica)
  const antes = mic.preRoll();
  ouvir();
  for (const b of antes.slice(-5)) agora('wsAudio', { b64: base64(b) });
  avisa('voz:interrompeu');
}
/** tocou no rosto: se estava falando, interrompe; se estava em pausa, volta a ouvir */
voz.toque = function () {
  if (voz.estado === 'desligado') return voz.liga();
  if (voz.estado === 'falando') interrompe();
  else if (voz.estado === 'pausa') ouvir();
};
/** o app cuidou do pedido sozinho: corta a resposta da IA (ela ia anunciar antes de fazer) */
let cortando = false, dizendo = false, tCorta = 0;
function seguraResposta() {
  cortando = true; saida.segura(true);
  clearTimeout(tCorta); tCorta = setTimeout(() => { cortando = false; saida.segura(false); }, 20000);   // ate o app falar o "pronto" (ou 20 s)
}
voz.corta = function () {
  if (!voz.conectado()) return;
  manda({ type: 'abort' }); saida.cala(); saida.aceita(false); seguraResposta(); aguardando = 0;
  ouvir();
};
voz.conectado = () => ['ouvindo', 'pensando', 'falando', 'pausa'].includes(voz.estado);
voz.falando = () => voz.estado === 'falando' || saida.estado().tocando;
voz.nivel = () => saida.estado().nivel || 0;
/** espera terminar de falar (ou nem comecar). Usado para "falar antes de agir". */
voz.calada = async function (limiteMs = 15000) {
  const ate = Date.now() + limiteMs;
  await espera(150);
  while (Date.now() < ate && (voz.estado === 'pensando' || voz.falando() || fila.length || Date.now() < aguardando)) await espera(100);
};

// ------------------------------------------------------------------ falar por conta propria (fila unica)
// TUDO que o app quer falar passa por aqui e sai com a voz do XiaoZhi, uma coisa de cada vez:
// - nunca fala por cima dele mesmo (pensando, falando, som ainda saindo, esperando a resposta de um pedido);
// - nunca fala por cima de gente falando;
// - o que perdeu a hora (ex.: reacao a uma sacudida de 5 s atras) e descartado, nao fica acumulando;
// - nao existe mais a voz do celular (Android): sem conexao com o XiaoZhi, a frase so aparece na tela.
const fila = [];
let aguardando = 0, ultGente = 0, calouEm = 0, silencioAte = 0, enviadoEm = 0;
const lat = { fila: [], resposta: [] };   // ms: esperando na fila; do envio ate o XiaoZhi comecar a falar
const media = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0;
/** quanto o app demora para falar: tempo na fila e tempo ate o XiaoZhi comecar a responder (media das ultimas 50) */
voz.latencia = () => ({ fila: media(lat.fila), resposta: media(lat.resposta), n: lat.fila.length });
function lembraDito(texto) { recentes.set(simples(texto), Date.now()); }
const ocupada = idade => {
  const t = Date.now();
  return voz.estado === 'pensando' || voz.estado === 'falando' || saida.estado().tocando || t < aguardando || t < silencioAte || t - calouEm < 500
    || (t - ultGente < 1000 && idade < 1500);
};
function despacha() {
  const t = Date.now();
  while (fila.length && t - fila[0].t > fila[0].validade) { log('perdeu a hora, não falei:', fila[0].mostra || fila[0].texto); fila.shift(); }
  if (!fila.length || !voz.conectado() || ocupada(t - fila[0].t)) return;
  const it = fila.shift();
  if (it.mostra) { lembraDito(it.mostra); avisa('voz:frase', it.mostra); }
  if (it.libera) { dizendo = true; cortando = false; saida.segura(false); }
  aguardando = t + 6000;   // ate a resposta comecar (tts start) ou 6 s
  lat.fila.push(t - it.t); if (lat.fila.length > 50) lat.fila.shift(); enviadoEm = t;
  if (!manda({ type: 'listen', state: 'detect', text: it.texto })) aguardando = 0;
}
setInterval(despacha, 120);
const REACOES = ['sentidos', 'toque', 'colo', 'comenta', 'reacao'];
function enfileira(it) {
  it.t = Date.now();
  if (it.grupo) for (let i = fila.length - 1; i >= 0; i--) if (fila[i].grupo === it.grupo) fila.splice(i, 1);   // so a mais nova do mesmo tipo
  if (it.ja) {   // fala que tem hora certa (jogo, confirmacao de pedido): passa na frente e as reacoes pendentes saem
    for (let i = fila.length - 1; i >= 0; i--) if (REACOES.includes(fila[i].grupo)) fila.splice(i, 1);
    const p = fila.findIndex(x => !x.ja); fila.splice(p < 0 ? fila.length : p, 0, it);
  } else fila.push(it);
  while (fila.length > 4) fila.shift();
  despacha();
  return true;
}
voz.fila = () => fila.map(x => x.mostra || x.texto);
/** o microfone ouviu o proprio robo? (frase parecida com algo que ele falou nos ultimos 12 s) */
// frases que o reconhecimento "inventa" no barulho (vem dos videos com que ele foi treinado)
const ALUCINA = /legenda|amara\.org|obrigad[oa] por assistir|inscreva-se|se inscreva|deixe seu like|ative o sininho|transcri[cç][aã]o|^\W*(m+|h+m+|a+h+|e+h+)\W*$/i;
function ouvidoLixo(t) {
  const s = simples(t).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return 'vazio';
  if (ALUCINA.test(t) || ALUCINA.test(s)) return 'frase típica de ruído';
  const p = s.split(' ');
  if (p.length >= 4 && new Set(p).size <= p.length / 3) return 'palavra repetida (ruído)';
  return '';
}
const palavrasDe = t => new Set(simples(t).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 1));
voz.ecoDaPropria = function (ouvido) {
  // parecido demais (palavras em comum) com algo que ele falou nos ultimos 12 s
  const po = palavrasDe(ouvido);
  if (po.size >= 5) for (const [dito, t] of recentes) {   // 5+ palavras: resposta curta da pessoa ("brincar de estátua") nao conta
    if (Date.now() - t > 8000) continue;
    const pd = palavrasDe(dito); let comum = 0; for (const w of po) if (pd.has(w)) comum++;
    if (comum / po.size >= 0.8) return true;
  }
  const o = simples(ouvido).replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  if (o.length < 4) return false;
  const palavras = o.split(' ').length;
  for (const [dito, t] of recentes) {
    if (Date.now() - t > 8000) continue;
    const d = dito.replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
    if (d.length >= 12 && o.includes(d)) return true;          // ouviu a frase inteira dele
    if (palavras >= 5 && d.includes(o)) return true;           // ouviu um pedaco grande (5+ palavras) do que ele disse
  }
  return false;
};
function disseHaPouco(texto, ms) { const t = recentes.get(simples(texto)); return t && Date.now() - t < ms; }
const naFila = texto => fila.some(x => x.mostra && simples(x.mostra) === simples(texto));
/** fala exatamente esta frase com a voz do XiaoZhi, assim que puder. Nao repete a mesma frase em 60 s.
 *  validade: ms que ainda vale a pena falar (depois disso e descartada). grupo: so a mais nova do grupo fica na fila. */
voz.diz = function (texto, { forca = false, validade = 12000, grupo = '' } = {}) {
  if (!texto || naFila(texto) || (!forca && disseHaPouco(texto, 60000))) return false;
  if (!voz.conectado() && !querLigado) { lembraDito(texto); avisa('voz:frase', texto); return false; }
  return enfileira({ texto: '(Fale exatamente esta frase, sem mudar nem acrescentar nada: "' + texto + '")', mostra: texto, libera: true, validade, grupo, ja: forca });
};
/** algo aconteceu com ele (pancada, sacudida, colo...): o XiaoZhi reage com as palavras e o jeito dele.
 *  exemplo: uma frase do tipo certo, para guiar o tom. Reacao vale pouco tempo (padrao 4 s): se ele estiver falando, perde. */
voz.reage = function (situacao, exemplo, { validade = 4000, grupo = 'reacao' } = {}) {
  if (!voz.conectado()) { if (!querLigado && exemplo) avisa('voz:frase', exemplo); return false; }
  return enfileira({ texto: '(Aconteceu agora: ' + situacao + ' Reaja do seu jeito, numa frase curta e natural, parecida com: "' + exemplo + '". Não agradeça à toa, não faça perguntas longas. ' + dicaJeito() + ')', libera: true, validade, grupo });
};
/** pedido escrito (pagina do outro celular): a IA trata como se tivessem falado */
voz.pede = function (texto) {
  if (!voz.conectado()) return false;
  avisa('voz:ouviu', texto);
  return enfileira({ texto, libera: true, validade: 30000 });
};
/** manda um pedido para a IA responder (mesmo logo depois do app cortar a resposta dela) */
voz.conta = function (texto) {
  if (!voz.conectado()) return false;
  return enfileira({ texto, libera: true, validade: 15000 });
};
/** conta algo para a IA responder do jeito dela (ex.: "apareceu o Pedro"). So se ninguem estiver conversando. */
voz.comenta = function (situacao) {
  if (!voz.conectado() || voz.estado !== 'ouvindo' || fila.length || ocupada(0)) return false;
  return enfileira({ texto: '(' + situacao + ' Responda com uma frase curta, sem perguntas longas. ' + dicaJeito() + ')', libera: true, validade: 3000, grupo: 'comenta' });
};

// ------------------------------------------------------------------ memoria persistente na conversa
// Assim que conecta, conta para o XiaoZhi (sem ele falar nada) quem ele conhece, o que contaram e como foi a ultima conversa.
// A resposta dele a isso e cortada (nao toca). Assim ele "lembra" mesmo depois de desligar o app ou trocar de sessao.
function lembraTudo() {
  if (!voz.conectado() || voz.estado === 'pensando' || voz.estado === 'falando') return;
  const r = memoria.resumo();
  if (!r) return;
  seguraResposta(); silencioAte = Date.now() + 8000;
  manda({ type: 'listen', state: 'detect', text: '(MEMÓRIA, só para você saber; NÃO comente nada disso agora, responda apenas "ok". ' + r + ' Use isso naturalmente quando for útil na conversa.)' });
  log('memória enviada ao XiaoZhi:', r.length, 'letras');
}
voz.lembraTudo = lembraTudo;

// ------------------------------------------------------------------ ouvido: correcoes de palavras que o reconhecimento erra
const escapa = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** troca as palavras/expressoes cadastradas (Menu > Amiguinho > Ouvido). Sem diferenca de maiusculas; palavra inteira. */
voz.corrige = function (texto) {
  let t = String(texto || '');
  const c = cfg.correcoes || {};
  for (const errado of Object.keys(c).sort((a, b) => b.length - a.length)) {
    if (!errado.trim() || !c[errado]) continue;
    const re = new RegExp('(^|[^\\p{L}\\p{N}])' + escapa(errado.trim()) + '(?=$|[^\\p{L}\\p{N}])', 'giu');
    t = t.replace(re, (x, antes) => antes + c[errado]);
  }
  return t;
};
