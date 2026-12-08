// MAPA: o tanque sabe onde esta (odometria da placa: giroscopio + velocidade calibrada) e vai riscando o que o sonar ve.
// Coisas e comodos ficam marcados (na memoria permanente). "Cade a arvore de Natal?" -> vai ate la, desviando.
import { guarda, guardado, ouve, log, espera, limita } from './nucleo.js';
import { tanque } from './tanque.js';
import * as tq from './tanque.js';
import { memoria } from './memoria.js';

const CEL = 10;                                   // cm por quadradinho
const grade = new Map(Object.entries(guardado('grade', {})));   // "i,j" -> -6 (livre) .. 6 (ocupado)
const trilha = [];
let mudou = false;

const celula = (x, y) => Math.floor(x / CEL) + ',' + Math.floor(y / CEL);
function marca(x, y, v) { const k = celula(x, y); grade.set(k, limita((grade.get(k) || 0) + v, -6, 6)); mudou = true; }
const rad = g => g * Math.PI / 180;

// cada leitura do sonar: livre ate o obstaculo, ocupado no obstaculo
ouve('tanque:estado', e => {
  const p = tanque.pose;
  const u = trilha[trilha.length - 1];
  if (!u || Math.hypot(u.x - p.x, u.y - p.y) > 5) { trilha.push({ x: p.x, y: p.y }); if (trilha.length > 400) trilha.shift(); }
  if (!e.dok || e.d < 5) return;
  const alcance = Math.min(e.d, 250), sx = Math.sin(rad(p.rumo)), sy = Math.cos(rad(p.rumo));
  for (let r = 10; r < alcance - CEL; r += CEL) marca(p.x + sx * r, p.y + sy * r, -0.5);
  if (e.d < 250) marca(p.x + sx * e.d, p.y + sy * e.d, 2);
});
setInterval(() => { if (mudou) { mudou = false; guarda('grade', Object.fromEntries(grade)); } }, 30000);

export const mapa = {
  pose: () => tanque.pose,
  /** "a arvore de Natal fica aqui" / "aqui e a sala" */
  marcaAqui(nome, tipo = 'coisa') {
    const p = tanque.pose, frente = tipo === 'coisa' ? 30 : 0;   // a coisa esta na frente do tanque
    memoria.guardaLugar(nome, { x: p.x + Math.sin(rad(p.rumo)) * frente, y: p.y + Math.cos(rad(p.rumo)) * frente }, tipo);
  },
  /** em que comodo estou (o marcado mais perto) */
  ondeEstou() {
    const p = tanque.pose, c = memoria.lugares().filter(l => l.tipo === 'comodo').sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
    return c ? c.nome : '';
  },
  distancia(l) { const p = tanque.pose; return Math.hypot(l.x - p.x, l.y - p.y); },
  limpa() { grade.clear(); trilha.length = 0; guarda('grade', {}); },
  grade, trilha, CEL,
};

/** quanto falta girar (graus, -180..180) para apontar para o ponto */
export function giroPara(x, y) {
  const p = tanque.pose, alvo = Math.atan2(x - p.x, y - p.y) * 180 / Math.PI;
  return ((alvo - p.rumo) % 360 + 540) % 360 - 180;
}
/** desvia de um obstaculo na frente: da re, olha para os dois lados com o sonar, vai pelo mais livre e passa reto por ele */
async function desvia(cancelado, ladoPreferido) {
  await tq.andaCm(-15, 50, cancelado);
  const olha = async graus => { await tq.gira(graus, cancelado); await espera(350); return tanque.e.dok ? tanque.e.d : 400; };
  const dEsq = await olha(-50), dDir = await olha(100);
  const lado = ladoPreferido || (dDir >= dEsq ? 1 : -1);
  if (lado < 0) await tq.gira(-100, cancelado);
  const r = await tq.andaCm(50, 60, cancelado);
  await tq.gira(-lado * 50, cancelado);
  if (r !== 'obstaculo') await tq.andaCm(45, 60, cancelado);
  return lado;
}

