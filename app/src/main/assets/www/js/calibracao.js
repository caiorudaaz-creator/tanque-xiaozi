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
  caixa.replaceChildren(h('div', { className: 'cal-passo', textContent: titulo === 'Calibrar sozinho' ? 'Automático' : 'Passo ' + (passo + 1) + ' de ' + PASSOS.length }),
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
// ------------------------------------------------------------------ CALIBRAR SOZINHO (pelo giroscopio, sem perguntas)
// 1) espera o giroscopio  2) liga cada esteira um instante e ve pelo giroscopio para que lado o tanque virou:
//    acha esteira invertida; 3) anda um pouco de frente para alguma coisa e ve pelo sensor se foi para frente
//    (se foi para tras, eram os lados trocados)  4) forca minima  5) procura uma parede girando e mede a velocidade
//    6) mede o giro e confere 90 graus. Tudo fica salvo na placa.
const rumo = () => +tanque.e.rumo || 0;
const dif = (a, b) => ((a - b + 540) % 360) - 180;
async function sinalDaEsteira(lado) {
  await espera(500);
  const r0 = rumo();
  await tq.cal('sentido', lado);
  for (let i = 0; i < 20; i++) { await espera(150); const c = await tq.calEstado(); if (c && c.fim) break; }
  await espera(600);
  return dif(rumo(), r0);
}
async function acertaSentidos(st) {
  for (let t = 0; t < 3; t++) {
    st('Ligando a esteira esquerda…');
    const e = await sinalDaEsteira('esq');
    st('Ligando a esteira direita…');
    const d = await sinalDaEsteira('dir');
    log('cal auto: esquerda girou', e.toFixed(1), 'direita', d.toFixed(1));
    if (Math.abs(e) < 3 && Math.abs(d) < 3) throw new Error('as esteiras não fizeram o tanque girar: ele está no chão? a bateria está carregada?');
    // esquerda para frente vira para a DIREITA (+); direita para frente vira para a ESQUERDA (-)
    let mudou = false;
    if (Math.abs(e) >= 3 && e < 0) { aj = await tq.ajuste('invEsq', aj.invEsq ? 0 : 1) || aj; mudou = true; }
    if (Math.abs(d) >= 3 && d > 0) { aj = await tq.ajuste('invDir', aj.invDir ? 0 : 1) || aj; mudou = true; }
    if (!mudou) return true;
  }
  return true;
}
/** anda um pouquinho e ve pelo sensor se foi para frente. true / false / null (sem nada na frente para medir) */
async function foiPraFrente() {
  const d0 = tanque.e.dok ? +tanque.e.d : 0;
  if (!d0 || d0 < 35 || d0 > 250) return null;
  for (let i = 0; i < 4; i++) { await tq.dirige(55, 0); await espera(180); }
  await tq.para(); await espera(600);
  const d1 = tanque.e.dok ? +tanque.e.d : 0;
  if (!d1) return null;
  const dd = d1 - d0;
  await tq.anda(-55, 700); await espera(300);   // volta
  return Math.abs(dd) < 3 ? null : dd < 0;
}
async function viraParaParede(st, perto = 35, longe = 250) {
  for (let i = 0; i < 9; i++) {
    const d = tanque.e.dok ? +tanque.e.d : 0;
    if (d >= perto && d <= longe) return true;
    st('Procurando uma parede…');
    await tq.gira(45); await espera(700);
  }
  return false;
}
export async function calibraSozinho(st = () => {}) {
  aj = await tq.ajustes() || aj;
  if (aj.imuLiga === 0) aj = await tq.ajuste('imuLiga', 1) || aj;
  st('Esperando o giroscópio (não mexa)…');
  for (let i = 0; i < 60 && !tanque.e.imu; i++) await espera(500);
  if (!tanque.e.imu) throw new Error('o giroscópio não ficou pronto');
  await marca(BIT.giro);
  await acertaSentidos(st);
  // lados trocados? (com sentidos certos pelo giro, so a ida para tras denuncia)
  st('Conferindo se anda para frente…');
  let frente = null;
  if (await viraParaParede(st)) frente = await foiPraFrente();
  if (frente === false) {
    log('cal auto: andou para tras -> lados trocados');
    aj = await tq.ajuste('trocaLados', aj.trocaLados ? 0 : 1) || aj;
    await acertaSentidos(st);
    frente = await foiPraFrente();
  }
  await marca(BIT.sentido);
  st('Medindo a força mínima de cada esteira…');
  for (const lado of ['esq', 'dir']) { await tq.cal('forca', lado); const c = await espereCal(); if (c.resultado < 0) throw new Error(c.msg); }
  aj = await tq.ajustes(); await marca(BIT.forca);
  let vel = false;
  if (await viraParaParede(st, 100, 250)) {
    st('Medindo a velocidade (anda e volta 4 vezes)…');
    await tq.cal('velocidade'); const c = await espereCal();
    vel = c.resultado >= 0; aj = await tq.ajustes(); tq.esqueceTabela();
  }
  st('Medindo o giro…');
  await tq.cal('giro'); await espereCal(); await tq.para();
  for (let i = 0; i < 20 && !tanque.e.quieto; i++) await espera(200);   // espera parar de rodar (embalo)
  await espera(400);
  const r0 = rumo(); await tq.gira(90); await espera(500);
  const girou = Math.round(dif(rumo(), r0));
  aj = await tq.ajustes();
  return { invEsq: aj.invEsq, invDir: aj.invDir, trocaLados: aj.trocaLados, forca: [aj.forcaMinEsq, aj.forcaMinDir], velocidade: vel, frente, girou };
}
function telaSozinho() {
  const st = h('p', { className: 'cal-medida' });
  tela('Calibrar sozinho', 'Ponha o tanque no chão, com espaço em volta e de preferência perto de uma parede. Ele mesmo testa as esteiras, a força e o giro pelo giroscópio.', st,
    h('div', { className: 'cal-botoes' },
      botao('Começar', async () => {
        try {
          const r = await calibraSozinho(t => { st.textContent = t; });
          st.textContent = 'Pronto! Esteiras ' + (r.invEsq || r.invDir || r.trocaLados ? 'corrigidas' : 'certas') + ', força ' + r.forca.join('% / ') + '%, ' +
            (r.velocidade ? 'velocidade medida, ' : 'velocidade não medida (sem parede), ') + 'giro de 90° deu ' + r.girou + '°.' +
            (r.frente === null ? ' Não achei nada na frente para conferir se anda para frente: se ele andar de ré quando mandar ir para frente, use a calibração com perguntas.' : '');
          caixa.append(h('div', { className: 'cal-botoes' }, botao('Ajustar o rosto e o sensor', () => { passo = 3; mostra(); }), botao('Fechar', () => fechar(), 'forte')));
        } catch (e) { st.textContent = 'Parei: ' + (e.message || e); }
      }, 'forte'),
      botao('Com perguntas (passo a passo)', () => { passo = 0; mostra(); }, 'leve')));
}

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
  await tq.calCancela();
  telaSozinho();
}
export function cancela() { passo = 99; tq.calCancela(); }
