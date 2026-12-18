// VONTADES: o que o amiguinho faz sozinho quando ninguem pediu nada.
// Olha para quem esta perto, cumprimenta quem conhece, fica curioso com coisas novas,
// se entedia e vai passear, reclama quando pegam no colo, fica com sono com a bateria fraca.
// Nunca atrapalha: nao age durante conversa nem durante uma atividade pedida.
import { cfg, ouve, limita, sorteia, log } from './nucleo.js';
import { tanque } from './tanque.js';
import * as tq from './tanque.js';
import * as acoes from './acoes.js';
import { voz } from './voz.js';
import { visao } from './visao.js';
import { memoria } from './memoria.js';
import { emocao, olha, rosto } from './rosto.js';
import { executa } from './comandos.js';
import { musica } from './musica.js';
import { aberto as menuAberto } from './menu.js';
import { sentidos, acalma } from './sentidos.js';
import { danca } from './tiques.js';

const v = { ultConvite: 0, humor: 0, tedio: 0, ultConversa: Date.now(), ultFalaSozinho: 0, ultPessoa: 0, coisasVistas: new Map(), sonoAvisado: false, rostoPos: 50 };
export const vontades = v;

// livre: ninguem conversando, nada pedido rodando, menu fechado, sem calibracao, e nao mandaram parar ha pouco
const livre = () => cfg.vontades && !acoes.ocupado() && !menuAberto() && !tanque.e.cal && voz.estado !== 'falando' && voz.estado !== 'pensando'
  && Date.now() - v.ultConversa > 45000 && Date.now() - acoes.atividade.parouEm > 20000;
const podeFalar = (ms = 180000) => cfg.falaSozinho && Date.now() - v.ultFalaSozinho > ms;
function falaSozinho(situacao, frase) {
  v.ultFalaSozinho = Date.now();
  if (!voz.comenta(situacao)) voz.diz(frase);
}

ouve('voz:ouviu', () => { v.ultConversa = Date.now(); v.tedio = 0; v.humor = Math.min(1, v.humor + 0.05); });
// humor (-1 irritado .. 1 de bem): pancada, sacudida e tombo irritam; conversa, aprovacao e tempo acalmam
ouve('sentidos:evento', t => { if (['pancada', 'sacudida', 'rodado', 'caiu', 'lado', 'cabeca'].includes(t)) v.humor = Math.max(-1, v.humor - 0.25); });
ouve('nota', n => { v.humor = limita(v.humor + (n > 0 ? 0.3 : -0.2), -1, 1); });
export const humor = () => v.humor;

// quem chegou
ouve('visao:reconheceu', nome => {
  const antes = memoria.viu(nome);
  v.ultPessoa = Date.now(); v.tedio = 0;
  if (!cfg.vontades || acoes.ocupado() || voz.estado === 'falando') return;
  const sumido = Date.now() - antes;
  if (antes && sumido < 10 * 60000) return;
  emocao('feliz', 4000);
  const fatos = memoria.pessoa(nome).fatos.slice(-3).join('; ');
  falaSozinho('Você acabou de ver ' + nome + (antes ? ' (não via há ' + Math.round(sumido / 3600000) + ' horas)' : '') + '. Cumprimente pelo nome' + (fatos ? '. Você sabe: ' + fatos : '') + '.', 'Oi, ' + nome + '!');
});

// chegou alguem / chegou pertinho: a camera fica sempre ligada vigiando. Conhecidos sao cumprimentados pelo nome
// (visao:reconheceu, acima); quem a camera nao conhece recebe um "oi, quem e voce?". Quem se aproxima ganha um oi.
const c2 = { ultRosto: 0, chegouEm: 0, menorW: 1, ultOi: 0, ultPerto: 0 };
const podeCumprimentar = () => cfg.vontades && !acoes.ocupado() && !menuAberto() && voz.estado !== 'falando' && voz.estado !== 'pensando'
  && Date.now() - v.ultConversa > 15000 && !musica.tocando();