/** vai ate um lugar marcado. Devolve 'cheguei', 'nao conheco', 'bloqueado', 'cancelado'... */
export async function vaiAte(nome, ficha) {
  const l = memoria.lugar(nome);
  if (!l) return 'nao conheco';
  const cancelado = () => ficha.cancelado;
  let desvios = 0, lado = 0;
  for (let perna = 0; perna < 12 && !ficha.cancelado; perna++) {
    const dist = mapa.distancia(l);
    if (dist < 30) { tq.rostoMeio(); return 'cheguei'; }
    const g = giroPara(l.x, l.y);
    if (Math.abs(g) > 8) { const r = await tq.gira(g, cancelado); if (r === 'cancelado' || r === 'pego') return r; }
    const r = await tq.andaCm(Math.min(dist - 20, 150), 70, cancelado);
    log('perna', perna, 'faltam', Math.round(mapa.distancia(l)), 'cm:', r);
    if (r === 'cancelado' || r === 'pego' || r === 'sem placa') return r;
    if (r === 'obstaculo') {
      if (mapa.distancia(l) < 45) return 'cheguei';     // o obstaculo e a propria coisa
      if (++desvios > 4) return 'bloqueado';
      lado = await desvia(cancelado, desvios > 2 ? -lado : lado);   // insiste no mesmo lado; depois de 2, tenta o outro
    }
    await espera(200);
  }
  return ficha.cancelado ? 'cancelado' : 'nao consegui chegar';
}

/** desenha o mapa num canvas (menu > mapa) */
export function desenha(cv) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, p = tanque.pose;
  const pts = [...memoria.lugares(), ...trilha.slice(-200), p];
  let minX = Math.min(...pts.map(q => q.x)) - 80, maxX = Math.max(...pts.map(q => q.x)) + 80;
  let minY = Math.min(...pts.map(q => q.y)) - 80, maxY = Math.max(...pts.map(q => q.y)) + 80;
  const esc = Math.min(W / (maxX - minX), H / (maxY - minY), 2.5);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const X = x => W / 2 + (x - cx) * esc, Y = y => H / 2 - (y - cy) * esc;
  g.fillStyle = '#0b1220'; g.fillRect(0, 0, W, H);
  for (const [k, v] of grade) {
    if (Math.abs(v) < 1) continue;
    const [i, j] = k.split(',').map(Number);
    g.fillStyle = v > 0 ? 'rgba(255,120,120,' + Math.min(1, v / 4) + ')' : 'rgba(80,140,200,' + Math.min(0.35, -v / 12) + ')';
    g.fillRect(X(i * CEL), Y((j + 1) * CEL), CEL * esc + 0.5, CEL * esc + 0.5);
  }
  g.strokeStyle = 'rgba(94,225,255,.5)'; g.lineWidth = 2; g.beginPath();
  trilha.forEach((q, i) => i ? g.lineTo(X(q.x), Y(q.y)) : g.moveTo(X(q.x), Y(q.y))); g.stroke();
  g.font = Math.round(H / 22) + 'px system-ui'; g.textAlign = 'center';
  for (const l of memoria.lugares()) {
    g.fillStyle = l.tipo === 'comodo' ? '#ffe066' : '#7dffb0';
    g.beginPath(); g.arc(X(l.x), Y(l.y), 6, 0, 7); g.fill();
    g.fillText(l.nome, X(l.x), Y(l.y) - 10);
  }
  g.save(); g.translate(X(p.x), Y(p.y)); g.rotate(rad(p.rumo));
  g.fillStyle = '#5ee1ff'; g.beginPath(); g.moveTo(0, -14); g.lineTo(9, 10); g.lineTo(-9, 10); g.closePath(); g.fill(); g.restore();
}
