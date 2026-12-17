// COORDENA: esteiras, olhos e cabeca (servo) se mexendo juntos, como um corpo so.
//   - virando: os olhos vao na frente, para o lado da curva (mais forte quanto mais rapido gira)
//   - acelerando para frente: a cabeca sobe um pouco (olha o caminho); freando ou de re: abaixa e os olhos olham para baixo
//   - terminou um giro: os olhos passam um pouquinho do ponto e voltam (balanco), a cabeca faz um "sim" curto
//   - batida, pancada, susto: olhos arregalados e a cabeca da um tranco para tras e volta
// Nao mexe na cabeca quando uma atividade cuida dela (seguir, baba, estatua, procurar...).
import { ouve, limita } from './nucleo.js';
import { tanque } from './tanque.js';
import * as tq from './tanque.js';
import * as acoes from './acoes.js';
import { olha } from './rosto.js';

const CABECA_LIVRE = ['', 'andar', 'girar', 'explorar', 'manobra', 'ir até ', 'dancinha sozinho', 'dança nova', 'olhar em volta'];
const cabecaLivre = () => CABECA_LIVRE.some(n => acoes.atividade.nome === n || (n && acoes.atividade.nome.startsWith(n)));
let base = null, inclinado = 0, ultMov = 'parado', ultRosto = 0;

ouve('tanque:estado', e => {
  const frente = ((e.motE || 0) + (e.motD || 0)) / 2, giro = ((e.motE || 0) - (e.motD || 0)) / 2, taxa = e.taxa || 0;
  const andando = e.mov && e.mov !== 'parado';
  // olhos: lideram a curva
  if (andando && (Math.abs(giro) > 0.08 || Math.abs(taxa) > 15)) olha(limita(giro * 1.2 + taxa / 150, -1, 1), frente < -0.1 ? 0.6 : 0, 500);
  else if (andando && frente < -0.1) olha(0, 0.7, 500);
  // cabeca: sobe um pouco andando rapido para frente, desce de re; volta quando para
  if (cabecaLivre() && !e.pego && Date.now() - ultRosto > 350) {
    const alvo = !andando ? 0 : frente > 0.45 ? 12 : frente < -0.15 ? -12 : 0;
    if (alvo !== inclinado) {
      if (inclinado === 0) base = e.rosto ?? 50;
      inclinado = alvo; ultRosto = Date.now();
      if (base != null) tq.rosto(limita(base + alvo, 0, 100));
      if (alvo === 0) base = null;
    }
  } else if (!cabecaLivre()) { inclinado = 0; base = null; }
  ultMov = e.mov;
});

// fim de um movimento: balanco dos olhos e um "sim" curto da cabeca
ouve('tanque:evento', async ev => {
  if (ev.tipo === 'mov:fim' && /^gira \(girou\)/.test(ev.txt)) {
    const lado = Math.sign(tanque.e.taxa || 1);
    olha(-lado * 0.35, 0, 350);
    if (cabecaLivre() && !acoes.ocupado()) { const r = tanque.e.rosto ?? 50; tq.rosto(Math.min(100, r + 8)); setTimeout(() => tq.rosto(r), 300); }
  }
  if (/^imu:(batida|pancada|queda)$/.test(ev.tipo)) {
    olha(0, -0.6, 700);
    if (cabecaLivre()) { const r = tanque.e.rosto ?? 50; tq.rosto(Math.min(100, r + 15)); setTimeout(() => tq.rosto(r), 450); }
  }
});
ouve('sentidos:evento', t => { if (['pancada', 'bateuFrente', 'bateuInvisivel', 'queda'].includes(t)) olha(0, -0.6, 700); });
