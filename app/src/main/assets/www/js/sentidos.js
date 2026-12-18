// SENTIDOS: o acelerometro e o giroscopio do PROPRIO CELULAR (que fica em cima do tanque) sentem o que acontece
// com o corpo dele, sem depender da placa: batida andando, pancada, sacudida, queda, ficar de lado ou de cabeca
// para baixo, ser empurrado ou rodado com a mao. Cada coisa vira uma fala com a voz do XiaoZhi.
// O "para cima" e aprendido parado no chao (o celular pode estar em pe, deitado ou de lado no suporte).
// Se o giroscopio da placa nao estiver funcionando, o celular tambem avisa "me pegaram" / "de volta no chao".
import { cfg, ouve, avisa, log, sorteia, limita } from './nucleo.js';
import { tanque } from './tanque.js';
import * as acoes from './acoes.js';
import { voz } from './voz.js';
import { emocao, olha } from './rosto.js';
import { jeito } from './jeito.js';

const G = 9.81;
// limiares (m/s2) por sensibilidade: 1 = pouca, 2 = normal, 3 = muita
const NIVEIS = {
  1: { batida: 13, batidaAndando: 17, sacode: 7, empurra: 2.0 },
  2: { batida: 9, batidaAndando: 12, sacode: 5, empurra: 1.4 },
  3: { batida: 6.5, batidaAndando: 9, sacode: 3.8, empurra: 1.0 },
};
const lim = () => NIVEIS[cfg.sensSentidos] || NIVEIS[2];

export const sentidos = {
  funciona: false,          // chegou pelo menos uma leitura do sensor do celular
  pronto: false,            // ja aprendeu o "para cima" no chao
  a: [0, 0, G],             // aceleracao com gravidade (m/s2), ultima leitura
  lin: 0,                   // aceleracao sem a gravidade (m/s2): trancos
  rot: 0,                   // giro do celular (graus/s)
  incl: 0,                  // graus entre o "para cima" de agora e o do chao
  vert: 0,                  // aceleracao vertical sem a gravidade (m/s2; + = subindo)
  virado: '',               // '', 'lado' ou 'cabeca' (caido e parado assim)
  pegoCelular: false,       // "me pegaram" pelo celular (so vale quando a placa nao sabe)
  ultReacao: 0,             // quando reagiu por ultimo (as vontades nao reagem ao mesmo toque de novo)
  ultimo: '',               // o ultimo que sentiu
  contagem: {},             // quantas vezes sentiu cada coisa (para o painel e os testes)
};
const s = sentidos;

