// CALIBRACAO: um assistente so, passo a passo: esteiras, giroscopio, forca, rosto, sonar, velocidade e giro.
// Tudo fica guardado na placa (sobrevive a desligar e a trocar de celular).
import { espera, log } from './nucleo.js';
import { tanque } from './tanque.js';
import * as tq from './tanque.js';

const BIT = { sentido: 1, forca: 2, velocidade: 4, rosto: 8, sensor: 16, giro: 32 };
let caixa, aj = {}, passo = 0, fechar = () => {};

const h = (tag, props = {}, ...filhos) => { const e = Object.assign(document.createElement(tag), props); for (const f of filhos) e.append(f); return e; };
const botao = (texto, fn, classe = '') => h('button', { className: 'bt ' + classe, textContent: texto, onclick: fn });
async function marca(bit) { aj = await tq.ajuste('calibrado', (aj.calibrado | bit)) || aj; }
async function espereCal(msgEl) {
  while (true) {
    await espera(300);
    const c = await tq.calEstado();
    if (!c) continue;
    if (msgEl) msgEl.textContent = c.msg;
    if (c.fim) return c;
  }
}
function tela(titulo, texto, ...resto) {
  caixa.replaceChildren(h('div', { className: 'cal-passo', textContent: 'Passo ' + (passo + 1) + ' de ' + PASSOS.length }),
    h('h2', { textContent: titulo }), h('p', { textContent: texto }), ...resto);
}
const proximo = () => { passo++; mostra(); };
const rodape = (...b) => h('div', { className: 'cal-botoes' }, ...b, botao('Pular', proximo, 'leve'));

