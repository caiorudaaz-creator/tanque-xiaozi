// TANQUE: conversa com a placa (amiguinho v6) pelo Wi-Fi. Le o estado 5x por segundo, repassa os avisos da placa
// e oferece os movimentos. Quem manda no movimento e a placa; aqui so se pede.
import { pede } from './ponte.js';
import { cfg, salvaCfg, log, avisa, espera, guarda, guardado } from './nucleo.js';

export const tanque = {
  host: '',
  online: false,
  e: {},                  // ultimo /estado
  pose: { x: 0, y: 0, rumo: 0 },   // onde o app acha que o tanque esta (cm, graus; continua mesmo se a placa reiniciar)
  ultMov: 0,              // quando o app mandou o ultimo pedido que MEXE o corpo (esteiras ou rosto)
  ultPedido: 0,           // quando o app mandou o ultimo pedido (motor, cabeca, luz): tranco do proprio robo nao e toque
};
let falhas = 0, ultEvento = 0, ultT = 0, base = guardado('poseBase', { x: 0, y: 0, rumo: 0 });

async function get(caminho, espera_ = 1500) {
  if (!tanque.host) return null;
  if (!caminho.startsWith('/estado') && !caminho.startsWith('/eventos')) tanque.ultPedido = Date.now();
  if (/^\/(dirige|gira|anda|manobra|explora|rosto)/.test(caminho)) tanque.ultMov = Date.now();
  const r = await pede('tanque', { url: 'http://' + tanque.host + caminho, espera: espera_ });
  if (r.status !== 200) {
    if (caminho.startsWith('/estado') && ++falhas >= 3 && tanque.online) { tanque.online = false; avisa('tanque:online', false); log('placa sumiu'); }
    return null;
  }
  falhas = 0;
  try { return JSON.parse(r.texto); } catch (e) { return null; }
}

// ------------------------------------------------------------------ achar a placa
async function testa(host) {
  const r = await pede('tanque', { url: 'http://' + host + '/estado', espera: 1200 });
  if (r.status !== 200) return false;
  try { return !!JSON.parse(r.texto).v; } catch (e) { return false; }
}
export async function procura() {
  const candidatos = [];
  if (cfg.tanque) candidatos.push(cfg.tanque);
  const u = await pede('acha', {});
  if (u.status === 200) try { candidatos.unshift(JSON.parse(u.texto).ip); } catch (e) { }
  candidatos.push('192.168.4.1', 'tanque.local');
  for (const h of [...new Set(candidatos)]) {
    if (h && await testa(h)) {
      tanque.host = h;
      if (cfg.tanque !== h) { cfg.tanque = h; salvaCfg(); }
      log('placa encontrada em', h);
      return true;
    }
  }
  return false;
}

// ------------------------------------------------------------------ estado e avisos
function atualizaPose(e) {
  if (e.t < ultT) {   // a placa reiniciou: a odometria dela voltou a zero; continua de onde estava
    base = { ...tanque.pose }; guarda('poseBase', base);
    log('placa reiniciou; mapa continua de', base);
    avisa('tanque:reiniciou', e);
  }
  ultT = e.t;
  const r = base.rumo * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  tanque.pose = {
    x: base.x + e.x * c + e.y * s,
    y: base.y + e.y * c - e.x * s,
    rumo: base.rumo + (e.orumo || 0),
  };
}
async function lacoEstado() {
  while (true) {
    if (!tanque.host) { if (!await procura()) { await espera(3000); continue; } }
    const e = await get('/estado');
    if (e) {
      tanque.e = e;
      atualizaPose(e);
      if (!tanque.online) { tanque.online = true; avisa('tanque:online', true); }
      avisa('tanque:estado', e);
      if (e.ev > ultEvento) await lacoEventos();
    } else if (!tanque.online && falhas > 6) { tanque.host = ''; falhas = 0; }
    await espera(e ? 200 : 1000);
  }
}
async function lacoEventos() {
  const r = await get('/eventos?desde=' + ultEvento);
  if (!r) return;
  const primeiro = ultEvento === 0;
  ultEvento = r.seq;
  if (primeiro) return;                     // o que aconteceu antes do app ligar nao interessa
  for (const ev of r.ev) { log('placa:', ev.tipo, ev.txt); avisa('tanque:evento', ev); }
}
export function inicia() { lacoEstado(); }
export function guardaBase() { base = { ...tanque.pose }; guarda('poseBase', base); }