// ------------------------------------------------------------------ o que ele fala
const FALAS = {
  motorParado: ['Mandei andar e não saí do lugar. Acho que minhas esteiras estão sem força.', 'Ué, os motores não responderam. Confere minha bateria?', 'Tentei me mexer e nada. Tô preso ou sem bateria.'],
  bateuFrente: ['Ai! Essa parede veio do nada.', 'Bati. Sim, eu vi. Tarde demais.', 'Opa, freio ruim hoje.'],
  bateuInvisivel: ['Bati em alguma coisa que eu nem vi. Que ótimo.', 'Ei! Quem colocou isso aí?', 'Ai! De onde saiu isso?'],
  pancada: ['Ei! Isso doeu, sabia?', 'Ô, calma aí! Sem bater.', 'Precisava disso?', 'Bate não, conversa.'],
  sacudida: ['Para de me sacudir! Já tô tonto.', 'Chega! Eu não sou chocalho.', 'Ei, ei, ei! Me larga!'],
  sacudidaDeNovo: ['De novo? Sério?', 'Tô ficando bravo, hein.'],
  rodado: ['Ei! Quem tá me girando?', 'Uou, tudo rodando. Para com isso.', 'Eu sei girar sozinho, obrigado.'],
  empurrado: ['Ei, pra onde você tá me levando?', 'Tá me empurrando por quê?', 'Opa, não pedi carona.'],
  queda: ['Ei! Tô caindo!', 'Opa, opa, opa!'],
  caiu: ['Ai. Que tombo.', 'Caí. Alguém viu isso?'],
  lado: ['Caí de lado. Uma ajudinha aqui?', 'Tombei. Me desvira, por favor.'],
  cabeca: ['Tô de cabeça pra baixo. Me desvira!', 'Virei de ponta-cabeça. Socorro, sério.'],
  desvirou: ['Valeu. Bem melhor.', 'Obrigado. Agora sim.'],
};
// jeito fofinho (Menu > Jeito dele > Personalidade): as mesmas reacoes, com carinho
const FOFO = {
  bateuFrente: ['Ai! Bati de frente!', 'Opa, trombei!'], bateuInvisivel: ['Ui, bati em alguma coisa que eu não vi!'],
  pancada: ['Ai! Isso doeu!', 'Ei, cuidado comigo!'], sacudida: ['Uaaa, que sacolejo! Tô ficando tonto!'], sacudidaDeNovo: ['De novo? Minha cabeça tá girando!'],
  rodado: ['Uiii, tudo rodando!'], empurrado: ['Ei, pra onde você tá me levando?'], queda: ['Socorro! Tô caindo!'], caiu: ['Ai, que tombo!'],
  lado: ['Ai, caí de lado! Me desvira, por favor?'], cabeca: ['Tô de cabeça pra baixo! Me ajuda!'], desvirou: ['Ufa, obrigado!'],
};
// o que aconteceu, para o XiaoZhi reagir com as palavras dele (a frase das listas acima so guia o tom)
const SITUACAO = {
  bateuFrente: 'você bateu de frente numa parede andando.', bateuInvisivel: 'você bateu em alguma coisa que não viu, andando.',
  pancada: 'alguém deu uma pancada em você.', sacudida: 'alguém está te sacudindo.', sacudidaDeNovo: 'alguém te sacudiu DE NOVO, você já está ficando bravo.',
  rodado: 'alguém está te girando com a mão.', empurrado: 'alguém está te empurrando pelo chão.', queda: 'você está caindo agora!',
  caiu: 'você acabou de levar um tombo.', lado: 'você tombou e está caído de lado; peça para te desvirarem.',
  cabeca: 'você está de cabeça para baixo; peça para te desvirarem.', desvirou: 'te desviraram e você voltou a ficar em pé.',
  motorParado: 'você tentou andar, mas as esteiras não se mexeram (motor sem força ou bateria fraca); avise a pessoa.',
};
const ultFala = {};
let irritacao = 0, ultIrrita = 0;
const esperaPor = { motor: 20000, pancada: 6000, sacudida: 8000, rodado: 8000, empurrado: 10000, bateu: 4000, queda: 3000, virado: 15000 };
const ultTipo = {};
let nSacudidas = 0;

