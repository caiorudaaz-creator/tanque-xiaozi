// ONDE: lembra onde viu cada pessoa (direcao, distancia e ponto no mapa) e procura rapido.
// A cada quadro com gente, guarda: o angulo no mundo (rumo do tanque + posicao na imagem), a distancia
// (pelo tamanho do rosto ou do corpo) e o ponto no mapa. Para procurar, vira direto para onde estimou e,
// se nao estiver la, varre em passos largos (o campo da camera e ~62 graus), primeiro para o lado provavel.
// Enquanto gira ja vai olhando: se aparecer alguem no meio do giro, para ali.
import { simples, limita, espera, log, ouve } from './nucleo.js';
import { visao, garanteLigada } from './visao.js';
import { tanque } from './tanque.js';
import * as tq from './tanque.js';
import { olha } from './rosto.js';

export const CAMPO = 62;
const vistas = new Map();   // chave (nome simples, ou '*' = qualquer pessoa) -> {ang, dist, px, py, t, vAng, quem}
const rad = g => g * Math.PI / 180;
const norm = g => ((g + 540) % 360) - 180;

/** distancia aproximada (cm) pelo tamanho na imagem */
function distDe(p) {
  if (p.tipo === 'rosto') return limita(12 / Math.max(0.02, p.w), 25, 600);
  if (p.tipo === 'coisa') return limita(25 / Math.max(0.03, p.w), 20, 600);   // coisa de ~25 cm
  return limita(180 / Math.max(0.1, p.h), 40, 800);   // pessoa inteira (~1,6 m) ocupando a altura toda = ~1,8 m
}

/** gente na cena: rostos primeiro (tem nome), depois corpos do detector */
function genteNa(cena) {
  const r = cena.rostos.map(f => ({ tipo: 'rosto', x: f.x, y: f.y, w: f.w, h: f.h, nome: f.nome || '' }));
  const c = cena.objetos.filter(o => o.rotulo === 'person' && o.score >= 0.5 && !r.some(f => Math.abs(f.x - o.x) < o.w / 2))
    .map(o => ({ tipo: 'corpo', x: o.x, y: Math.max(0.15, o.y - o.h * 0.3), w: o.w, h: o.h, nome: '' }));
  const ps = cena.pose;
  if (!r.length && !c.length && ps && (ps.corpo || ps.quadril || ps.pes)) {   // so o corpo ou so as pernas (perto, com a camera baixa)
    const p = ps.corpo || ps.quadril || ps.pes;
    c.push({ tipo: 'corpo', x: p.x, y: ps.corpo ? p.y : 0.3, w: 0.3, h: ps.corpo ? 0.6 : 1, nome: '' });
  }
  return r.concat(c);
}

function guarda(chave, p, agora) {
  const e = tanque.e, pose = tanque.pose || { x: 0, y: 0, rumo: 0 };
  const off = (p.x - 0.5) * CAMPO, ang = (e.rumo || 0) + off, dist = distDe(p);
  const angMapa = (pose.rumo || 0) + off;
  const ant = vistas.get(chave);
  let vAng = 0;
  if (ant && agora - ant.t < 1500 && agora > ant.t) vAng = ant.vAng * 0.5 + 0.5 * norm(ang - ant.ang) / ((agora - ant.t) / 1000);
  vistas.set(chave, { ang, dist, px: pose.x + Math.sin(rad(angMapa)) * dist, py: pose.y + Math.cos(rad(angMapa)) * dist,
    pose: { x: pose.x, y: pose.y }, t: agora, vAng: limita(vAng, -120, 120), ex: p.x - 0.5, quem: p.nome });
}

ouve('visao:cena', cena => {
  const agora = Date.now();
  if (agora - cena.t > 600) return;
  for (const o of cena.objetos) if (o.rotulo !== 'person' && (o.aprendida || o.score >= 0.5)) guarda('obj:' + simples(o.rotulo), { tipo: 'coisa', x: o.x, y: o.y, w: o.w, h: o.h, nome: '' }, agora);
  const g = genteNa(cena);
  if (!g.length) return;
  for (const p of g) if (p.nome) guarda(simples(p.nome), p, agora);
  guarda('*', g.slice().sort((a, b) => distDe(a) - distDe(b))[0], agora);   // o mais perto
});

/** onde acho que a pessoa (ou a coisa: 'obj:' + rotulo) esta agora, em relacao a frente do tanque: {rel (graus, + = direita), dist, ha (ms), lado} ou null */
export function estima(nome) {
  const v = vistas.get(nome ? simples(nome) : '*');
  if (!v) return null;
  const ha = Date.now() - v.t, e = tanque.e, pose = tanque.pose || { x: 0, y: 0, rumo: 0 };
  if (ha > 30 * 60000) return null;
  let rel;
  const andou = Math.hypot(pose.x - v.pose.x, pose.y - v.pose.y);
  if (andou > 40) rel = norm(Math.atan2(v.px - pose.x, v.py - pose.y) * 180 / Math.PI - (pose.rumo || 0));   // andei: pelo ponto no mapa
  else rel = norm(v.ang - (e.rumo || 0));
  // sumiu ha pouco andando: onde deve estar agora (no maximo 1,5 s de movimento, ate 80 graus)
  if (ha < 5000) rel = norm(rel + limita(v.vAng * Math.min(1.5, ha / 1000), -80, 80));
  const lado = Math.abs(v.vAng) > 8 ? Math.sign(v.vAng) : Math.sign(rel || v.ex || 1);
  return { rel, dist: v.dist, ha, lado: lado || 1 };
}
export const esquece = () => vistas.clear();

