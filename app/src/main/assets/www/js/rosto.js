// ROSTO na tela do celular: so os dois olhos quadrados (sem boca), com brilho em volta e a cor de cada emocao.
// Piscar natural (as vezes duplo), olhar com "mola", respiracao, pulso com a voz. A mesma emocao vai para os LEDs da placa.
// A tela fica virada para a frente do robo: a direita do robo e a ESQUERDA da tela.
import { limita, ouve } from './nucleo.js';
import * as tq from './tanque.js';

// p = [largura, altura, palpebra de cima do lado de FORA, palpebra de cima do lado de DENTRO, palpebra de baixo (sobe no meio), deslocamento vertical]
const EMOCOES = {
  normal:     { p: [1.0, 1.0, 0, 0, 0, 0],             c: '#2DD4BF', led: 'normal' },
  feliz:      { p: [1.0, 1.0, 0, 0, 0.42, -0.04],      c: '#34D399', led: 'feliz' },
  rindo:      { p: [1.1, 0.9, 0, 0, 0.66, -0.06],      c: '#34D399', led: 'rindo' },
  triste:     { p: [1.0, 0.9, 0.5, 0.05, 0, 0.08],     c: '#60A5FA', led: 'triste' },
  bravo:      { p: [1.0, 0.95, 0.05, 0.55, 0, 0.02],   c: '#F87171', led: 'bravo' },
  surpresa:   { p: [1.15, 1.3, 0, 0, 0, -0.05],        c: '#FBBF24', led: 'surpresa' },
  assustado:  { p: [0.8, 1.2, 0.12, 0.3, 0, 0],        c: '#FCD34D', led: 'assustado' },
  sono:       { p: [1.0, 1.0, 0.58, 0.58, 0, 0.04],    c: '#A78BFA', led: 'sono' },
  cansado:    { p: [1.0, 0.9, 0.55, 0.3, 0.1, 0.08],   c: '#94A3B8', led: 'cansado' },
  amor:       { p: [1.0, 1.0, 0, 0, 0, 0],             c: '#F472B6', led: 'amor' },
  piscadinha: { p: [1.0, 1.0, 0, 0, 0.3, 0],           c: '#2DD4BF', led: 'piscadinha' },
  tonto:      { p: [0.85, 0.85, 0, 0, 0, 0],           c: '#C084FC', led: 'surpresa' },
  curioso:    { p: [1.0, 1.0, 0, 0, 0, -0.03],         c: '#2DD4BF', led: 'curioso' },
  pensando:   { p: [1.0, 0.92, 0.18, 0.18, 0, -0.02],  c: '#2DD4BF', led: 'curioso' },
  dormindo:   { p: [1.05, 0.06, 0, 0, 0, 0.1],         c: '#818CF8', led: 'sono' },
};
const DO_XIAOZHI = { neutral: 'normal', happy: 'feliz', laughing: 'rindo', funny: 'rindo', sad: 'triste', crying: 'triste', angry: 'bravo',
  surprised: 'surpresa', shocked: 'surpresa', loving: 'amor', embarrassed: 'assustado', confident: 'feliz', cool: 'piscadinha', delicious: 'feliz',
  kissy: 'amor', winking: 'piscadinha', relaxed: 'feliz', sleepy: 'sono', silly: 'rindo', confused: 'tonto', thinking: 'pensando', curious: 'curioso' };

export const rosto = {
  emocao: 'normal', ate: 0, dormindo: false, curiosoAte: 0,
  nivel: () => 0,                 // voz saindo (0..1): os olhos pulsam
};
const est = { P: EMOCOES.normal.p.slice(), olhar: 0, olharY: 0, vx: 0, vy: 0, alvoX: 0, alvoY: 0, olharAte: 0,
  piscaIni: -1e9, proxPisca: 0, piscaDupla: 0, proxEspiada: 0, pulso: 0, ultLed: '', ultLedT: 0 };
let cv, g, W = 0, H = 0, ultQuadro = 0, tAnt = 0;

export function emocao(nome, ms = 4000, { semLed = false } = {}) {
  nome = DO_XIAOZHI[nome] || nome;
  if (!EMOCOES[nome]) return false;
  rosto.emocao = nome; rosto.ate = ms ? Date.now() + ms : 0;
  if (!semLed) mandaLed(nome, ms);
  return true;
}
function mandaLed(nome, ms) {
  const led = EMOCOES[nome].led, agora = Date.now();
  if (led === est.ultLed && agora - est.ultLedT < 2500) return;   // nao entope a placa
  est.ultLed = led; est.ultLedT = agora;
  tq.luz(led, ms || 3000);
}
export const emocoes = () => Object.keys(EMOCOES).filter(e => e !== 'dormindo');
/** olha para um ponto do ponto de vista do robo: x -1 (esquerda dele) .. 1 (direita), y -1 (cima) .. 1 (baixo) */
export function olha(x, y, ms = 1500) { est.alvoX = limita(-x, -1, 1); est.alvoY = limita(y, -1, 1); est.olharAte = Date.now() + ms; }
export function pisca(dupla = false) { est.piscaIni = performance.now(); if (dupla) est.piscaDupla = est.piscaIni + 260; }
export function curioso(ms = 5000) { rosto.curiosoAte = Math.max(rosto.curiosoAte, Date.now() + ms); est.proxEspiada = 0; }

