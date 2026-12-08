// ROSTO na tela do celular: dois olhos que piscam, olham, mostram emocao e uma boquinha que mexe quando fala.
// A mesma emocao vai para a matriz de LEDs da placa.
import { limita, ouve } from './nucleo.js';
import * as tq from './tanque.js';

// forma dos olhos para cada emocao: altura (0..1), corte em cima/embaixo (palpebra), inclinacao, cor
const FORMAS = {
  normal:    { a: 1,    cima: 0,    baixo: 0,    incl: 0,     cor: '#5ee1ff' },
  feliz:     { a: 0.9,  cima: 0,    baixo: 0.45, incl: 0,     cor: '#7dffb0' },
  rindo:     { a: 0.6,  cima: 0,    baixo: 0.6,  incl: 0,     cor: '#7dffb0' },
  triste:    { a: 0.8,  cima: 0.35, baixo: 0,    incl: -0.35, cor: '#6aa8ff' },
  surpresa:  { a: 1.25, cima: 0,    baixo: 0,    incl: 0,     cor: '#ffe066' },
  bravo:     { a: 0.8,  cima: 0.4,  baixo: 0,    incl: 0.4,   cor: '#ff6b6b' },
  sono:      { a: 0.25, cima: 0.5,  baixo: 0,    incl: 0,     cor: '#5ee1ff' },
  amor:      { a: 0.95, cima: 0,    baixo: 0.3,  incl: 0,     cor: '#ff7ad9' },
  curioso:   { a: 1.1,  cima: 0.15, baixo: 0,    incl: 0.15,  cor: '#5ee1ff' },
  assustado: { a: 1.3,  cima: 0,    baixo: 0.1,  incl: -0.2,  cor: '#ffe066' },
  pensando:  { a: 0.85, cima: 0.25, baixo: 0,    incl: 0,     cor: '#a99bff' },
};
// nomes de emocao que o XiaoZhi manda -> os nossos
const DO_XIAOZHI = { neutral: 'normal', happy: 'feliz', laughing: 'rindo', funny: 'rindo', sad: 'triste', crying: 'triste', angry: 'bravo',
  surprised: 'surpresa', shocked: 'surpresa', loving: 'amor', embarrassed: 'amor', confident: 'feliz', cool: 'feliz', delicious: 'feliz',
  kissy: 'amor', winking: 'feliz', relaxed: 'feliz', sleepy: 'sono', silly: 'rindo', confused: 'pensando', thinking: 'pensando', curious: 'curioso' };
const LED = { normal: 'normal', feliz: 'feliz', rindo: 'rindo', triste: 'triste', surpresa: 'surpresa', bravo: 'bravo', sono: 'sono',
  amor: 'amor', curioso: 'curioso', assustado: 'assustado', pensando: 'curioso' };

export const rosto = { emocao: 'normal', ate: 0, olhar: { x: 0, y: 0 }, olharAte: 0, falando: () => 0, ouvindo: false, dormindo: false };
let cv, g, atual = { ...FORMAS.normal }, piscaEm = 0, piscando = 0, olharAtual = { x: 0, y: 0 }, vagueia = { x: 0, y: 0, t: 0 };

export function emocao(nome, ms = 4000, { semLed = false } = {}) {
  nome = DO_XIAOZHI[nome] || nome;
  if (!FORMAS[nome]) return false;
  rosto.emocao = nome; rosto.ate = ms ? Date.now() + ms : 0;
  if (!semLed && LED[nome]) tq.luz(LED[nome], ms || 3000);
  return true;
}
export const emocoes = () => Object.keys(FORMAS);
/** olha para um ponto: x -1 (esquerda do robo) .. 1 (direita), y -1 (cima) .. 1 (baixo) */
export function olha(x, y, ms = 1500) { rosto.olhar = { x: limita(x, -1, 1), y: limita(y, -1, 1) }; rosto.olharAte = Date.now() + ms; }

export function inicia(canvas) {
  cv = canvas; g = cv.getContext('2d');
  const ajusta = () => { cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio; };
  addEventListener('resize', ajusta); ajusta();
  ouve('voz:emocao', e => emocao(e, 5000));
  requestAnimationFrame(desenha);
}

function mistura(a, b, k) { const r = {}; for (const c in b) r[c] = typeof b[c] === 'number' ? a[c] + (b[c] - a[c]) * k : b[c]; return r; }

function desenha(t) {
  requestAnimationFrame(desenha);
  const agora = Date.now(), W = cv.width, H = cv.height;
  if (rosto.ate && agora > rosto.ate) { rosto.emocao = 'normal'; rosto.ate = 0; }
  const alvo = FORMAS[rosto.dormindo ? 'sono' : rosto.emocao];
  atual = mistura(atual, alvo, 0.15);
  // piscar a cada 2-6 s
  if (agora > piscaEm) { piscando = agora; piscaEm = agora + 2000 + Math.random() * 4000; }
  const p = agora - piscando < 140 ? 1 - Math.abs((agora - piscando) / 70 - 1) : 0;
  // olhar: pedido > vaguear devagar
  let ox, oy;
  if (agora < rosto.olharAte) { ox = rosto.olhar.x; oy = rosto.olhar.y; }
  else {
    if (agora > vagueia.t) vagueia = { x: (Math.random() - 0.5) * 0.6, y: (Math.random() - 0.5) * 0.4, t: agora + 1500 + Math.random() * 3000 };
    ox = vagueia.x; oy = vagueia.y;
  }
  olharAtual.x += (ox - olharAtual.x) * 0.2; olharAtual.y += (oy - olharAtual.y) * 0.2;

  g.fillStyle = '#05070c'; g.fillRect(0, 0, W, H);
  const tam = Math.min(W * 0.22, H * 0.5), cy = H * 0.45 + olharAtual.y * H * 0.08, sep = W * 0.2;
  for (const lado of [-1, 1]) {
    const cx = W / 2 + lado * sep + olharAtual.x * W * 0.08;
    const w = tam * 0.8, h = tam * atual.a * (1 - p * 0.95);
    g.save(); g.translate(cx, cy); g.rotate(lado * atual.incl * 0.5);
    g.shadowColor = atual.cor; g.shadowBlur = tam * 0.25; g.fillStyle = atual.cor;
    arredondado(-w / 2, -h / 2, w, h, Math.min(w, h) * 0.35); g.fill();
    g.shadowBlur = 0; g.fillStyle = '#05070c';
    if (atual.cima > 0.01) g.fillRect(-w, -h / 2 - 2, w * 2, h * atual.cima);
    if (atual.baixo > 0.01) { g.beginPath(); g.ellipse(0, h / 2 + h * 0.15, w * 0.75, h * atual.baixo, 0, 0, Math.PI * 2); g.fill(); }
    g.restore();
  }
  // boca quando fala
  const nivel = rosto.falando();
  if (nivel > 0.02) {
    const bw = W * 0.12, bh = Math.max(4, H * 0.12 * Math.min(1, nivel * 2.2));
    g.fillStyle = atual.cor; g.globalAlpha = 0.85;
    arredondado(W / 2 - bw / 2, H * 0.78 - bh / 2, bw, bh, bh / 2); g.fill(); g.globalAlpha = 1;
  }
  // ouvindo: um anel suave embaixo
  if (rosto.ouvindo) {
    g.strokeStyle = 'rgba(94,225,255,' + (0.35 + 0.25 * Math.sin(t / 300)) + ')'; g.lineWidth = H * 0.008;
    g.beginPath(); g.arc(W / 2, H * 0.8, H * 0.03, 0, Math.PI * 2); g.stroke();
  }
}
function arredondado(x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