/** frase curta de onde a pessoa esta ("atras de mim, a uns 2 metros, faz 3 minutos") */
export function ondeFrase(nome) {
  const s = estima(nome);
  if (!s) return '';
  const a = Math.abs(s.rel), lado = s.rel > 0 ? 'direita' : 'esquerda';
  const dir = a < 20 ? 'bem na minha frente' : a < 70 ? 'na frente, para a ' + lado : a < 120 ? 'do meu lado ' + (s.rel > 0 ? 'direito' : 'esquerdo') : 'atrás de mim, para a ' + lado;
  const m = s.dist >= 150 ? 'a uns ' + Math.round(s.dist / 100) + ' metros' : 'a uns ' + Math.round(s.dist / 10) * 10 + ' centímetros';
  const quando = s.ha < 15000 ? 'agora há pouco' : s.ha < 120000 ? 'faz ' + Math.round(s.ha / 1000) + ' segundos' : 'faz ' + Math.round(s.ha / 60000) + ' minutos';
  return dir + ', ' + m + ' (vi ' + quando + ')';
}

// ------------------------------------------------------------------ procurar
/** a pessoa procurada na cena (com nome: o rosto com esse nome; ou um corpo/rosto sem nome para conferir) */
function veNa(cena, nome, desde) {
  if (cena.t < desde || Date.now() - cena.t > 800) return null;
  const g = genteNa(cena);
  if (!nome) return g[0] || null;
  const n = simples(nome);
  const certo = g.find(p => simples(p.nome) === n);
  if (certo) return Object.assign(certo, { certo: true });
  return g.find(p => !p.nome) || null;   // alguem que ainda nao sei quem e: vale olhar de perto
}

/** olha por ate ms; precisa ver em 2 quadros seguidos (menos alarme falso) */
async function olhaPor(nome, ms, desde) {
  const ate = Date.now() + ms;
  let seguidas = 0, ultT = 0, achado = null;
  while (Date.now() < ate) {
    await espera(60);
    const c = visao.cena;
    if (c.t === ultT) continue;
    ultT = c.t;
    const p = veNa(c, nome, desde);
    if (p) { achado = p; if (++seguidas >= 2) return p; } else seguidas = 0;
  }
  return seguidas ? achado : null;
}

/** vira para a pessoa (centraliza) e, se procuro pelo nome, espera o rosto ser reconhecido */
async function confere(p, nome, ficha) {
  const g = Math.round((p.x - 0.5) * CAMPO);
  if (Math.abs(g) > 6) await tq.gira(g, () => ficha.cancelado);
  if (p.y < 0.3) tq.rosto(Math.min(100, (tanque.e.rosto ?? 55) + 20));
  if (!nome || p.certo) return true;
  // sei que tem alguem; e quem eu procuro? o reconhecimento leva ate ~3 s
  const n = simples(nome), ate = Date.now() + 3500;
  while (Date.now() < ate && !ficha.cancelado) {
    await espera(150);
    const r = visao.cena.rostos;
    if (r.some(f => simples(f.nome) === n)) return true;
    if (r.length && r.every(f => f.nome && simples(f.nome) !== n)) return false;   // e outra pessoa
  }
  return false;
}

/** os giros da busca (angulos relativos ao rumo inicial): onde estimou, um pouquinho do outro lado e depois o leque */
export function planoDeBusca(est) {
  if (!est) return [50, 100, 150, 200, 250, 300];
  const a0 = Math.abs(est.rel) < 12 ? 0 : est.rel, L = est.lado;
  return [a0, a0 - L * 40, a0 + L * 40, a0 + L * 90, a0 + L * 140, a0 + L * 190, a0 + L * 240, a0 + L * 290];
}

/** procura uma pessoa (vazio = qualquer uma) girando no lugar. 'achei' | 'ninguem' | 'cancelado' */
export async function procuraPessoa(nome, ficha) {
  visao.querCoisa++;   // detector de pessoas em todo quadro enquanto procura
  if (!visao.ligada) { await garanteLigada(); await espera(500); }
  const rumo0 = tanque.e.rumo || 0, vistosErrados = [];
  try {
    const est = estima(nome);
    log('procurar', nome || 'alguém', est ? 'perto de ' + Math.round(est.rel) + '° (' + Math.round(est.dist) + ' cm, há ' + Math.round(est.ha / 1000) + ' s)' : 'sem pista: varre em leque');
    tq.rosto(est && est.dist < 90 ? 75 : 62);   // levanta um pouco: rosto de quem esta de pe
    // ja estou vendo?
    let p = await olhaPor(nome, 350, Date.now() - 300);
    if (p && await confere(p, nome, ficha)) return 'achei';
    for (const alvo of planoDeBusca(est)) {
      if (ficha.cancelado) return 'cancelado';
      const g = norm(alvo - norm((tanque.e.rumo || 0) - rumo0));
      if (vistosErrados.some(a => Math.abs(norm(a - alvo)) < 20)) continue;
      if (Math.abs(g) > 8) {
        olha(Math.sign(g) * 0.8, -0.2, 900);
        const ini = Date.now(); let viuNoGiro = null;
        // enquanto gira, olha: se aparecer alguem (depois de 250 ms de giro), para ali
        await tq.gira(g, () => ficha.cancelado || (Date.now() - ini > 250 && !!(viuNoGiro = veNa(visao.cena, nome, ini + 250))));
        if (ficha.cancelado) return 'cancelado';
        if (viuNoGiro) await espera(150);
      }
      const desde = Date.now() + 120;   // o quadro precisa ser de depois do giro
      p = await olhaPor(nome, nome ? 900 : 700, desde);
      if (p) {
        if (await confere(p, nome, ficha)) return 'achei';
        vistosErrados.push(norm((tanque.e.rumo || 0) - rumo0));
      }
    }
    return ficha.cancelado ? 'cancelado' : 'ninguem';
  } finally { visao.querCoisa--; }
}
