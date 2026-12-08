// MUSIQUINHAS: 12 cancoes infantis de dominio publico, tocadas pelo proprio celular (sem internet nem Spotify).
// Som de caixinha de musica (suave). Usadas pela baba eletronica e pela pagina do outro celular.
import { log, avisa } from './nucleo.js';

const NOTA = { g3: 196, a3: 220, b3: 247, C: 262, D: 294, E: 330, F: 349, G: 392, A: 440, B: 494, c: 523, d: 587, e: 659, f: 698, g: 784 };
// notas: [nota][tempos] (ex.: G2 = sol, 2 tempos; .5 = meio tempo)
export const MUSICAS = {
  brilha: { nome: 'Brilha, brilha, estrelinha', bpm: 100, n: 'C1 C1 G1 G1 A1 A1 G2 F1 F1 E1 E1 D1 D1 C2 G1 G1 F1 F1 E1 E1 D2 G1 G1 F1 F1 E1 E1 D2 C1 C1 G1 G1 A1 A1 G2 F1 F1 E1 E1 D1 D1 C2' },
  ninar: { nome: 'Canção de ninar', bpm: 84, n: 'E.5 E.5 G2 E.5 E.5 G2 E.5 G.5 c1 B1 A1 A1 G1 D.5 E.5 F1 D1 D.5 E.5 F2 D.5 F.5 B.5 A.5 G1 B1 c2' },
  sino: { nome: 'Bate o sino pequenino', bpm: 120, n: 'E1 E1 E2 E1 E1 E2 E1 G1 C1 D1 E4 F1 F1 F1 F1 F1 E1 E1 E1 E1 D1 D1 E1 D2 G2' },
  marcha: { nome: 'Marcha, soldado', bpm: 120, n: 'C1 C1 C1 D1 E2 E2 D1 D1 D1 E1 F2 E2 C1 C1 C1 D1 E1 F1 G1 E1 D1 D1 E1 D1 C2' },
  parabens: { nome: 'Parabéns pra você', bpm: 100, n: 'G.5 G.5 A1 G1 c1 B2 G.5 G.5 A1 G1 d1 c2 G.5 G.5 g1 e1 c1 B1 A2 f.5 f.5 e1 c1 d1 c2' },
  sapo: { nome: 'O sapo não lava o pé', bpm: 120, n: 'C1 E1 G1 G1 G1 A1 G1 E1 C1 E1 G1 G1 G1 A1 G2 F1 F1 D1 D1 E1 E1 C2' },
  ciranda: { nome: 'Ciranda, cirandinha', bpm: 110, n: 'G1 G1 E1 G1 G1 E1 G1 A1 G1 F1 E1 D2 F1 F1 D1 F1 F1 D1 F1 G1 F1 E1 D1 C2' },
  martinho: { nome: 'Frei Martinho', bpm: 110, n: 'C1 D1 E1 C1 C1 D1 E1 C1 E1 F1 G2 E1 F1 G2 G.5 A.5 G.5 F.5 E1 C1 G.5 A.5 G.5 F.5 E1 C1 C1 g31 C2 C1 g31 C2' },
  escravos: { nome: 'Escravos de Jó', bpm: 116, n: 'C1 C1 C1 E1 G1 G1 E2 F1 F1 F1 D1 E1 E1 C2 C1 C1 C1 E1 G1 G1 E1 C1 D1 D1 G1 G1 C2' },
  balao: { nome: 'Cai, cai, balão', bpm: 112, n: 'G1 E1 G1 E1 G1 A1 G2 F1 D1 F1 D1 F1 G1 E2 G1 E1 G1 E1 G1 A1 G2 F1 E1 D1 E1 C2' },
  lobato: { nome: 'Seu Lobato tinha um sítio', bpm: 120, n: 'c1 c1 c1 G1 A1 A1 G2 e1 e1 d1 d1 c3 G1 c1 c1 c1 G1 A1 A1 G2 e1 e1 d1 d1 c3' },
  alecrim: { nome: 'Alecrim dourado', bpm: 104, n: 'G1 E1 E1 F1 D1 D1 C1 D1 E1 F1 G1 G1 G2 G1 E1 E1 F1 D1 D1 C1 E1 G1 G1 C2' },
};
export const listaMusicas = () => Object.entries(MUSICAS).map(([id, m]) => ({ id, nome: m.nome }));

let ctx = null, timers = [], tocando = '';
function nota(freq, t0, dur, vol) {
  const o = ctx.createOscillator(), o2 = ctx.createOscillator(), v = ctx.createGain();
  o.type = 'sine'; o.frequency.value = freq; o2.type = 'sine'; o2.frequency.value = freq * 2;   // caixinha de musica: fundamental + oitava
  const v2 = ctx.createGain(); v2.gain.value = 0.25;
  v.gain.setValueAtTime(0.0001, t0); v.gain.exponentialRampToValueAtTime(vol, t0 + 0.015); v.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(0.25, dur * 1.6));
  o.connect(v); o2.connect(v2); v2.connect(v); v.connect(ctx.destination);
  o.start(t0); o2.start(t0); o.stop(t0 + dur * 1.7 + 0.05); o2.stop(t0 + dur * 1.7 + 0.05);
}

/** toca uma musiquinha (id ou nome parecido; vazio = sorteia). vezes: quantas vezes repete. Devolve o nome. */
export function tocaMusiquinha(qual, { vezes = 2, lento = 1 } = {}) {
  paraMusiquinha();
  const ids = Object.keys(MUSICAS);
  const q = String(qual || '').toLowerCase();
  const id = MUSICAS[q] ? q : ids.find(k => MUSICAS[k].nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q.normalize('NFD').replace(/[̀-ͯ]/g, ''))) || ids[Math.floor(Math.random() * ids.length)];
  const m = MUSICAS[id];
  try { ctx = ctx || new AudioContext(); if (ctx.state === 'suspended') ctx.resume(); } catch (e) { return ''; }
  const tempo = 60 / m.bpm * lento, notas = m.n.split(' ').map(x => { const r = x.match(/^([A-Ga-g]3?)([\d.]+)$/); return [NOTA[r[1]], +r[2]]; });
  let t = ctx.currentTime + 0.15;
  for (let k = 0; k < vezes; k++) { for (const [f, d] of notas) { nota(f, t, d * tempo, 0.16); t += d * tempo; } t += tempo * 2; }
  tocando = id;
  const fim = (t - ctx.currentTime) * 1000;
  timers.push(setTimeout(() => { tocando = ''; avisa('musiquinha', ''); }, fim));
  avisa('musiquinha', m.nome);
  log('musiquinha:', m.nome);
  return m.nome;
}
export function paraMusiquinha() {
  timers.forEach(clearTimeout); timers = [];
  if (ctx && tocando) { try { ctx.close(); } catch (e) { } ctx = null; }
  if (tocando) avisa('musiquinha', '');
  tocando = '';
}
export const musiquinhaTocando = () => tocando ? MUSICAS[tocando].nome : '';