const PASSOS = [
  // 1) esteiras: qual mexeu e para que lado (corrige ligacao invertida ou trocada)
  async function esteiras() {
    let lado = 'esq';
    const pergunta = () => {
      tela('Esteiras', 'Levante o tanque (esteiras no ar). Vou girar a esteira ' + (lado === 'esq' ? 'ESQUERDA' : 'DIREITA') + ' por um instante. Qual mexeu?',
        h('div', { className: 'cal-grade' },
          botao('Esquerda, para frente', () => resposta('esq', 1)), botao('Esquerda, para trás', () => resposta('esq', -1)),
          botao('Direita, para frente', () => resposta('dir', 1)), botao('Direita, para trás', () => resposta('dir', -1))),
        rodape(botao('Girar de novo', () => tq.cal('sentido', lado))));
      tq.cal('sentido', lado);
    };
    const resposta = async (mexeu, sentido) => {
      if (mexeu !== lado) { aj = await tq.ajuste('trocaLados', aj.trocaLados ? 0 : 1); log('cal: lados trocados'); return pergunta(); }
      if (sentido < 0) { const k = lado === 'esq' ? 'invEsq' : 'invDir'; aj = await tq.ajuste(k, aj[k] ? 0 : 1); return pergunta(); }
      if (lado === 'esq') { lado = 'dir'; return pergunta(); }
      await marca(BIT.sentido); proximo();
    };
    pergunta();
  },
  // 2) giroscopio
  async function giroscopio() {
    const st = h('p', { className: 'cal-medida' });
    tela('Giroscópio', 'Ponha o tanque no chão e não mexa por 3 segundos.', st, rodape());
    if (aj.imuLiga === 0) aj = await tq.ajuste('imuLiga', 1) || aj;   // estava desligado: liga
    const inicio = Date.now();
    while (passo === 1) {
      const e = tanque.e, demorando = Date.now() - inicio > 15000;
      if (!e.imuAchado) st.textContent = 'Giroscópio não encontrado. Confira os fios (SDA e SCL nos pinos 21 e 22, VCC 3,3 V, GND).';
      else if (e.imu) st.textContent = 'Giroscópio pronto! Rumo ' + Math.round(e.rumo) + '°';
      else st.textContent = (e.quieto ? 'Aprendendo o zero do giroscópio… não mexa.' : 'Esperando o tanque ficar parado…') + (demorando ? ' (está demorando: confira se nada está vibrando; se não resolver, toque em Pular)' : '');
      if (e.imu) { await espera(800); return proximo(); }
      await espera(400);
    }
  },
  // 3) forca minima de cada esteira (automatico, pelo giroscopio)
  async function forca() {
    const st = h('p', { className: 'cal-medida' });
    tela('Força mínima', 'No chão, com espaço em volta. Vou aumentar a força de cada esteira até o tanque começar a girar.', st,
      rodape(botao('Começar', async () => {
        for (const lado of ['esq', 'dir']) {
          st.textContent = 'Testando a esteira ' + (lado === 'esq' ? 'esquerda' : 'direita') + '…';
          await tq.cal('forca', lado);
          const c = await espereCal(st);
          if (c.resultado < 0) { st.textContent = c.msg; return; }
        }
        aj = await tq.ajustes(); await marca(BIT.forca);
        st.textContent = 'Esquerda ' + aj.forcaMinEsq + '%, direita ' + aj.forcaMinDir + '%.';
        await espera(1500); proximo();
      }, 'forte')));
  },
  // 4) rosto (servo): limites de baixo, cima e o meio
  async function rostoServo() {
    const val = { rostoBaixo: aj.rostoBaixo, rostoCima: aj.rostoCima, rostoMeio: aj.rostoMeio };
    const linha = (k, nome) => {
      const n = h('span', { textContent: val[k] + '°' });
      const r = h('input', { type: 'range', min: 0, max: 180, value: val[k], oninput: () => { val[k] = +r.value; n.textContent = r.value + '°'; mexe(val[k]); } });
      return h('label', { className: 'cal-linha' }, h('b', { textContent: nome }), r, n);
    };
    let t = 0; const mexe = g => { clearTimeout(t); t = setTimeout(() => fetchGraus(g), 80); };
    tela('Rosto (cabeça)', 'Mova cada barra até o rosto ficar no ponto certo, sem forçar o servo.',
      linha('rostoBaixo', 'Mais baixo'), linha('rostoCima', 'Mais alto'), linha('rostoMeio', 'Olhando reto'),
      rodape(botao('Salvar', async () => { for (const k in val) aj = await tq.ajuste(k, val[k]); await marca(BIT.rosto); tq.rostoMeio(); proximo(); }, 'forte')));
  },
  // 5) sonar
  async function sonar() {
    const st = h('p', { className: 'cal-medida' });
    tela('Sensor de distância', 'Ponha a mão a uns 20 cm na frente do sensor. O número deve chegar perto de 20.', st,
      rodape(botao('Está certo', async () => { await marca(BIT.sensor); proximo(); }, 'forte')));
    while (passo === 4) { st.textContent = tanque.e.dok ? Math.round(tanque.e.d) + ' cm' : 'sem leitura (confira TRIG 14 / ECHO 34)'; await espera(250); }
  },
  // 6) velocidade (tabela cm/s): de frente para uma parede
  async function velocidade() {
    const st = h('p', { className: 'cal-medida' });
    tela('Velocidade', 'Ponha o tanque de frente para uma parede, entre 1 e 2,5 metros. Ele vai andar e voltar 4 vezes.', st,
      rodape(botao('Começar', async () => {
        await tq.cal('velocidade');
        const c = await espereCal(st);
        if (c.resultado < 0) return;
        aj = await tq.ajustes(); tq.esqueceTabela();
        st.textContent = 'Velocidades: ' + [aj.cms25, aj.cms50, aj.cms75, aj.cms100].join(', ') + ' cm/s';
        await espera(1500); proximo();
      }, 'forte')));
  },
  // 7) giro: tempo de uma volta e um teste de 90 graus
  async function giro() {
    const st = h('p', { className: 'cal-medida' });
    tela('Giro', 'Com espaço em volta: o tanque vai dar uma volta, depois girar 90° para conferir.', st,
      rodape(botao('Começar', async () => {
        await tq.cal('giro'); const c = await espereCal(st);
        const r0 = tanque.e.rumo; st.textContent = 'Agora 90°…';
        await tq.gira(90);
        const girou = Math.round(tanque.e.rumo - r0);
        st.textContent = (c.resultado > 0 ? 'Uma volta em ' + (c.resultado / 1000).toFixed(1) + ' s. ' : '') + 'Girou ' + girou + '° (pedi 90°).';
        await marca(BIT.giro); await espera(2000); proximo();
      }, 'forte')));
  },
  async function fim() {
    tela('Pronto!', 'O tanque está calibrado. Tudo ficou guardado na placa.', h('div', { className: 'cal-botoes' }, botao('Fechar', () => fechar(), 'forte')));
  },
];
// o servo direto em graus (so na calibracao, pode passar dos limites atuais)
function fetchGraus(g) { return tq.rostoGraus(g); }

async function mostra() {
  await tq.calCancela();
  if (passo >= PASSOS.length) return fechar();
  PASSOS[passo]();
}
export async function abre(el, aoFechar) {
  caixa = el; fechar = aoFechar; passo = 0;
  if (!tanque.online) { caixa.replaceChildren(h('h2', { textContent: 'Tanque desligado' }), h('p', { textContent: 'Ligue o tanque e conecte o celular no Wi-Fi "Tanque" (senha tanque123).' })); return; }
  aj = await tq.ajustes() || {};
  mostra();
}
export function cancela() { passo = 99; tq.calCancela(); }