function reage(tipo, falas, emo, { olharY = 0, grupo = tipo } = {}) {
  const agora = Date.now();
  s.contagem[tipo] = (s.contagem[tipo] || 0) + 1;
  s.ultimo = tipo;
  log('sentiu:', tipo, '(lin ' + s.lin.toFixed(1) + ', rot ' + s.rot.toFixed(0) + ', incl ' + s.incl.toFixed(0) + ')');
  avisa('sentidos:evento', tipo);
  if (cfg.reageSentidos === false) return;
  if (agora - (ultTipo[grupo] || 0) < (esperaPor[grupo] || 5000)) return;
  ultTipo[grupo] = agora; s.ultReacao = agora;
  // mexeram nele varias vezes seguidas: vai ficando nervoso (olhos bravos por mais tempo e a IA sabe que e de novo)
  const mexeram = ['pancada', 'empurrado', 'rodado', 'sacudida', 'sacudidaDeNovo'].includes(tipo);   // alguem mexeu nele (bater andando nao conta)
  if (mexeram) { irritacao = agora - ultIrrita < 60000 ? irritacao + 1 : 1; ultIrrita = agora; }
  else if (agora - ultIrrita > 60000) irritacao = 0;
  const DURA = { tonto: 9000, assustado: 7000, bravo: 6000, triste: 6000, surpresa: 4000 };
  if (['pancada', 'empurrado', 'rodado', 'sacudida', 'sacudidaDeNovo'].includes(tipo) && irritacao >= 3 && emo !== 'tonto') emo = 'bravo';
  if (emo) emocao(emo, (DURA[emo] || 5000) + Math.min(4, Math.max(0, irritacao - 1)) * 2000, { forte: true });
  if (olharY) olha(0, olharY, 1500);
  if (jeito() === 'fofo' && FOFO[tipo]) falas = FOFO[tipo];
  const f = sorteia(falas.filter(x => x !== ultFala[tipo])) || falas[0];
  ultFala[tipo] = f;
  const vezes = !mexeram ? '' : irritacao >= 3 ? ' Já é a ' + irritacao + 'ª vez seguida que mexem em você: você está ficando nervoso de verdade.' : irritacao === 2 ? ' É a segunda vez seguida.' : '';
  voz.reage((SITUACAO[tipo] || tipo) + vezes, f, { validade: ['lado', 'cabeca'].includes(tipo) ? 10000 : 4000, grupo: 'sentidos' });
}

// ------------------------------------------------------------------ contas
const prod = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
const tam = v => Math.sqrt(prod(v, v));
let gLP = null, ref = null, g0 = G, ultT = 0;
let calmoDesde = 0, quedaDesde = 0, ultQueda = 0, inclDesde = 0, empurraDesde = 0, rodaDesde = 0;
let batidaPendente = null;   // {t, pico}: espera um pouquinho para ver se nao era uma sacudida
const trancos = [];           // quando a aceleracao passou do limiar da sacudida (subidas)
let acimaSacode = false, ultPouso = 0, viradoDesde = 0, dirTranco = [0, 0, 0];

const andando = () => !!tanque.e.mov && tanque.e.mov !== 'parado';
/** o proprio robo acabou de se mexer (qualquer pedido do app a placa, inclusive os passinhos da danca): tranco dele nao e de ninguem */
const proprio = t => andando() || Date.now() - (tanque.ultMov || 0) < 1500;
const placaSabe = () => tanque.online && tanque.e.imu === 1;
// o celular fica em cima do servo da cabeca: quando a cabeca sobe/desce (pelo app ou pelo controle) e quando o alto-falante
// vibra, o celular sente "trancos" e "inclinacao" que nao sao do corpo. Quem manda e o giroscopio da placa (no chassi):
// - com a placa sabendo, batida/pancada/sacudida/queda vem dela (DA_PLACA) e "virado" usa a inclinacao DELA;
// - o celular so sente rodado/empurrado quando o chassi nao esta parado, e nunca enquanto ele fala.
const chassiQuieto = () => placaSabe() && tanque.e.quieto === 1;
const falandoAgora = () => voz.falando() || Date.now() - fimFala < 800;
let fimFala = 0;
ouve('voz:calou', () => { fimFala = Date.now(); });