ouve('visao:cena', c => {
  const agora = Date.now(), f = c.rostos[0];
  if (!f) { if (agora - c2.ultRosto > 5000) { c2.chegouEm = 0; c2.menorW = 1; } return; }
  if (agora - c2.ultRosto > 45000) c2.chegouEm = agora;          // ninguem havia 45 s: chegou alguem
  c2.ultRosto = agora;
  c2.menorW = Math.min(c2.menorW, f.w);
  // desconhecido: espera ~3,5 s o reconhecimento; se ninguem tem esse rosto, cumprimenta e pergunta o nome
  if (c2.chegouEm && agora - c2.chegouEm > 3500) {
    const conhecido = c.rostos.some(r => r.nome);
    c2.chegouEm = 0;
    if (!conhecido && agora - c2.ultOi > 180000 && podeCumprimentar()) {
      c2.ultOi = agora; emocao('feliz', 3000);
      falaSozinho('Chegou uma pessoa que você ainda não conhece na sua frente. Cumprimente numa frase curta, do seu jeito, e pergunte o nome dela.', sorteia(['Opa, rosto novo. Quem é você?', 'Oi. Ainda não te conheço. Qual é o seu nome?']));
    }
  }
  // chegou pertinho (o rosto ficou bem maior)
  if (f.w > Math.max(0.2, c2.menorW * 1.8) && agora - c2.ultPerto > 120000 && agora - c2.ultOi > 20000 && podeCumprimentar()) {
    c2.ultPerto = agora; c2.menorW = f.w;
    emocao(sorteia(['feliz', 'amor']), 3000);
    voz.diz(f.nome ? sorteia(['E aí, ' + f.nome + '. Chegou perto, hein.', 'Oi, ' + f.nome + '. Precisa de mim?']) : sorteia(['Opa, chegou perto. Oi.', 'Oi. Veio me ver?']));
  }
});

// o que a camera ve: olhar natural (rosto e olhos acompanham quem esta perto) e curiosidade
ouve('visao:cena', c => {
  if (c.rostos.length) { v.ultPessoa = Date.now(); v.tedio = Math.max(0, v.tedio - 1); }
  if (acoes.ocupado() || musica.dancando) return;
  const f = c.rostos[0];
  if (f) {
    olha((f.x - 0.5) * 2, (f.y - 0.5) * 2, 600);
    if (!cfg.vontades || menuAberto() || tanque.e.cal) return;
    if (Math.abs(f.y - 0.5) > 0.12) { v.rostoPos = limita(v.rostoPos - (f.y - 0.5) * 20, 0, 100); tq.rosto(v.rostoPos); }
    if (Math.abs(f.x - 0.5) > 0.3 && f.w > 0.06 && tanque.e.mov === 'parado' && Date.now() - acoes.atividade.parouEm > 20000) tq.dirige(0, (f.x - 0.5) * 70);   // vira o pescoco para quem esta perto
    return;
  }
  // coisa nova (que nao via ha 10 min): fica curioso
  for (const o of c.objetos) {
    if (o.rotulo === 'person' || o.score < 0.6) continue;
    const ult = v.coisasVistas.get(o.rotulo) || 0;
    v.coisasVistas.set(o.rotulo, Date.now());
    if (Date.now() - ult < 600000) continue;
    olha((o.x - 0.5) * 2, (o.y - 0.5) * 2, 2000);
    emocao('curioso', 2500, { semLed: true });
    if (livre() && podeFalar()) falaSozinho('Você está vendo ' + o.nome + ' na sua frente. Comente com curiosidade.', sorteia(['Olha, ' + o.nome + '!', 'Ué, ' + o.nome + '?']));
    break;
  }
});

// colo e chao: pede para voltar para o chao (e pede de novo se continuar no colo)
const NO_COLO = ['Ei, me coloca no chão. Eu tenho esteira, não asa.', 'Me põe no chão, por favor. Aqui em cima eu não sirvo pra nada.',
  'Opa, alto demais. Me coloca no chão?'];