export function inicia(canvas) {
  cv = canvas; g = cv.getContext('2d', { alpha: false });
  const ajusta = () => {
    const d = Math.min(devicePixelRatio || 1, 1.25);   // menos pixels: tela leve, sobra celular para a voz e a camera
    W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0);
  };
  addEventListener('resize', ajusta); ajusta();
  ouve('voz:emocao', e => emocao(e, 5000));
  // Beta: acompanhar rostos ou pessoas detectadas sem interromper olhares comandados.
  let ultimoOlharVisual = 0;
  ouve('visao:cena', cena => {
    const agora = Date.now();
    if (rosto.dormindo || agora < est.olharAte || agora - ultimoOlharVisual < 160) return;
    const pessoas = (cena.objetos || []).filter(o => o.rotulo === 'person' && o.score >= 0.5);
    const r = (cena.rostos || [])[0];
    const corpo = pessoas.sort((a, b) => b.h - a.h)[0];
    const alvo = r || corpo;
    if (!alvo || agora - cena.t > 650) return;
    est.alvoX = limita(-(alvo.x - 0.5) * 2, -0.85, 0.85);
    est.alvoY = limita((alvo.y - 0.5) * 1.5, -0.65, 0.65);
    est.olharAte = agora + 550;
    ultimoOlharVisual = agora;
  });
  requestAnimationFrame(desenha);
}

const DIRECOES = [[1, 0], [-1, 0], [0.8, -0.7], [-0.8, -0.7], [0.75, 0.6], [-0.75, 0.6], [0, -0.85]];
function escolheOlhar(t, agora) {
  if (agora < est.olharAte || t < est.proxEspiada) return;
  const curioso = rosto.emocao === 'curioso' || rosto.emocao === 'pensando' || agora < rosto.curiosoAte;
  if (curioso) {   // olha em volta, inclusive nas diagonais
    est.proxEspiada = t + 900 + Math.random() * 1500;
    if (Math.random() < 0.75) { const [x, y] = DIRECOES[Math.floor(Math.random() * DIRECOES.length)], k = 0.6 + Math.random() * 0.3; est.alvoX = x * k; est.alvoY = y * k; }
    else { est.alvoX = 0; est.alvoY = 0; }
  } else {         // parado: no meio, com micro-movimentos de olho de verdade
    est.proxEspiada = t + 2200 + Math.random() * 3500;
    if (Math.random() < 0.4) { est.alvoX = (Math.random() - 0.5) * 0.16; est.alvoY = (Math.random() - 0.5) * 0.1; } else { est.alvoX = 0; est.alvoY = 0; }
  }
}

function desenha(t) {
  requestAnimationFrame(desenha);
  if (t - ultQuadro < 30) return;                       // ~30 quadros/s bastam e deixam o celular livre
  ultQuadro = t;
  const dt = Math.min(0.06, (t - (tAnt || t)) / 1000); tAnt = t;
  const agora = Date.now();
  if (rosto.ate && agora > rosto.ate) { rosto.ate = 0; rosto.emocao = 'normal'; }
  const nome = rosto.dormindo ? 'dormindo' : rosto.emocao, E = EMOCOES[nome];
  for (let i = 0; i < 6; i++) est.P[i] += (E.p[i] - est.P[i]) * 0.18;
  // piscar: ~180 ms em seno, intervalos aleatorios, as vezes duplo
  if (!rosto.dormindo && t > est.proxPisca) {
    est.piscaIni = t; est.proxPisca = t + 4000 * (0.55 + Math.random() * 0.65);
    if (Math.random() < 0.18) est.piscaDupla = t + 260;
  }
  if (est.piscaDupla && t > est.piscaDupla) { est.piscaDupla = 0; est.piscaIni = t; }
  escolheOlhar(t, agora);
  // olhar com mola: sai devagar, acelera e para macio
  const w = 10, z = 0.92;
  est.vx += (w * w * (est.alvoX - est.olhar) - 2 * z * w * est.vx) * dt; est.olhar += est.vx * dt;
  est.vy += (w * w * (est.alvoY - est.olharY) - 2 * z * w * est.vy) * dt; est.olharY += est.vy * dt;
  est.pulso += (Math.min(1, rosto.nivel() * 3) - est.pulso) * 0.4;
  const fp = (t - est.piscaIni) / 180, fechado = fp >= 0 && fp < 1 ? Math.sin(Math.PI * fp) : 0;

  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const s = Math.min(W * 0.6, H * 1.1), cx = W / 2, cy = H * 0.48 + (rosto.dormindo ? Math.sin(t / 900) * s * 0.01 : 0);
  olhos(cx, cy, s, nome, E.c, fechado, t);
}