/** uma leitura do sensor: a = aceleracao com gravidade [x,y,z] (m/s2), r = giro [a,b,g] (graus/s), t = ms */
export function processa(a, r, t) {
  if (!a || a.some(v => v == null || isNaN(v))) return;
  const dt = ultT ? limita((t - ultT) / 1000, 0.001, 0.2) : 0.016; ultT = t;
  s.funciona = true;
  s.a = a;
  if (!gLP) gLP = a.slice();
  const k = dt / (0.35 + dt);
  for (let i = 0; i < 3; i++) gLP[i] += (a[i] - gLP[i]) * k;
  const d = [a[0] - gLP[0], a[1] - gLP[1], a[2] - gLP[2]];
  s.lin = tam(d);
  s.rot = r ? Math.sqrt(r.reduce((x, v) => x + (v || 0) * (v || 0), 0)) : 0;
  const m = tam(a), mg = tam(gLP) || G;

  // aprende o "para cima" e quanto o celular mede de gravidade: parado e calmo (e a placa nao diz que esta no colo)
  const calmo = s.lin < 0.35 && s.rot < 4 && Math.abs(m - mg) < 0.4;
  if (calmo) { if (!calmoDesde) calmoDesde = t; } else calmoDesde = 0;
  const calmoHa = calmoDesde ? t - calmoDesde : 0;
  if (calmoHa > 1500 && !tanque.e.pego && !s.pegoCelular) {
    const cima = gLP.map(v => v / mg);
    if (!ref) { ref = cima; g0 = mg; s.pronto = true; log('sentidos: aprendi o "para cima" do celular', ref.map(v => v.toFixed(2)).join(' ')); }
    else if (s.incl < 12 && !s.virado) { for (let i = 0; i < 3; i++) ref[i] += (cima[i] - ref[i]) * 0.02; const n = tam(ref); for (let i = 0; i < 3; i++) ref[i] /= n; g0 += (mg - g0) * 0.02; }
  }
  if (ref) {
    s.incl = Math.acos(limita(prod(gLP, ref) / mg, -1, 1)) * 57.2958;
    s.vert = prod(a, ref) - g0;
  }
  const L = lim(), mexendo = andando(), meu = proprio(t), placa = placaSabe(), falando = falandoAgora();

  // queda livre: quase sem gravidade por um instante
  if (m < 3.5) { if (!quedaDesde) quedaDesde = t; } else quedaDesde = 0;
  if (quedaDesde && t - quedaDesde > 110 && t - ultQueda > 2000 && !placa) {
    ultQueda = t; batidaPendente = null;
    if (acoes.ocupado() || mexendo) acoes.para('caindo');
    reage('queda', FALAS.queda, 'assustado', { grupo: 'queda' });
  }
  // tranco forte: batida (andando) ou pancada (parado). Espera 350 ms para ver se nao e sacudida.
  const recemCaiu = t - ultQueda < 1500;
  if (s.lin > (mexendo ? L.batidaAndando : L.batida) && !batidaPendente && !placa && (mexendo || !falando)) batidaPendente = { t, pico: s.lin, mexendo };
  if (batidaPendente) batidaPendente.pico = Math.max(batidaPendente.pico, s.lin);
  // sacudida: varios trancos seguidos (subidas acima do limiar) em pouco tempo
  // um tranco conta quando passa do limiar indo para um lado diferente do anterior (vai e volta)
  if (s.lin > L.sacode) {
    if (!acimaSacode || prod(d, dirTranco) < 0) { trancos.push(t); ultPouso = t; dirTranco = d; }
    acimaSacode = true;
  } else if (s.lin < L.sacode * 0.6) acimaSacode = false;
  while (trancos.length && t - trancos[0] > 1500) trancos.shift();
  if (trancos.length >= 4 && !mexendo && !placa && !falando && !(meu && Date.now() - (tanque.ultMov || 0) < 800)) {
    trancos.length = 0; batidaPendente = null;
    nSacudidas = Date.now() - (ultTipo.sacudida || 0) < 30000 ? nSacudidas + 1 : 1;
    reage('sacudida', nSacudidas > 1 && Date.now() - (ultTipo.sacudida || 0) > (esperaPor.sacudida) ? FALAS.sacudidaDeNovo : FALAS.sacudida, 'tonto');
  }
  const seguidos = trancos.filter(x => t - x < 450).length;   // trancos seguidos: pode ser sacudida, espera mais um pouco
  if (batidaPendente && t - batidaPendente.t > 350 && !(seguidos >= 2 && t - batidaPendente.t < 1600)) {
    const b = batidaPendente; batidaPendente = null;
    if (recemCaiu) reage('caiu', FALAS.caiu, 'triste', { grupo: 'queda' });
    else if (b.mexendo) {
      const naFrente = tanque.e.dok && tanque.e.d > 0 && tanque.e.d < 30;
      if (['anda', 'gira', 'passos', 'explora'].includes(tanque.e.mov) || acoes.ocupado()) acoes.para('bati');
      reage(naFrente ? 'bateuFrente' : 'bateuInvisivel', naFrente ? FALAS.bateuFrente : FALAS.bateuInvisivel, 'assustado', { grupo: 'bateu' });
    } else if (!meu) reage('pancada', FALAS.pancada, 'bravo');
  }

  // parado: rodado com a mao (giro grande por um tempo) ou empurrado (tranco medio por um tempo)
  if (!mexendo && !meu && !falando && !chassiQuieto() && !tanque.e.pego && !s.pegoCelular && ref) {
    if (s.rot > 90) { if (!rodaDesde) rodaDesde = t; } else if (s.rot < 40) rodaDesde = 0;
    if (rodaDesde && t - rodaDesde > 700) { rodaDesde = 0; reage('rodado', FALAS.rodado, 'tonto'); }
    const horiz = Math.sqrt(Math.max(0, s.lin * s.lin - s.vert * s.vert));
    if (horiz > L.empurra && s.lin < L.sacode && s.incl < 15) { if (!empurraDesde) empurraDesde = t; } else if (horiz < L.empurra * 0.5) empurraDesde = 0;
    if (empurraDesde && t - empurraDesde > 450) { empurraDesde = 0; reage('empurrado', FALAS.empurrado, 'surpresa'); }
  } else { rodaDesde = 0; empurraDesde = 0; }

  // caido de lado ou de cabeca para baixo: inclinado demais e parado assim
  if (ref) {
    // com a placa: a inclinacao do chassi. So o celular: a cabeca tambem inclina o celular, entao exige mais e a cabeca parada ha 3 s
    const incl = placa && typeof tanque.e.incl === 'number' ? tanque.e.incl : s.incl;
    const cabecaMexeu = !placa && Date.now() - (tanque.ultMov || 0) < 3000;
    const pos = cabecaMexeu ? '' : incl > 140 ? 'cabeca' : incl > (placa ? 60 : 75) ? 'lado' : '';
    if (pos && calmoHa > 1000) { if (!viradoDesde) viradoDesde = t; } else if (!pos) viradoDesde = 0;
    if (pos && viradoDesde && t - viradoDesde > 800 && s.virado !== pos) {
      s.virado = pos;
      if (acoes.ocupado() || mexendo) acoes.para('virou');
      reage(pos, FALAS[pos], 'assustado', { grupo: 'virado' });
    } else if (!pos && s.virado && incl < 20 && calmoHa > 800) {
      s.virado = '';
      if (cfg.reageSentidos !== false) { emocao('feliz', 2500); voz.reage(SITUACAO.desvirou, sorteia(jeito() === 'fofo' ? FOFO.desvirou : FALAS.desvirou), { validade: 6000, grupo: 'sentidos' }); }
      avisa('sentidos:evento', 'desvirou');
    }
  }

  // "me pegaram" pelo celular: so quando a placa nao tem giroscopio funcionando
  if (!placaSabe() && ref) {
    const fora = !mexendo && (s.incl > 35 && s.incl < 60 || Math.abs(s.vert) > 2.5) && !s.virado;
    if (fora) { if (!inclDesde) inclDesde = t; } else inclDesde = 0;
    if (!s.pegoCelular && inclDesde && t - inclDesde > 250) {
      s.pegoCelular = true; avisa('tanque:evento', { tipo: 'imu:pego', txt: 'fora do chao (celular)' });
    } else if (s.pegoCelular && s.incl < 12 && calmoHa > 2000 && (t - ultPouso < 5000 || calmoHa > 4000)) {
      s.pegoCelular = false; avisa('tanque:evento', { tipo: 'imu:chao', txt: 'de volta no chao (celular)' });
    }
  } else if (s.pegoCelular) s.pegoCelular = false;
}