let tColo = 0, vezesColo = 0, ultObrigadoChao = 0;
function pedeChao() {
  if (!(tanque.e.pego || sentidos.pegoCelular) || vezesColo >= 3) return;
  if (sentidos.virado) { tColo = setTimeout(pedeChao, 15000); return; }   // caido de lado: quem fala e o sentidos.js
  vezesColo++;
  emocao(vezesColo > 1 ? 'triste' : 'assustado', 7000, { forte: true });
  voz.reage(vezesColo > 1 ? 'você continua no colo, fora do chão, e não gosta disso.' : 'te pegaram no colo e tiraram você do chão.', NO_COLO[(vezesColo - 1) % NO_COLO.length], { validade: 6000, grupo: 'colo' });
  tColo = setTimeout(pedeChao, 15000 + vezesColo * 5000);
}
ouve('tanque:evento', ev => {
  if (ev.tipo === 'imu:pego') { acoes.para('me pegaram'); clearTimeout(tColo); vezesColo = 0; pedeChao(); }
  if (ev.tipo === 'imu:chao') {
    clearTimeout(tColo); emocao('feliz', 2500);
    if (vezesColo && Date.now() - ultObrigadoChao > 120000) { ultObrigadoChao = Date.now(); voz.reage('te colocaram de volta no chão.', sorteia(['Chão firme, finalmente.', 'Bem melhor assim.']), { validade: 5000, grupo: 'colo' }); }
    vezesColo = 0;
  }
});

// toquinho: parado e quieto, alguem da um toque nele -> o giroscopio deixa de estar "quieto" por um instante.
// So vale se o proprio robo nao se mexeu nem pediu nada a placa, nao esta falando nem tocando musica.
const TOQUE = ['Ei! Quem me cutucou?', 'Hum? Me chamou?', 'Opa. Pode falar, estou ouvindo.', 'Que foi? Tô aqui.',
  'Ai, que susto. Fala.', 'Toc toc. Quem é?', 'Cutucou, agora fala.'];
let quietoAntes = null, saiuQuieto = 0, ultToque = 0, toques = 0, ultFalaToque = 0;
ouve('tanque:estado', e => {
  const agora = Date.now();
  const calmo = e.mov === 'parado' && !e.pego && agora - tanque.ultPedido > 2500 && !acoes.ocupado()
    && voz.estado !== 'falando' && !voz.falando() && !e.cal && !menuAberto() && !musica.tocando();
  if (!calmo) { quietoAntes = null; saiuQuieto = 0; return; }
  if (quietoAntes === true && !e.quieto) saiuQuieto = agora;
  if (e.quieto && saiuQuieto) {
    const durou = agora - saiuQuieto; saiuQuieto = 0;
    if (durou < 2500 && agora - ultToque > 1200 && agora - sentidos.ultReacao > 4000 && cfg.reageToque !== false) cutucado('no corpo');
  } else if (saiuQuieto && agora - saiuQuieto > 2500) saiuQuieto = 0;   // mexeu muito tempo: empurraram, nao foi toque
  quietoAntes = !!e.quieto;
});

/** alguem cutucou (no corpo do tanque ou no rosto, na tela): reacao curta; varias seguidas deixam nervoso */
function cutucado(onde) {
  const agora = Date.now();
  toques = agora - ultToque < 45000 ? toques + 1 : 1;
  ultToque = agora; log('cutucão', onde, toques);
  v.humor = Math.max(-1, v.humor - (toques >= 4 ? 0.1 : 0));
  if (toques >= 4) emocao('bravo', 5000 + Math.min(4, toques - 4) * 2000, { forte: true });
  else if (toques === 3) emocao('desconfiado', 4000) || emocao('bravo', 3000);
  else emocao(sorteia(['surpresa', 'curioso', 'piscadinha']), 3500);
  olha(0, -0.3, 1200);
  // fala no maximo a cada 8 s (cutucao rapido so mexe os olhos), e mais cedo se ja esta nervoso
  if (agora - ultFalaToque > 8000 || (toques >= 4 && agora - ultFalaToque > 4000)) {
    ultFalaToque = agora;
    const f = sorteia(TOQUE.filter(x => x !== v.ultFraseToque)); v.ultFraseToque = f;
    voz.reage(toques >= 4 ? 'alguém já te cutucou ' + toques + ' vezes seguidas (' + onde + '); você está ficando nervoso, peça para parar.'
      : 'alguém te deu um toquinho/cutucou você (' + onde + ').', toques >= 4 ? 'Ei, chega de me cutucar!' : f, { grupo: 'toque' });
  }
}
ouve('rosto:cutucao', () => { if (cfg.reageToque !== false) cutucado('no rosto, na tela'); });

