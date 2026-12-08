// COMANDOS: a lista unica do que o amiguinho sabe fazer. A IA do XiaoZhi chama pelo MCP;
// algumas frases simples ("para!", "a arvore fica aqui", "cade a arvore?") tambem funcionam direto, sem esperar a IA.
// Acoes de movimento esperam a IA terminar de falar ("fala antes de agir") e uma nova cancela a anterior.
import { VERSAO, log, simples, ouve } from './nucleo.js';
import { pede, agora } from './ponte.js';
import { tanque } from './tanque.js';
import * as tq from './tanque.js';
import * as acoes from './acoes.js';
import { voz } from './voz.js';
import { visao, descreve, foto, aprendeRosto, coisasConhecidas } from './visao.js';
import { memoria } from './memoria.js';
import { mapa, vaiAte } from './mapa.js';
import { segue, alvoDoTexto } from './seguir.js';
import { emocao, emocoes } from './rosto.js';
import { musica } from './musica.js';
import { tuya } from './tuya.js';

const S = (props, req = []) => ({ type: 'object', properties: props, required: req });
const num = d => ({ type: 'number', description: d }), txt = d => ({ type: 'string', description: d });

// fim de uma atividade: conta como foi (so fala se terminou por conta propria)
const FIM = { cheguei: 'Cheguei!', perdi: 'Ih, perdi você de vista.', bloqueado: 'Não consegui passar, tem coisa no caminho.', pego: 'Opa, me pegaram!', 'nao conheco': '' };
function fimAtividade(r) { const f = FIM[r]; if (f) voz.diz(f, { forca: true }); return r; }

async function procuraPessoa(nome, ficha) {
  tq.rostoMeio();
  for (let i = 0; i < 12 && !ficha.cancelado; i++) {
    const r = visao.cena.rostos.find(f => !nome || simples(f.nome) === simples(nome));
    if (r) return 'achei';
    await tq.gira(30, () => ficha.cancelado);
    await new Promise(res => setTimeout(res, 700));
  }
  return ficha.cancelado ? 'cancelado' : 'ninguem';
}

