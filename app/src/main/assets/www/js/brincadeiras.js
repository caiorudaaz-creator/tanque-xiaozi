// BRINCADEIRAS com a camera: estatua (ve quem mexeu) e pedra, papel e tesoura (ve o gesto da mao).
// Tudo com a voz do XiaoZhi (voz.diz) e falas do jeito escolhido (jeito.js).
import { espera, sorteia, simples, log } from './nucleo.js';
import { visao, mexeu, esqueceMovimento, gestos, carregaGestos, garanteLigada } from './visao.js';
import { tanque } from './tanque.js';
import * as tq from './tanque.js';
import { voz } from './voz.js';
import { emocao, olha } from './rosto.js';
import { doJeito } from './jeito.js';
import { tocaMusiquinha, paraMusiquinha } from './musiquinhas.js';
import { procuraPessoa } from './onde.js';

const norm = g => ((g % 360) + 540) % 360 - 180;
const fala = async (t, ms = 8000) => { voz.diz(t, { forca: true }); await voz.calada(ms); };

// ------------------------------------------------------------------ ESTATUA
/** as pessoas que estou vendo: caixas do corpo (com o nome do rosto que estiver dentro) */
function pessoasNaCena() {
  const c = visao.cena;
  let ps = c.objetos.filter(o => o.rotulo === 'person' && o.score >= 0.5).map(o => ({ x: o.x, y: o.y, w: o.w, h: o.h, nome: '' }));
  if (!ps.length) ps = c.rostos.map(f => ({ x: f.x, y: Math.min(0.75, f.y + f.h * 2), w: Math.min(1, f.w * 3.5), h: Math.min(1, f.h * 6), nome: '' }));
  for (const p of ps) { const f = c.rostos.find(r => r.nome && Math.abs(r.x - p.x) < p.w / 2); if (f) p.nome = f.nome; }
  return ps.sort((a, b) => a.x - b.x);
}
const rotulo = (p, ps) => p.nome || (ps.length === 1 ? 'você' : p.x < 0.4 ? 'você aí da minha esquerda' : p.x > 0.6 ? 'você aí da minha direita' : 'você do meio');

/** qual parte mexeu (so com uma pessoa e o corpo visivel): compara a pose do inicio com a de agora */
function parteQueMexeu(p0, p1) {
  if (!p0 || !p1) return '';
  const d = k => p0[k] && p1[k] ? Math.hypot(p0[k].x - p1[k].x, p0[k].y - p1[k].y) : 0;
  const partes = [['o braço', Math.max(d('maoDireita'), d('maoEsquerda'))], ['a perna', d('pes')], ['a cabeça', d('rosto')]].sort((a, b) => b[1] - a[1]);
  return partes[0][1] > 0.06 ? partes[0][0] : '';
}

/** olha por ms com o tanque parado: quem mexeu (fracao de pixels mudando por mais de 2 quadros seguidos) */
async function quemMexeu(ps, ms) {
  esqueceMovimento();
  const forte = ps.map(() => 0), max = ps.map(() => 0), pose0 = visao.cena.pose;
  const ate = Date.now() + ms;
  while (Date.now() < ate) {
    await espera(140);
    const m = mexeu(ps);
    m.forEach((v, i) => { forte[i] = v > 0.05 ? forte[i] + 1 : 0; max[i] = Math.max(max[i], forte[i] >= 2 ? v : 0); });
  }
  const parte = ps.length === 1 ? parteQueMexeu(pose0, visao.cena.pose) : '';
  return ps.map((p, i) => ({ p, mexeu: max[i] > 0, quanto: max[i], parte }));
}