function olhos(cx, cy, s, nome, cor, fechado, t) {
  const P = est.P, tam = s * 0.3, voz = est.pulso;
  g.save();
  g.shadowColor = cor; g.shadowBlur = s * 0.03; g.fillStyle = cor;   // o brilho em volta dos olhos
  for (const lado of [-1, 1]) {
    const resp = rosto.dormindo ? 1 : 1 + Math.sin(t / 650) * 0.018;
    let w = tam * P[0] * resp * (1 + voz * 0.05), h = tam * P[1] * resp * (1 + voz * 0.12);
    if (nome === 'amor') { const k = 1 + Math.sin(t / 160) * 0.08; w *= k; h *= k; }
    const persp = 1 + limita(est.olhar, -1, 1) * lado * 0.07;   // o olho do lado para onde olha fica um pouco maior
    w *= persp; h *= persp;
    let ex = cx + lado * s * 0.25 + est.olhar * s * 0.33, ey = cy + P[5] * s + est.olharY * s * 0.22;
    if (nome === 'tonto') { const a = t / 180 + (lado > 0 ? Math.PI : 0); ex += Math.cos(a) * s * 0.035; ey += Math.sin(a) * s * 0.035; }
    if (nome === 'assustado') ex += Math.sin(t / 25) * s * 0.004;
    const fech = nome === 'piscadinha' && lado === 1 ? 0.93 : fechado;
    h = Math.max(s * 0.016, h * (1 - fech));
    const x0 = ex - w / 2, y0 = ey - h / 2, m = s * 0.1, r = Math.min(w, h) * 0.16;
    const hf = P[2] * h, hd = P[3] * h, temCima = hf > 0.5 || hd > 0.5;
    const yCima = x => {                                   // palpebra de cima: reta inclinada (fora -> dentro)
      if (!temCima) return y0 - m;
      const xf = ex + lado * w / 2, xd = ex - lado * w / 2, yf = y0 + hf, yd = y0 + hd;
      return yd + (yf - yd) * (x - xd) / (xf - xd);
    };
    g.save();
    g.beginPath(); g.moveTo(x0 - m, yCima(x0 - m)); g.lineTo(x0 + w + m, yCima(x0 + w + m));
    if (P[4] > 0.01) {                                     // palpebra de baixo: curva que sobe no meio (sorriso dos olhos)
      const sobe = P[4] * h;
      g.lineTo(x0 + w + m, y0 + h - sobe * 0.35); g.quadraticCurveTo(ex, y0 + h - sobe * 1.7, x0 - m, y0 + h - sobe * 0.35);
    } else { g.lineTo(x0 + w + m, y0 + h + m); g.lineTo(x0 - m, y0 + h + m); }
    g.closePath(); g.clip();
    caixa(x0, y0, w, h, r); g.fill();
    g.restore();
    if (nome === 'amor') {                                 // coracaozinho dentro do olho
      g.save(); g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.85)';
      const k = w * 0.22, hx = ex, hy = ey + k * 0.1;
      g.beginPath(); g.moveTo(hx, hy + k * 0.9);
      g.bezierCurveTo(hx - k * 1.6, hy - k * 0.2, hx - k * 0.6, hy - k * 1.3, hx, hy - k * 0.4);
      g.bezierCurveTo(hx + k * 0.6, hy - k * 1.3, hx + k * 1.6, hy - k * 0.2, hx, hy + k * 0.9); g.fill();
      g.restore();
    }
  }
  g.restore();
  if (nome === 'dormindo') {                               // Zzz subindo
    g.fillStyle = cor;
    for (let i = 0; i < 3; i++) {
      const f = ((t / 2200) + i / 3) % 1;
      g.globalAlpha = (1 - f) * 0.8; g.font = `bold ${Math.round(s * (0.05 + i * 0.018))}px system-ui`;
      g.fillText('Z', cx + s * 0.4 + f * s * 0.12, cy - s * 0.1 - f * s * 0.25);
    }
    g.globalAlpha = 1;
  }
}
function caixa(x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