/** carinho: a irritacao acumulada passa */
export function acalma() { irritacao = 0; }

/** esquece o "para cima" (aprende de novo na proxima vez que ficar parado no chao) */
export function reaprende() { ref = null; s.pronto = false; s.virado = ''; }

// ------------------------------------------------------------------ o sensor do celular
let ultimaLeitura = 0;
function aoMovimento(ev) {
  const g = ev.accelerationIncludingGravity, r = ev.rotationRate;
  if (!g || g.x == null) return;
  ultimaLeitura = Date.now();
  processa([g.x, g.y, g.z], r ? [r.beta || 0, r.gamma || 0, r.alpha || 0] : null, performance.now());   // giro em volta de x, y, z
}
export function inicia() {
  if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) { log('sentidos: este celular não tem acelerômetro para a página'); return; }
  window.addEventListener('devicemotion', aoMovimento);
  setTimeout(() => { if (!ultimaLeitura) log('sentidos: nenhuma leitura do acelerômetro do celular ainda'); }, 5000);
}
sentidos.processa = processa;
sentidos.reaprende = reaprende;
// o app pausado (Spotify na frente) nao recebe leituras: ao voltar, recomeca as contas
ouve('tanque:reiniciou', () => { batidaPendente = null; });

// movimentos no proprio tanque, pelo giroscopio da placa (no chassi): rodado com a mao e empurrado pelo chao.
// So quando ele esta parado, nao pediu movimento ha 1,5 s e nao esta no colo. Duas leituras seguidas (~0,4 s) para ter certeza.
let rodaPlaca = 0, empurraPlaca = 0;
ouve('tanque:estado', e => {
  if (!placaSabe() || andando() || Date.now() - (tanque.ultMov || 0) < 1500 || e.pego || e.cal) { rodaPlaca = empurraPlaca = 0; return; }
  rodaPlaca = Math.abs(e.taxa || 0) > 60 ? rodaPlaca + 1 : 0;
  empurraPlaca = (e.lin || 0) > 0.06 && Math.abs(e.taxa || 0) < 30 ? empurraPlaca + 1 : 0;
  if (rodaPlaca >= 2) { rodaPlaca = 0; reage('rodado', FALAS.rodado, 'tonto'); }
  else if (empurraPlaca >= 2) { empurraPlaca = 0; reage('empurrado', FALAS.empurrado, 'surpresa'); }
});