export const FERRAMENTAS = [
  { nome: 'self.tanque.andar', desc: 'Anda para frente (cm positivo) ou de ré (negativo). O tanque para sozinho antes de bater.',
    params: S({ cm: num('distância em cm, -300 a 300') }, ['cm']), age: true,
    faz: a => acoes.comeca('andar', f => tq.andaCm(Math.max(-300, Math.min(300, +a.cm || 0)), 70, () => f.cancelado)) },
  { nome: 'self.tanque.girar', desc: 'Gira no lugar pelo giroscópio. Positivo = direita, negativo = esquerda. 360 = uma volta.',
    params: S({ graus: num('graus, -720 a 720') }, ['graus']), age: true,
    faz: a => acoes.comeca('girar', f => tq.gira(Math.max(-720, Math.min(720, +a.graus || 0)), () => f.cancelado)) },
  { nome: 'self.tanque.parar', desc: 'Para tudo na hora: movimento, seguir, explorar, dança.', params: S({}),
    faz: () => { acoes.para('pedido'); musica.danca(false); return 'parei'; } },
  { nome: 'self.tanque.cabeca', desc: 'Mexe a cabeça (rosto): olhar para cima, para o meio ou para baixo.',
    params: S({ para: { type: 'string', enum: ['cima', 'meio', 'baixo'] } }, ['para']), age: true,
    faz: a => a.para === 'meio' ? tq.rostoMeio() : tq.rosto(a.para === 'cima' ? 100 : 0) },
  { nome: 'self.tanque.manobra', desc: 'Faz uma manobra divertida.',
    params: S({ nome: { type: 'string', enum: ['danca', 'sacode', 'zigue', 'treme'] } }, ['nome']), age: true,
    faz: a => acoes.comeca('manobra', f => tq.manobra(a.nome, () => f.cancelado)) },
  { nome: 'self.tanque.velocidade', desc: 'Muda a velocidade do tanque (20 a 100%).', params: S({ pct: num('porcentagem') }, ['pct']),
    faz: async a => { await tq.velocidade(Math.max(20, Math.min(100, +a.pct || 60))); return 'velocidade ' + Math.round(+a.pct) + '%'; } },
  { nome: 'self.tanque.seguir', desc: 'Segue com a câmera e as esteiras: uma pessoa (nome ou "eu"), uma parte do corpo (mão, pé, rosto) ou uma coisa (bola, gato...). Continua até mandarem parar.',
    params: S({ alvo: txt('o que seguir') }, ['alvo']), age: true,
    faz: a => { const alvo = alvoDoTexto(a.alvo, memoria.pessoas().map(p => p.nome)); return acoes.comeca('seguir', f => segue(alvo, f).then(fimAtividade)); } },
  { nome: 'self.tanque.explorar', desc: 'Passeia sozinho pela casa desviando das coisas, desenhando o mapa.', params: S({}), age: true,
    faz: () => acoes.comeca('explorar', async f => {
      await tq.explora(); await new Promise(r => setTimeout(r, 700));
      const ate = Date.now() + 180000;   // 3 minutos e volta a ficar quieto
      while (!f.cancelado && tanque.e.mov === 'explora' && Date.now() < ate) await new Promise(r => setTimeout(r, 300));
      if (!f.cancelado) tq.para();
      return 'parou';
    }) },
  { nome: 'self.tanque.procurar_pessoa', desc: 'Gira procurando alguém (ou uma pessoa pelo nome) com a câmera.',
    params: S({ nome: txt('nome (opcional)') }), age: true,
    faz: a => acoes.comeca('procurar', f => procuraPessoa(a.nome, f).then(r => { if (r === 'achei') voz.diz(a.nome ? 'Achei você, ' + a.nome + '!' : 'Achei!', { forca: true }); else if (r === 'ninguem') voz.diz('Não achei ninguém.', { forca: true }); return r; })) },
  { nome: 'self.tanque.estado', desc: 'Bateria, distância na frente, se está andando, onde está no mapa.', params: S({}),
    faz: () => { const e = tanque.e; if (!tanque.online) return 'a placa do tanque não está conectada';
      return `bateria ${e.bat}%; obstáculo a ${e.dok ? e.d + ' cm' : '? cm'}; ${e.mov}; ${mapa.ondeEstou() ? 'perto de ' + mapa.ondeEstou() : 'posição ' + Math.round(tanque.pose.x) + ',' + Math.round(tanque.pose.y)}; giroscópio ${e.imu ? 'ok' : 'desligado'}`; } },
  { nome: 'self.mapa.marcar', desc: 'Guarda no mapa onde o tanque está agora: uma coisa ("a árvore de Natal fica aqui") ou um cômodo ("aqui é a sala").',
    params: S({ nome: txt('nome da coisa ou cômodo'), tipo: { type: 'string', enum: ['coisa', 'comodo'] } }, ['nome']),
    faz: a => { mapa.marcaAqui(a.nome, a.tipo === 'comodo' ? 'comodo' : 'coisa'); return 'guardei: ' + a.nome + ' fica aqui'; } },
  { nome: 'self.mapa.ir_ate', desc: 'Vai até uma coisa ou cômodo marcado no mapa ("cadê a árvore de Natal?", "vai para a cozinha").',
    params: S({ nome: txt('nome') }, ['nome']), age: true, antes: a => memoria.lugar(a.nome) ? '' : 'não sei onde fica ' + a.nome + '. Me leve até lá e diga "' + a.nome + ' fica aqui".',
    faz: a => acoes.comeca('ir até ' + a.nome, f => vaiAte(a.nome, f).then(fimAtividade)) },
  { nome: 'self.mapa.lugares', desc: 'Lista as coisas e cômodos marcados no mapa e onde estou.', params: S({}),
    faz: () => { const l = memoria.lugares(); return (l.length ? 'marcados: ' + l.map(x => x.nome + ' (' + Math.round(mapa.distancia(x) / 10) * 10 + ' cm daqui)').join(', ') : 'nada marcado ainda') + (mapa.ondeEstou() ? '. Estou perto de: ' + mapa.ondeEstou() : ''); } },
  { nome: 'self.camera.o_que_vejo', desc: 'O que a câmera vê agora, sem foto: pessoas (com nome se conheço) e coisas.', params: S({}), faz: () => descreve() },
  { nome: 'self.camera.take_photo', desc: 'Tira uma foto e pergunta a um modelo de visão (para ler, cores, detalhes).',
    params: S({ question: txt('pergunta sobre a foto') }, ['question']), faz: (a, ctx) => perguntaFoto(a.question, ctx) },
  { nome: 'self.pessoas.aprender_rosto', desc: 'Grava o rosto de quem está na frente da câmera com esse nome, para reconhecer depois.',
    params: S({ nome: txt('nome da pessoa') }, ['nome']),
    faz: async a => { emocao('curioso', 4000); const n = await aprendeRosto(a.nome); return 'aprendi o rosto de ' + a.nome + ' (' + n + ' fotos)'; } },
  { nome: 'self.memoria.lembrar', desc: 'Guarda para sempre algo que contaram (sobre uma pessoa ou geral).',
    params: S({ fato: txt('o que guardar'), pessoa: txt('de quem é (opcional)') }, ['fato']),
    faz: a => { if (a.pessoa) memoria.sobre(a.pessoa, a.fato); else memoria.lembra(a.fato); return 'guardei'; } },
  { nome: 'self.memoria.buscar', desc: 'Procura na memória permanente (pessoas, fatos, lugares).', params: S({ assunto: txt('assunto ou nome') }),
    faz: a => { const r = memoria.busca(a.assunto || ''); return r.length ? r.join('\n') : 'não lembro de nada sobre isso'; } },
  { nome: 'self.rosto.emocao', desc: 'Mostra uma emoção nos olhos e nas luzes.', params: S({ emocao: { type: 'string', enum: emocoes() } }, ['emocao']),
    faz: a => emocao(a.emocao, 5000) ? 'ok' : 'não conheço essa emoção' },
  { nome: 'self.musica.tocar', desc: 'Toca uma música no Spotify (nome, artista ou estilo).', params: S({ busca: txt('o que tocar') }, ['busca']), age: true,
    faz: a => musica.toca(a.busca) },
  { nome: 'self.musica.controlar', desc: 'Controla a música e a dança: pausa, continua, próxima, anterior, mais alto, mais baixo, dançar, parar de dançar.',
    params: S({ acao: { type: 'string', enum: ['pausa', 'continua', 'proxima', 'anterior', 'mais', 'menos', 'dancar', 'parar_danca'] } }, ['acao']),
    faz: a => a.acao === 'dancar' ? musica.danca(true) : a.acao === 'parar_danca' ? musica.danca(false) : musica.controla(a.acao) },
  { nome: 'self.casa.aparelho', desc: 'Liga ou desliga um aparelho da casa (Tuya/Smart Life) pelo nome; ou lista os aparelhos.',
    params: S({ nome: txt('nome do aparelho (vazio para listar)'), ligar: { type: 'boolean' } }),
    faz: async a => { if (!tuya.configurada()) return 'a casa inteligente não está configurada (Menu > Configurar > Casa)';
      if (!a.nome) return 'aparelhos: ' + (await tuya.lista()).map(d => d.nome + (d.online ? '' : ' (desligado da tomada)')).join(', ');
      return tuya.liga(a.nome, a.ligar !== false); } },
  { nome: 'self.audio.volume', desc: 'Volume do celular (0 a 100).', params: S({ pct: num('volume') }, ['pct']), faz: a => 'volume ' + musica.volume(+a.pct) + '%' },
];

