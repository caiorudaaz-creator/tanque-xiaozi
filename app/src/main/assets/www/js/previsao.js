// PREVISAO: onde o alvo (pessoa ou coisa) vai estar, a partir de cada quadro da camera.
// Guarda o alvo "no mundo", nao na imagem: angulo de lado (rumo do tanque + posicao na imagem), altura em
// unidades da cabeca (posicao do servo 0..100 + posicao na imagem) e distancia. Um filtro alfa-beta (posicao +
// velocidade) suaviza o ruido do detector e preve para frente. Dai sai quanto virar as esteiras e onde por a cabeca,
// sempre dentro dos limites (cabeca 0..100 = limites calibrados na placa; giro e velocidade limitados).
import { limita, ouve } from './nucleo.js';
import { tanque } from './tanque.js';

export const CAMPO = 62;     // graus que a camera ve de lado a lado
export const CAMPO_V = 48;   // graus de cima a baixo
let eT = 0;
ouve('tanque:estado', e => { eT = Date.now(); aprendeCabeca(e); });
/** rumo de agora: o /estado chega 5x/s; no meio, soma o que o giroscopio diz que girou (taxa, graus/s) */
export function rumoAgora() {
  const e = tanque.e, dt = eT ? Math.min(0.3, (Date.now() - eT) / 1000) : 0;
  return (e.rumo || 0) + (e.taxa || 0) * dt;
}
const norm = g => ((g % 360) + 540) % 360 - 180;

// quantos graus a cabeca sobe por unidade de posicao (0..100): aprende com o /estado da placa (rostoGraus)
let grausPorPos = 0.6, amostras = [];
export function aprendeCabeca(e) {
  if (typeof e.rostoGraus !== 'number' || typeof e.rosto !== 'number') return;
  const u = amostras[amostras.length - 1];
  if (u && Math.abs(u.p - e.rosto) < 8) return;
  amostras.push({ p: e.rosto, g: e.rostoGraus }); if (amostras.length > 30) amostras.shift();
  if (amostras.length < 4) return;
  const n = amostras.length, mp = amostras.reduce((s, a) => s + a.p, 0) / n, mg = amostras.reduce((s, a) => s + a.g, 0) / n;
  let num = 0, den = 0; for (const a of amostras) { num += (a.p - mp) * (a.g - mg); den += (a.p - mp) ** 2; }
  if (den > 200) grausPorPos = limita(Math.abs(num / den), 0.2, 2);
}
export const cabecaGrausPorPos = () => grausPorPos;

/** um rastreador por alvo */
export function novoRastreador() {
  // alfa/beta: quanto acredita na medida nova (posicao) e quanto corrige a velocidade
  const A = 0.55, B = 0.25;
  const r = { ok: false, t: 0, az: 0, vAz: 0, el: 50, vEl: 0, dist: 0, vDist: 0, n: 0, visto: 0 };
  /** mede: x, y (0..1 na imagem, ponto de vista do robo), dist (cm, opcional), rumo e cabeca de quando o quadro foi tirado */
  r.mede = function (x, y, dist, t = Date.now(), rumo = rumoAgora(), cabeca = tanque.e.rosto ?? 50) {
    const az = rumo + (x - 0.5) * CAMPO, el = cabeca + (0.5 - y) * CAMPO_V / grausPorPos;
    if (!r.ok || t - r.visto > 1500) {   // primeira vez (ou sumiu muito tempo): comeca do zero
      Object.assign(r, { ok: true, t, az, vAz: 0, el, vEl: 0, dist: dist || 0, vDist: 0, n: 1, visto: t });
      return r;
    }
    const dt = Math.max(0.02, (t - r.t) / 1000);
    const pAz = r.az + r.vAz * dt, pEl = r.el + r.vEl * dt, pD = r.dist + r.vDist * dt;
    const eAz = norm(az - pAz), eEl = el - pEl;
    r.az = pAz + A * eAz; r.vAz = limita(r.vAz + B * eAz / dt, -150, 150);
    r.el = pEl + A * eEl; r.vEl = limita(r.vEl + B * eEl / dt, -80, 80);
    if (dist) { const eD = dist - (r.dist ? pD : dist); r.dist = (r.dist ? pD : dist) + A * eD; r.vDist = limita(r.vDist + B * eD / dt, -150, 150); }
    r.t = t; r.visto = t; r.n++;
    return r;
  };
  /** onde vai estar daqui a s segundos (sem ver: a pessoa costuma desacelerar, entao a velocidade vai sumindo) */
  r.preve = function (s = 0) {
    const desde = (Date.now() - r.t) / 1000 + s, tau = 1.2;
    const k = tau * (1 - Math.exp(-desde / tau));   // integral da velocidade que decai
    return { az: r.az + r.vAz * k, el: limita(r.el + r.vEl * k, -30, 130), dist: r.dist ? Math.max(20, r.dist + r.vDist * k) : 0, incerteza: 5 + 25 * desde };
  };
  /** comando para centralizar o alvo previsto daqui a lat s: giro (-100..100), cabeca (0..100), erro em graus */
  r.comando = function (lat = 0.18, limGiro = 60) {
    const p = r.preve(lat), erro = norm(p.az - rumoAgora());
    // proporcional ao erro + o quanto o alvo anda de lado (quem anda de lado sai do quadro: vira junto)
    let giro = Math.abs(erro) < 3 ? 0 : erro * 2.3 + r.vAz * 0.35;
    giro = limita(giro, -limGiro, limGiro);
    return { giro, cabeca: limita(p.el, 0, 100), erro, dist: p.dist };
  };
  return r;
}