// a placa 6.5 sente o mesmo pelo acelerometro dela (na hora, mesmo sem o celular): quem sentir primeiro fala; o outro fica quieto
const DA_PLACA = {
  'imu:batida': ev => /frente/.test(ev.txt) ? ['bateuFrente', FALAS.bateuFrente, 'assustado', 'bateu'] : ['bateuInvisivel', FALAS.bateuInvisivel, 'assustado', 'bateu'],
  'imu:pancada': () => ['pancada', FALAS.pancada, 'bravo', 'pancada'],
  'imu:sacode': () => ['sacudida', FALAS.sacudida, 'tonto', 'sacudida'],
  'imu:queda': () => ['queda', FALAS.queda, 'assustado', 'queda'],
  'motor:parado': () => ['motorParado', FALAS.motorParado, 'triste', 'motor'],   // placa 6.6: mandou andar e o giroscopio nao sentiu nada
};
ouve('tanque:evento', ev => {
  const f = DA_PLACA[ev.tipo]; if (!f) return;
  const [tipo, falas, emo, grupo] = f(ev);
  if (tipo === 'bateuFrente' || tipo === 'bateuInvisivel') { if (acoes.ocupado()) acoes.para('bati'); }
  else if (tipo === 'motorParado') { if (acoes.ocupado()) acoes.para('motor sem forca'); }   // acontece logo depois de mandar andar: nao filtrar pelo ultMov
  else if (Date.now() - (tanque.ultMov || 0) < 1000) return;   // tranco da propria cabeca/esteira que o app acabou de mexer
  reage(tipo, falas, emo, { grupo });
});