// ------------------------------------------------------------------ foto para o servidor de visao do XiaoZhi
async function perguntaFoto(pergunta, ctx) {
  const v = (ctx && ctx.url) ? ctx : voz.visao;
  const jpeg = foto();
  if (!jpeg) return 'a câmera não está mandando imagem agora';
  if (!v || !v.url) return descreve() + ' (sem servidor de visão: descrição feita pelo celular)';
  const ids = JSON.parse(agora('ids')), cab = { 'Device-Id': ids.mac, 'Client-Id': ids.uuid };
  if (v.token) cab.Authorization = 'Bearer ' + v.token;
  emocao('curioso', 3000);
  const r = await pede('foto', { url: v.url, cab, pergunta: pergunta || 'O que você vê?', jpeg });
  return r.status === 200 ? r.texto : 'não consegui mandar a foto (' + r.status + '). Pelo celular: ' + descreve();
}

// ------------------------------------------------------------------ executar (vale para MCP, voz direta, menu)
let ultimo = { k: '', t: 0 };
export async function executa(nome, args = {}, ctx) {
  const f = FERRAMENTAS.find(x => x.nome === nome);
  if (!f) throw new Error('não conheço ' + nome);
  const k = nome + simples(JSON.stringify(args));
  if (f.age && ultimo.k === k && Date.now() - ultimo.t < 8000) return 'já estou fazendo isso';
  ultimo = { k, t: Date.now() };
  log('comando', nome, args);
  if (f.antes) { const recusa = f.antes(args); if (recusa) return recusa; }
  if (f.age) {
    acoes.depoisDaFala(() => f.faz(args, ctx));
    return 'combinado, vou fazer assim que você terminar de falar. Diga só uma frase curta (não repita o pedido).';
  }
  const r = await f.faz(args, ctx);
  return typeof r === 'string' ? r : 'ok';
}