// carinho: arrastar o dedo no rosto. Olhos de amor, se acalma (passa a irritacao), e com muito carinho fica com sono
let carinhoDesde = 0, ultCarinho = 0, ultFalaCarinho = 0;
ouve('rosto:carinho', () => {
  const agora = Date.now();
  if (agora - ultCarinho > 3000) carinhoDesde = agora;
  ultCarinho = agora;
  toques = 0; acalma();
  v.humor = Math.min(1, v.humor + 0.03);
  const durou = agora - carinhoDesde;
  emocao(durou > 20000 ? 'sono' : 'amor', durou > 20000 ? 8000 : 4000, { forte: true });
  if (agora - ultFalaCarinho > 30000 && durou > 1500) {
    ultFalaCarinho = agora;
    voz.reage(durou > 20000 ? 'estão te fazendo carinho faz tempo e você ficou com soninho, relaxado.' : 'alguém está te fazendo carinho no rosto; você gosta, mesmo sendo marrento.',
      durou > 20000 ? 'Hum... assim eu durmo.' : 'Tá, isso é bom. Não conta pra ninguém.', { grupo: 'toque', validade: 5000 });
  }
});

// a cada 5 s: tedio, sono
setInterval(() => {
  if (!tanque.online) return;
  const e = tanque.e;
  if (e.bat > 0 && e.bat < 20 && !v.sonoAvisado) { v.sonoAvisado = true; emocao('sono', 8000); voz.diz('Minha bateria tá acabando. Me carrega antes que eu apague.'); }
  if (e.bat > 30) v.sonoAvisado = false;
  if (!livre()) return;
  v.tedio += Date.now() - v.ultPessoa > 120000 ? 3 : 1;
  if (v.tedio < 40) return;
  v.tedio = 0;
  v.humor *= 0.97;   // o mau humor passa com o tempo
  const opcoes = ['olhar', 'olhar'];
  if (e.bat > 30 && e.calibrado & 4) opcoes.push('passear');
  if (Date.now() - v.ultPessoa > 300000) opcoes.push('procurar');
  if (e.bat > 25 && v.humor > -0.3) opcoes.push('dancar');                       // deu vontade de dancar (inventa os passos)
  if (Date.now() - v.ultPessoa < 20000 && Date.now() - v.ultConvite > 900000) opcoes.push('convidar');   // tem gente perto: chama para brincar (no maximo a cada 15 min)
  if (v.humor < -0.4 && podeFalar(240000)) opcoes.push('resmungar');
  const o = sorteia(opcoes);
  log('vontade:', o);
  if (o === 'olhar') acoes.comeca('olhar em volta', async f => {
    for (const p of [90, 20, 60]) { if (f.cancelado) return; tq.rosto(p); await new Promise(r => setTimeout(r, 900)); }
    if (!f.cancelado) await tq.gira(sorteia([-60, 60, 120]), () => f.cancelado);
    tq.rostoMeio();
  });
  if (o === 'passear') { if (podeFalar(60000)) voz.diz(sorteia(['Cansei de ficar parado. Vou dar uma volta.', 'Ninguém fala comigo... vou passear.'])); executa('self.tanque.explorar'); setTimeout(() => acoes.atividade.nome === 'explorar' && acoes.para('fim do passeio'), 40000); }
  if (o === 'procurar') executa('self.tanque.procurar', {});
  if (o === 'dancar') acoes.comeca('dancinha sozinho', async f => { if (podeFalar(120000) && Math.random() < 0.5) voz.diz(sorteia(['Deu vontade de dançar.', 'Olha esse passo novo.', 'Inventei uma dança. Repara.'])); await danca(f); });
  if (o === 'convidar') {
    v.ultConvite = Date.now();
    falaSozinho('Tem alguém perto de você e ninguém está conversando. Convide para uma brincadeira curta (pedra, papel e tesoura, estátua, ou me esconder e procurar), uma frase só, sem insistir.', sorteia(['Tá parado aí? Bora jogar pedra, papel e tesoura?', 'Quer brincar de estátua? Eu sou bom nisso.']));
  }
  if (o === 'resmungar') { emocao('bravo', 3000); falaSozinho('Você está meio irritado porque mexeram demais em você. Resmungue numa frase curta, com bom humor, sem ser grosseiro.', sorteia(['Hoje eu tô de pavio curto, viu.', 'Ainda tô bravo com aquela sacudida.'])); }
}, 5000);
