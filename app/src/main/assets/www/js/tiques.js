// TIQUES: mexidinhas involuntarias, de vez em quando (nao o tempo todo). Cada tique e um movimento pequeno
// e no fim ele SEMPRE volta para o rumo e a altura do rosto de antes (o giroscopio confere o rumo).
// Aprende: reprovar (seta esquerda do PS3, "nao gostei") logo depois de um tique faz aquele aparecer menos.
import { cfg, espera, sorteia, guarda, guardado, log, ouve } from './nucleo.js';
import { tanque } from './tanque.js';
import * as tq from './tanque.js';
import * as acoes from './acoes.js';
import { voz } from './voz.js';
import { olha, emocao, pisca } from './rosto.js';
import { aberto as menuAberto } from './menu.js';

const pesos = Object.assign({}, guardado('tiquesPesos', {}));
let rodando = false, ultimo = { nome: '', fim: 0 }, proximo = Date.now() + 30000 + Math.random() * 45000;

// pulso curto nas esteiras (giro > 0 = direita) e pausa
const pulso = async (frente, giro, ms) => { if (cedeu()) return; T.dirige(frente, giro); await espera(ms); T.dirige(0, 0); };
// um pedido de verdade (girar, andar, seguir...) comecou no meio de um tique: o tique para de mexer nas esteiras e na cabeca
// na hora. Senao o proximo /dirige do tique vira "outro movimento" na placa e o pedido para no meio, calado.
let emTique = false;
const cedeu = () => emTique && acoes.ocupado();
const T = {
  dirige: (f, g) => cedeu() ? null : tq.dirige(f, g),
  rosto: p => cedeu() ? null : tq.rosto(p),
  gira: g => cedeu() ? Promise.resolve('cedeu') : tq.gira(g),
};

const TIQUES = {
  olhadinhaEsquerda: async () => { olha(-0.9, 0, 900); await pulso(0, -55, 180); await espera(700); },
  olhadinhaDireita: async () => { olha(0.9, 0, 900); await pulso(0, 55, 180); await espera(700); },
  naoNao: async () => { for (const g of [-60, 60, -60, 60]) { olha(g > 0 ? 0.6 : -0.6, 0, 250); await pulso(0, g, 110); await espera(60); } },
  cabecaSobe: async (r0) => { olha(0, -0.8, 900); T.rosto(Math.min(100, r0 + 25)); await espera(800); },
  cabecaDesce: async (r0) => { olha(0, 0.8, 900); T.rosto(Math.max(0, r0 - 20)); await espera(800); },
  simSim: async (r0) => { for (let i = 0; i < 2; i++) { T.rosto(Math.min(100, r0 + 15)); await espera(220); T.rosto(Math.max(0, r0 - 10)); await espera(220); } },
  tremidinha: async () => { emocao('surpresa', 900, { semLed: true }); for (let i = 0; i < 6; i++) { T.dirige(0, i % 2 ? 70 : -70); await espera(70); } T.dirige(0, 0); },
  passinho: async () => { olha(0, 0.3, 600); await pulso(45, 0, 160); await espera(400); await pulso(-45, 0, 160); },
  espreguica: async (r0) => { emocao('sono', 2200, { semLed: true }); T.rosto(100); await espera(1400); pisca(true); T.rosto(r0); await espera(500); },
  sustinho: async () => { emocao('surpresa', 1200, { semLed: true }); await pulso(-50, 0, 140); await espera(500); await pulso(50, 0, 140); },
  espiaDeLado: async (r0) => { const l = sorteia([-1, 1]); olha(l, -0.4, 1500); await pulso(0, l * 55, 260); T.rosto(Math.min(100, r0 + 15)); await espera(1100); },
  // 2.4: mais tiques, com mais personalidade
  bufada: async (r0) => { emocao('cansado', 1800, { semLed: true }); T.rosto(Math.max(0, r0 - 25)); await espera(700); await pulso(-35, 0, 120); await espera(500); },
  desconfiado: async (r0) => { emocao('bravo', 1600, { semLed: true }); const l = sorteia([-1, 1]); olha(l * 0.8, 0, 1400); await pulso(0, l * 45, 160); await espera(900); await pulso(0, -l * 45, 160); },
  impaciente: async () => { for (let i = 0; i < 3; i++) { await pulso(40, 0, 90); await espera(140); await pulso(-40, 0, 90); await espera(160); } },
  cachorroMolhado: async () => { emocao('rindo', 1200, { semLed: true }); for (let i = 0; i < 8; i++) { T.dirige(0, i % 2 ? 90 : -90); await espera(55); } T.dirige(0, 0); },
  cochilo: async (r0) => { emocao('sono', 2500, { semLed: true }); T.rosto(Math.max(0, r0 - 30)); await espera(1800); emocao('surpresa', 900, { semLed: true }); T.rosto(Math.min(100, r0 + 10)); await espera(500); },
  olhaProAlto: async (r0) => { olha(0, -1, 1600); T.rosto(100); await espera(1300); emocao('curioso', 1200, { semLed: true }); await espera(400); },
  meiaVoltinha: async () => { const l = sorteia([-1, 1]); olha(l, 0, 1000); await T.gira(l * 35); await espera(500); },
};
export const nomesTiques = Object.keys(TIQUES);

const pode = () => cfg.tiques && tanque.online && !rodando && !acoes.ocupado() && !menuAberto() && !tanque.e.cal
  && tanque.e.mov === 'parado' && !tanque.e.pego && voz.estado !== 'falando' && voz.estado !== 'pensando'
  && Date.now() - acoes.atividade.parouEm > 30000;