// ------------------------------------------------------------------ pedidos
const q = o => Object.entries(o).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
let ultDirige = 0;
export const dirige = (frente, giro) => { ultDirige = Date.now(); return get('/dirige?' + q({ f: Math.round(frente), g: Math.round(giro) }), 600); };
/** para. Se havia um /dirige a caminho, ele pode chegar depois do /para: manda parar de novo logo em seguida. */
export const para = async () => {
  const r = await get('/para');
  if (Date.now() - ultDirige < 800) setTimeout(() => get('/para'), 350);
  return r;
};
export const rosto = pos => get('/rosto?pos=' + Math.round(pos), 800);
export const rostoMeio = () => get('/rosto?meio=1', 800);
export const rostoGraus = g => get('/rosto?graus=' + Math.round(g), 800);   // calibracao e ajuste dos limites (a placa 6.5 nao deixa passar de 15..165)
export const rostoVel = v => get('/rosto?vel=' + Math.round(v), 800);
export const luz = (emo, ms = 3000) => get('/luz?' + q({ emo, ms }), 800);
export const luzEstado = estado => get('/luz?' + q({ estado }), 800);
export const olharLuz = (dx, ms = 1500) => get('/luz?' + q({ olhar: Math.round(dx), ms }), 800);
export const velocidade = v => get('/vel?v=' + Math.round(v));
export const ajustes = () => get('/ajustes');
export const ajuste = (k, v) => get('/ajuste?' + q({ k, v: Math.round(v) }));
export const ajustesPadrao = () => get('/ajustes/padrao');
export const cal = (teste, lado = 'esq', pct = 0) => get('/cal?' + q({ teste, lado, pct }));
export const calEstado = () => get('/cal');
export const calCancela = () => get('/cal?cancela=1');
export const wifi = () => get('/wifi');
export const wifiProcura = () => get('/wifi/procura');
export const wifiConecta = (s, p) => get('/wifi/conecta?' + q({ s, p }), 4000);
export const ps3Mac = m => get('/ps3/mac?m=' + encodeURIComponent(m));
export const ps3Mapa = (b, a, l1 = false) => get('/ps3/mapa' + (b ? '?' + q(l1 ? { b, a, l1: 1 } : { b, a }) : ''));
export const ps3MapaPadrao = () => get('/ps3/mapa?padrao=1');
export const imu = () => get('/imu', 600);                         // placa 6.5: giroscopio e acelerometro agora
export const corpo = sens => get('/corpo' + (sens ? '?sens=' + sens : ''));
/** distancia minima de obstaculos (cm): a placa nunca chega mais perto que isso andando para frente */
export const distanciaMinima = async cm => { await ajuste('distPara', cm); return ajuste('distLento', Math.min(200, Math.round(cm) + 30)); };
export const placaNova = () => !!tanque.e.v && parseFloat(tanque.e.v) >= 6.5;

/** pede um movimento e espera a placa terminar. Devolve como terminou: 'girou', 'andou', 'obstaculo', 'pego'... */
async function eEspera(caminho, limite, cancelado) {
  const r = await get(caminho);
  if (!r) return 'sem placa';
  const seq = r.movSeq, ate = Date.now() + limite;
  while (Date.now() < ate) {
    await espera(120);
    if (cancelado && cancelado()) { await para(); return 'cancelado'; }
    const e = tanque.e;
    if (e.movSeq < seq) continue;                  // estado lido antes do pedido chegar
    if (e.movSeq > seq) return 'outro movimento';
    if (e.mov === 'parado') return e.movFim || 'terminou';
  }
  await para();
  return 'demorou';
}
export const gira = (graus, cancelado) => (avisa('tanque:curva', { x: Math.sign(graus), y: 0 }), eEspera('/gira?graus=' + Math.round(graus), 15000, cancelado));
export const anda = (vel, ms, cancelado) => (vel < 0 && avisa('tanque:curva', { x: 0, y: 0.8 }), eEspera('/anda?' + q({ vel: Math.round(vel), ms: Math.round(ms) }), ms + 3000, cancelado));
export const manobra = (nome, cancelado) => eEspera('/manobra?nome=' + encodeURIComponent(nome), 20000, cancelado);
export const explora = () => get('/explora');

/** cm/s a 100% da velocidade (da calibracao); sem calibracao, um chute */
let tabela = null;
export async function cmsMaximo() {
  if (!tabela) tabela = await ajustes();
  return tabela && tabela.cms100 > 0 ? tabela.cms100 * (tabela.velMax || 100) / 100 : 40;
}
export function esqueceTabela() { tabela = null; }
/** anda uma distancia em cm (negativo = de re), pela odometria da placa */
export async function andaCm(cm, vel = 60, cancelado) {
  const v = Math.abs(vel) / 100 * (tanque.e.vel || 60) / 100 * await cmsMaximo();   // /anda e relativo a velocidade escolhida
  const ms = Math.abs(cm) / Math.max(5, v) * 1000;
  if (cm >= 0) return anda(Math.abs(vel), Math.min(20000, ms), cancelado);
  return reReta(Math.abs(vel), Math.min(20000, ms), cancelado);
}
/** re reta: a placa 6.4 corrige o rumo para o lado errado no /anda de re, entao o app dirige a re pelo /dirige,
 *  que segura o rumo pelo giroscopio do jeito certo (giro pedido 0 = manter o rumo). */
async function reReta(vel, ms, cancelado) {
  avisa('tanque:curva', { x: 0, y: 0.8 });
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    if (cancelado && cancelado()) { await para(); return 'cancelado'; }
    if (tanque.e.pego) { await para(); return 'pego'; }
    dirige(-vel, 0);
    await espera(200);
  }
  await para();
  return 'andou';
}