// ------------------------------------------------------------------ MCP (o XiaoZhi chama as ferramentas por aqui)
const MCP_NOVO = '2026-07-28', MCP_ANTIGO = '2024-11-05', INFO = { name: 'amiguinho', version: VERSAO };
export function listaMcp() { return FERRAMENTAS.map(f => ({ name: f.nome, description: f.desc, inputSchema: f.params })); }
export async function mcp(p) {
  if (!p || p.jsonrpc !== '2.0' || p.id === undefined || p.id === null) return null;   // notificacao: sem resposta
  const prm = p.params || {}, versao = prm._meta && prm._meta['io.modelcontextprotocol/protocolVersion'];
  const res = result => ({ jsonrpc: '2.0', id: p.id, result: versao ? Object.assign({ resultType: 'complete' }, result, { _meta: { 'io.modelcontextprotocol/serverInfo': INFO } }) : result });
  const erro = (code, message, data) => ({ jsonrpc: '2.0', id: p.id, error: { code, message, data } });
  if (versao && versao !== MCP_NOVO) return erro(-32022, 'Unsupported protocol version', { supported: [MCP_NOVO, MCP_ANTIGO], requested: versao });
  switch (p.method) {
    case 'initialize': {
      const v = prm.capabilities && prm.capabilities.vision;
      if (v && v.url) { voz.visao = { url: v.url, token: v.token || '' }; log('servidor de visão disponível'); }
      return { jsonrpc: '2.0', id: p.id, result: { protocolVersion: MCP_ANTIGO, capabilities: { tools: {} }, serverInfo: INFO } };
    }
    case 'server/discover':
      if (!versao) return erro(-32602, 'Missing protocol metadata');
      return res({ supportedVersions: [MCP_NOVO, MCP_ANTIGO], capabilities: { tools: {}, extensions: { 'me.xiaozhi/vision': {} } }, ttlMs: 60000, cacheScope: 'private' });
    case 'tools/list': {
      const tools = listaMcp();
      return res(versao ? { tools, ttlMs: 60000, cacheScope: 'private' } : { tools });
    }
    case 'tools/call': {
      const ctxVisao = prm.extensions && prm.extensions['me.xiaozhi/vision'] || (prm._meta && prm._meta['me.xiaozhi/vision']);
      try {
        const texto = await executa(prm.name, prm.arguments || {}, ctxVisao);
        return res({ content: [{ type: 'text', text: String(texto) }], isError: false });
      } catch (e) {
        if (!FERRAMENTAS.find(x => x.nome === prm.name)) return erro(-32602, 'Unknown tool: ' + prm.name);
        return res({ content: [{ type: 'text', text: 'erro: ' + (e.message || e) }], isError: true });
      }
    }
    case 'ping': return res({});
    default: return erro(-32601, 'Method not found');
  }
}

// ------------------------------------------------------------------ frases que funcionam direto (sem esperar a IA)
// (os nomes saem com acento, do jeito que foram ditos)
const PARA = /^(para|pare|parar|chega|stop|fica parado|para tudo)$/;
const FICA_AQUI = /^(?:o |a |os |as )?(.+?) (?:fica|ficam|est[aá]|est[aã]o|mora) aqui$/;
const AQUI_E = /^aqui [eé] (?:o |a )?(.+)$/;
const CADE = /^(?:cad[eê]|onde (?:est[aá]|fica)|vai at[eé]|vai para|vai pra|me leva (?:at[eé]|para|pra)) (?:o |a |os |as )?(.+?)$/;
const COMODOS = /^(sala|cozinha|quarto|banheiro|varanda|corredor|escrit[oó]rio|lavanderia|garagem|quintal)\b/;
export function fraseDireta(dito) {
  const t = String(dito || '').toLowerCase().replace(/[.,!?¿¡]+/g, '').replace(/\s+/g, ' ').trim();
  if (PARA.test(simples(t))) { executa('self.tanque.parar'); return true; }
  let m;
  if ((m = AQUI_E.exec(t)) && COMODOS.test(m[1])) { executa('self.mapa.marcar', { nome: m[1], tipo: 'comodo' }); return true; }
  if ((m = FICA_AQUI.exec(t))) { executa('self.mapa.marcar', { nome: m[1], tipo: COMODOS.test(m[1]) ? 'comodo' : 'coisa' }); return true; }
  if ((m = CADE.exec(t)) && memoria.lugar(m[1])) { executa('self.mapa.ir_ate', { nome: m[1] }); return true; }
  return false;
}
ouve('voz:ouviu', fraseDireta);
export { coisasConhecidas };
