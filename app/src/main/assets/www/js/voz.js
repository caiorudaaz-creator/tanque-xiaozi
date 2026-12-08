// VOZ: conversa com o XiaoZhi (o "amiguinho" que ouve, pensa e fala).
// OTA -> (ativacao com codigo) -> WebSocket -> hello -> ouvir/falar. Ferramentas (MCP) vao para comandos.js.
import { agora, pede, aoEvento } from './ponte.js';
import { cfg, log, avisa, espera, guarda, guardado, VERSAO, simples } from './nucleo.js';
import { mic, saida } from './audio.js';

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
  if (voz.estado === 'ouvindo') return;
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
      break;
    case 'stt':
      if (!m.text || String(m.text).startsWith('(')) break;   // pedido do proprio app
      vai('pensando');
      avisa('voz:ouviu', m.text);
      break;
    case 'llm': if (m.emotion) avisa('voz:emocao', m.emotion); break;
    case 'tts':
      if (cortando && !dizendo) { if (m.state === 'stop') cortando = false; else saida.aceita(false); break; }
      if (m.state === 'start') { falaTerminou = false; dizendo = false; saida.aceita(true); vai('falando'); }
      else if (m.state === 'sentence_start' && m.text) { lembraDito(m.text); avisa('voz:frase', m.text); }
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
    avisa('voz:calou');
    if (cfg.conversaSempre) ouvir(); else vai('pausa');
  }
}, 120);

function ouvir() { manda({ type: 'listen', state: 'start', mode: 'auto' }); vai('ouvindo'); }
/** tocou no rosto: se estava falando, interrompe; se estava em pausa, volta a ouvir */
voz.toque = function () {
  if (voz.estado === 'desligado') return voz.liga();
  if (voz.estado === 'falando') { manda({ type: 'abort' }); saida.cala(); saida.aceita(false); ouvir(); }
  else if (voz.estado === 'pausa') ouvir();
};
/** o app cuidou do pedido sozinho: corta a resposta da IA (ela ia anunciar antes de fazer) */
let cortando = false, dizendo = false;
voz.corta = function () {
  if (!voz.conectado()) return;
  cortando = true; manda({ type: 'abort' }); saida.cala(); saida.aceita(false);
  setTimeout(() => { cortando = false; }, 6000);
  ouvir();
};
voz.conectado = () => ['ouvindo', 'pensando', 'falando', 'pausa'].includes(voz.estado);
voz.falando = () => voz.estado === 'falando' || saida.estado().tocando;
voz.nivel = () => saida.estado().nivel || 0;
/** espera terminar de falar (ou nem comecar). Usado para "falar antes de agir". */
voz.calada = async function (limiteMs = 15000) {
  const ate = Date.now() + limiteMs;
  await espera(150);
  while (Date.now() < ate && (voz.estado === 'pensando' || voz.falando())) await espera(100);
};

// ------------------------------------------------------------------ falar por conta propria
function lembraDito(texto) { recentes.set(simples(texto), Date.now()); }
/** o microfone ouviu o proprio robo? (frase parecida com algo que ele falou nos ultimos 10 s) */
voz.ecoDaPropria = function (ouvido) {
  const o = simples(ouvido).replace(/[^a-z0-9 ]/g, '');
  if (o.length < 4) return false;
  for (const [dito, t] of recentes) {
    if (Date.now() - t > 10000) continue;
    const d = dito.replace(/[^a-z0-9 ]/g, '');
    if (d.includes(o) || o.includes(d)) return true;
  }
  return false;
};
function disseHaPouco(texto, ms) { const t = recentes.get(simples(texto)); return t && Date.now() - t < ms; }
/** fala exatamente esta frase (com a voz do XiaoZhi; sem conexao, com a voz do celular). Nao repete a mesma frase em 60 s. */
voz.diz = function (texto, { forca = false } = {}) {
  dizendo = true; cortando = false;
  if (!texto || (!forca && disseHaPouco(texto, 60000))) return false;
  lembraDito(texto);
  avisa('voz:frase', texto);
  if (voz.conectado() && voz.estado !== 'falando') {
    return manda({ type: 'listen', state: 'detect', text: '(Fale exatamente esta frase, sem mudar nem acrescentar nada: "' + texto + '")' });
  }
  return agora('fala', { texto, tom: 1.25, vel: 1.0 }) === 'ok';
};
/** pedido escrito (pagina do outro celular): a IA trata como se tivessem falado */
voz.pede = function (texto) {
  if (!voz.conectado()) return false;
  avisa('voz:ouviu', texto);
  return manda({ type: 'listen', state: 'detect', text: texto });
};
/** conta algo para a IA responder do jeito dela (ex.: "apareceu o Pedro"). So se ninguem estiver conversando. */
voz.comenta = function (situacao) {
  if (!voz.conectado() || voz.estado !== 'ouvindo') return false;
  return manda({ type: 'listen', state: 'detect', text: '(' + situacao + ' Responda com uma frase curta, sem perguntas longas.)' });
};
