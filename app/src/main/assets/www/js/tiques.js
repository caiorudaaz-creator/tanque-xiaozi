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
let rodando = false, ultimo = { nome: '', fim: 0 }, proximo = Date.now() + 40000 + Math.random() * 60000;

// pulso curto nas esteiras (giro > 0 = direita) e pausa
const pulso = async (frente, giro, ms) => { tq.dirige(frente, giro); await espera(ms); tq.dirige(0, 0); };

const TIQUES = {
  olhadinhaEsquerda: async () => { olha(-0.9, 0, 900); await pulso(0, -55, 180); await espera(700); },
  olhadinhaDireita: async () => { olha(0.9, 0, 900); await pulso(0, 55, 180); await espera(700); },
  naoNao: async () => { for (const g of [-60, 60, -60, 60]) { olha(g > 0 ? 0.6 : -0.6, 0, 250); await pulso(0, g, 110); await espera(60); } },
  cabecaSobe: async (r0) => { olha(0, -0.8, 900); tq.rosto(Math.min(100, r0 + 25)); await espera(800); },
  cabecaDesce: async (r0) => { olha(0, 0.8, 900); tq.rosto(Math.max(0, r0 - 20)); await espera(800); },
  simSim: async (r0) => { for (let i = 0; i < 2; i++) { tq.rosto(Math.min(100, r0 + 15)); await espera(220); tq.rosto(Math.max(0, r0 - 10)); await espera(220); } },
  tremidinha: async () => { emocao('surpresa', 900, { semLed: true }); for (let i = 0; i < 6; i++) { tq.dirige(0, i % 2 ? 70 : -70); await espera(70); } tq.dirige(0, 0); },
  passinho: async () => { olha(0, 0.3, 600); await pulso(45, 0, 160); await espera(400); await pulso(-45, 0, 160); },
  espreguica: async (r0) => { emocao('sono', 2200, { semLed: true }); tq.rosto(100); await espera(1400); pisca(true); tq.rosto(r0); await espera(500); },
  sustinho: async () => { emocao('surpresa', 1200, { semLed: true }); await pulso(-50, 0, 140); await espera(500); await pulso(50, 0, 140); },
  espiaDeLado: async (r0) => { const l = sorteia([-1, 1]); olha(l, -0.4, 1500); await pulso(0, l * 55, 260); tq.rosto(Math.min(100, r0 + 15)); await espera(1100); },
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
  rodando = true;
  const rumo0 = tanque.e.rumo || 0, rosto0 = tanque.e.rosto ?? 50, parou0 = acoes.atividade.parouEm;
  log('tique:', nome);
  try { await TIQUES[nome](rosto0); }
  catch (e) { log('tique falhou:', e.message || e); }
  finally {
    tq.dirige(0, 0);
    tq.rosto(rosto0);
    olha(0, 0, 300);
    // volta para o rumo de antes (se ninguem mandou parar no meio)
    for (let i = 0; i < 2; i++) {   // espera parar de deslizar e confere de novo
      await espera(450);
      const dif = ((((tanque.e.rumo || 0) - rumo0) % 360) + 540) % 360 - 180;
      if (Math.abs(dif) <= 3 || acoes.atividade.parouEm !== parou0 || acoes.ocupado()) break;
      await tq.gira(-dif);
    }
    ultimo = { nome, fim: Date.now() };
    rodando = false;
  }
}

// nota: reprovar/aprovar ate 10 s depois de um tique
function nota(fator) {
  if (!ultimo.nome || Date.now() - ultimo.fim > 10000) return;
  pesos[ultimo.nome] = Math.max(0.05, Math.min(3, (pesos[ultimo.nome] ?? 1) * fator));
  guarda('tiquesPesos', pesos); log('tique', ultimo.nome, 'peso', pesos[ultimo.nome].toFixed(2));
}
ouve('nota', n => nota(n > 0 ? 1.3 : 0.4));

// esporadico: um a cada 1 a 3 minutos, so quando ele esta a toa
setInterval(() => {
  if (Date.now() < proximo) return;
  if (!pode()) { proximo = Date.now() + 15000; return; }
  proximo = Date.now() + 60000 + Math.random() * 120000;
  tique();
}, 2000);