function escolhe() {
  const l = nomesTiques.filter(n => n !== ultimo.nome), soma = l.reduce((s, n) => s + (pesos[n] ?? 1), 0);
  let r = Math.random() * soma;
  for (const n of l) { r -= pesos[n] ?? 1; if (r <= 0) return n; }
  return l[0];
}

/** faz um tique (ou o pedido) e volta para onde estava */
export async function tique(nome = escolhe()) {
  if (rodando) return;
  rodando = true; emTique = true;
  const rumo0 = tanque.e.rumo || 0, rosto0 = tanque.e.rosto ?? 50, parou0 = acoes.atividade.parouEm;
  log('tique:', nome);
  try { await TIQUES[nome](rosto0); }
  catch (e) { log('tique falhou:', e.message || e); }
  finally {
    if (cedeu()) log('tique', nome, 'cedeu a vez para', acoes.atividade.nome);
    T.dirige(0, 0);
    T.rosto(rosto0);
    olha(0, 0, 300);
    // volta para o rumo de antes (se ninguem mandou parar no meio)
    for (let i = 0; i < 2; i++) {   // espera parar de deslizar e confere de novo
      await espera(450);
      const dif = ((((tanque.e.rumo || 0) - rumo0) % 360) + 540) % 360 - 180;
      if (Math.abs(dif) <= 3 || acoes.atividade.parouEm !== parou0 || acoes.ocupado()) break;
      await tq.gira(-dif);
    }
    ultimo = { nome, fim: Date.now() };
    rodando = false; emTique = false;
  }
}

// nota: reprovar/aprovar ate 10 s depois de um tique
function nota(fator) {
  if (!ultimo.nome || Date.now() - ultimo.fim > 10000) return;
  pesos[ultimo.nome] = Math.max(0.05, Math.min(3, (pesos[ultimo.nome] ?? 1) * fator));
  guarda('tiquesPesos', pesos); log('tique', ultimo.nome, 'peso', pesos[ultimo.nome].toFixed(2));
}
ouve('nota', n => nota(n > 0 ? 1.3 : 0.4));

// esporadico: um a cada ~45 s a 2 min, so quando ele esta a toa
setInterval(() => {
  if (Date.now() < proximo) return;
  if (!pode()) { proximo = Date.now() + 15000; return; }
  proximo = Date.now() + 45000 + Math.random() * 75000;   // um a cada ~45 s a 2 min: presente, mas sem encher
  tique();
}, 2000);

// ------------------------------------------------------------------ dancinha inventada
// Monta uma sequencia nova de passos (giradinhas, vai-e-vem, cabeca, tremidinha) e no fim volta para o rumo de antes.
// Se aprovarem logo depois (seta "gostei" ou "gostei!"), a sequencia vira favorita e volta a aparecer; reprovada, some.
const PASSOS = {
  giroD: () => pulso(0, 70, 220), giroE: () => pulso(0, -70, 220),
  frente: () => pulso(50, 0, 200), tras: () => pulso(-50, 0, 200),
  cabeca: async r0 => { tq.rosto(Math.min(100, r0 + 25)); await espera(250); tq.rosto(Math.max(0, r0 - 15)); await espera(250); },
  treme: async () => { for (let i = 0; i < 4; i++) { tq.dirige(0, i % 2 ? 80 : -80); await espera(60); } tq.dirige(0, 0); },
  pausa: () => espera(250),
  pose: async () => { emocao(sorteia(['piscadinha', 'rindo', 'feliz']), 900, { semLed: true }); await espera(350); },
};
let favoritas = guardado('dancasFavoritas', []), ultimaDanca = null;
function inventa() {
  if (favoritas.length && Math.random() < 0.35) return sorteia(favoritas);
  const nomes = Object.keys(PASSOS), seq = [];
  const n = 6 + Math.floor(Math.random() * 5);
  for (let i = 0; i < n; i++) { let p = sorteia(nomes); if (p === seq[i - 1]) p = 'pose'; seq.push(p); }
  return seq;
}
export async function danca(ficha = {}) {
  if (rodando) return;
  rodando = true;
  const rumo0 = tanque.e.rumo || 0, rosto0 = tanque.e.rosto ?? 50, seq = inventa();
  log('dança inventada:', seq.join(' '));
  try { for (const p of seq) { if (ficha.cancelado) break; await PASSOS[p](rosto0); await espera(80); } }
  finally {
    tq.dirige(0, 0); tq.rosto(rosto0); olha(0, 0, 300);
    await espera(450);
    const dif = ((((tanque.e.rumo || 0) - rumo0) % 360) + 540) % 360 - 180;
    if (Math.abs(dif) > 4 && !ficha.cancelado) await tq.gira(-dif);
    ultimaDanca = { seq, fim: Date.now() }; ultimo = { nome: '', fim: Date.now() };
    rodando = false;
  }
}
ouve('nota', n => {
  if (!ultimaDanca || Date.now() - ultimaDanca.fim > 15000) return;
  const k = ultimaDanca.seq.join(',');
  favoritas = favoritas.filter(f => f.join(',') !== k);
  if (n > 0) favoritas.push(ultimaDanca.seq);
  favoritas = favoritas.slice(-8); guarda('dancasFavoritas', favoritas); ultimaDanca = null;
  log('dança', n > 0 ? 'virou favorita' : 'reprovada');
});
ouve('pedido:dancaNova', () => acoes.comeca('dança nova', async f => { await danca(f); if (!f.cancelado) voz.diz(sorteia(['Pronto, inventei essa agora. Gostou?', 'Essa é nova. Aprovou?']), { forca: true }); }));