export async function estatua(ficha, rodadas = 5) {
  visao.querCoisa++; visao.querPose++;
  if (!visao.ligada) await garanteLigada();
  const pontos = new Map(), soma = n => pontos.set(n, (pontos.get(n) || 0) + 1);
  try {
    tq.rosto(65);
    await fala(doJeito(
      ['Estátua. Quando a música parar, congela. Eu vejo tudo, então nem tenta me enganar.', 'Vamos ver quem aguenta. Música parou, ninguém se mexe. Eu vou estar olhando.'],
      ['Oba, estátua! Quando a música parar, todo mundo congela!', 'Vamos brincar de estátua! Música parou, virou estátua!']));
    for (let r = 1; r <= rodadas && !ficha.cancelado; r++) {
      if (!pessoasNaCena().length) {   // ninguem na frente: procura rapido antes de comecar a rodada
        await fala(doJeito(['Cadê vocês? Fiquem na frente da câmera.', 'Ei, saíram do meu campo de visão.'], ['Cadê vocês? Fiquem na minha frente!']), 5000);
        if ((await procuraPessoa('', ficha)) !== 'achei') { await fala(doJeito(['Sem ninguém não tem graça. Acabou.'], ['Não achei ninguém. Depois a gente brinca!'])); return 'sem gente'; }
      }
      // dança: musiquinha e o tanque se sacode no lugar (volta para o mesmo rumo)
      tocaMusiquinha('', { vezes: 3 });
      emocao('feliz', 9000);
      const rumo0 = tanque.e.rumo || 0, fim = Date.now() + 4000 + Math.random() * 5000;
      let lado = 1;
      while (Date.now() < fim && !ficha.cancelado) { olha(lado * 0.7, 0, 600); await tq.gira(18 * lado, () => ficha.cancelado || Date.now() > fim + 400); lado = -lado; }
      tq.para(); paraMusiquinha();
      if (ficha.cancelado) break;
      const parou = Date.now();
      voz.diz(sorteia(['Estátua!', 'Estátua! Congela!', 'Estátua!!']), { forca: true });
      const volta = norm((tanque.e.rumo || 0) - rumo0);
      if (Math.abs(volta) > 8) await tq.gira(-volta, () => ficha.cancelado);   // volta a olhar para a turma
      // a crianca congela quando a musica para; damos ~1,5 s para firmar e entao olhamos por 3 s
      await espera(Math.max(0, 1500 - (Date.now() - parou)));
      let ps = pessoasNaCena();
      if (!ps.length) {   // saiu do quadro: vira rapido para onde viu por ultimo (o "congela" ja valeu)
        if ((await procuraPessoa('', ficha)) !== 'achei') { await fala(doJeito(['Fugiram da câmera? Assim não vale.'], ['Ué, sumiram? Voltem para a frente da câmera!']), 5000); continue; }
        ps = pessoasNaCena();
      }
      const res = await quemMexeu(ps, 3000);
      if (ficha.cancelado) break;
      const pegos = res.filter(x => x.mexeu), firmes = res.filter(x => !x.mexeu);
      for (const x of firmes) if (x.p.nome || ps.length === 1) soma(rotulo(x.p, ps));
      log('estátua: rodada', r, res.map(x => rotulo(x.p, ps) + (x.mexeu ? ' mexeu ' + x.quanto.toFixed(2) : ' firme')).join(', '));
      if (pegos.length) {
        emocao('rindo', 3000);
        const nomes = pegos.map(x => rotulo(x.p, ps)), parte = pegos.length === 1 && pegos[0].parte ? ', mexeu ' + pegos[0].parte : '';
        const quem = nomes.length === 1 ? nomes[0] : nomes.slice(0, -1).join(', ') + ' e ' + nomes[nomes.length - 1];
        await fala(doJeito(
          ['Te peguei, ' + quem + parte + '! Achou que eu não ia ver?', (quem === 'você' ? 'Você mexeu' + (parte ? ' ' + parte.slice(8) : '') : 'Mexeu! ' + quem + parte) + '. Nada passa por mim.', quem + parte + '. Peguei. Fácil demais.'],
          ['Te peguei, ' + quem + parte + '!', 'Ih, ' + quem + ' mexeu' + parte.replace(', mexeu', '') + '!']));
      } else {
        emocao('bravo', 2500);
        await fala(doJeito(['Hum. Ninguém mexeu. Por enquanto.', 'Tá, foram bem. Dessa vez.', 'Ninguém? Tô de olho, hein.'], ['Uau, ninguém se mexeu! Que estátuas lindas!']));
      }
    }
    if (pontos.size) {
      const lista = [...pontos].sort((a, b) => b[1] - a[1]), top = lista[0];
      const placar = lista.map(([n, p]) => n + ' ' + p + (p === 1 ? ' ponto' : ' pontos')).join(', ');
      await fala(doJeito(['Placar: ' + placar + '. ' + (lista.length > 1 ? top[0] + ' ganhou. Não se acostuma.' : 'Nada mal.'), 'Acabou. ' + placar + '. Quero revanche.'],
        ['Acabou! ' + placar + '. ' + (lista.length > 1 ? 'Parabéns, ' + top[0] + '!' : 'Muito bem!')]));
    }
    return 'acabou';
  } finally { paraMusiquinha(); visao.querCoisa--; visao.querPose--; }
}

// ------------------------------------------------------------------ PEDRA, PAPEL E TESOURA
const GANHA = { pedra: 'tesoura', tesoura: 'papel', papel: 'pedra' };
/** o gesto mais visto em ms (precisa aparecer em 2 quadros) */
async function leGesto(ms) {
  const votos = {}, ate = Date.now() + ms;
  while (Date.now() < ate) {
    const g = (await gestos()).filter(x => x.gesto && x.score > 0.55).sort((a, b) => b.score - a.score)[0];
    if (g) { votos[g.gesto] = (votos[g.gesto] || 0) + 1; if (votos[g.gesto] >= 4) break; }
    await espera(90);
  }
  const m = Object.entries(votos).sort((a, b) => b[1] - a[1])[0];
  return m && m[1] >= 2 ? m[0] : '';
}

export async function jokenpo(ficha, melhorDe = 3) {
  const precisa = Math.ceil(melhorDe / 2);
  let eu = 0, voce = 0, semMao = 0;
  carregaGestos();
  if (!visao.ligada) await garanteLigada();
  tq.rosto(70);
  await fala(doJeito(
    ['Pedra, papel e tesoura. Mostra a mão bem na frente da câmera quando eu disser já. E não roube.', 'Jokenpô, melhor de ' + melhorDe + '. Mão na frente da câmera no já. Vou ganhar.'],
    ['Oba, pedra, papel e tesoura! Mostra a mão para a câmera quando eu falar já!']));
  if (!await carregaGestos()) { await fala('Não consegui ligar meus olhos de mão agora. Fica para depois.'); return 'sem modelo'; }
  while (!ficha.cancelado && eu < precisa && voce < precisa) {
    const minha = sorteia(['pedra', 'papel', 'tesoura']);   // escolho antes de ver: sem trapaça
    voz.diz(sorteia(['Pedra, papel, tesoura... já!', 'Jo, ken, pô!']), { forca: true });
    await voz.calada(6000);
    if (ficha.cancelado) break;
    const sua = await leGesto(2500);
    if (!sua) {
      if (++semMao >= 3) { await fala(doJeito(['Três vezes sem mão. Desisto.'], ['Não estou vendo sua mão. Brincamos depois!'])); return 'sem mão'; }
      await fala(doJeito(['Não vi sua mão. Mostra direito, bem na frente da câmera.', 'Cadê a mão? Assim não dá.'], ['Não vi sua mão! Mostra bem pertinho da câmera.']), 6000);
      continue;
    }
    semMao = 0;
    let frase;
    if (sua === minha) frase = doJeito(['Eu também tirei ' + minha + '. Empate. De novo.', minha + ' com ' + minha + '. Empatou.'], ['Os dois tiraram ' + minha + '! Empate!']);
    else if (GANHA[minha] === sua) { eu++; emocao('rindo', 3000); frase = doJeito(['Eu tirei ' + minha + '. Ganhei. Óbvio.', minha + ' ganha de ' + sua + '. Ponto meu.'], ['Eu tirei ' + minha + '! Ganhei essa!']); }
    else { voce++; emocao('bravo', 3000); frase = doJeito(['Eu tirei ' + minha + '. Hmpf. Sorte sua.', sua + ' ganha de ' + minha + '. Não vai se repetir.'], ['Eu tirei ' + minha + '. Você ganhou!']); }
    await fala(frase + ' ' + (eu || voce ? 'Eu ' + eu + ', você ' + voce + '.' : ''), 8000);
  }
  if (ficha.cancelado) return 'cancelado';
  await fala(eu > voce ? doJeito(['Ganhei de ' + eu + ' a ' + voce + '. Treina mais.', 'Vitória minha. Como sempre.'], ['Eu ganhei! Foi divertido!'])
    : doJeito(['Você ganhou de ' + voce + ' a ' + eu + '. Quero revanche.', 'Tá bom, você ganhou. Dessa vez.'], ['Você ganhou! Parabéns!']));
  return 'acabou';
}
