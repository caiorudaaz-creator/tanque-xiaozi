// BABA ELETRONICA: fica de olho no bebe de longe. Mantem uma distancia minima configuravel, gira devagar
// para manter o bebe no meio da camera, conversa com ela de vez em quando, faz mexidinhas e toca musiquinhas.
// Pode ensinar palavras ("papai", "mamae", "vovo"...). Avisa a pagina do outro celular quando perde o bebe de vista
// ou quando ela se mexe muito. O alvo: o que tocaram na imagem da pagina, o rosto com o nome dela, ou quem estiver ali.
import { cfg, salvaCfg, espera, limita, simples, sorteia, log, avisa } from './nucleo.js';
import { agora } from './ponte.js';
import { tanque } from './tanque.js';
import * as tq from './tanque.js';
import { voz } from './voz.js';
import { visao, foto, travaPonto, soltaAlvo } from './visao.js';
import { olha, emocao } from './rosto.js';
import { tique } from './tiques.js';
import { tocaMusiquinha, paraMusiquinha } from './musiquinhas.js';

export const baba = { ativa: false, vendo: false, ensinando: '', marcado: false, ultimaVez: 0 };

/** aviso para a pagina do outro celular (com foto) */
export function avisaPais(texto) {
  const jpeg = foto(480, 0.7);
  agora('webAviso', jpeg ? { texto, jpeg } : { texto });
  avisa('baba:aviso', texto);
  log('babá avisa:', texto);
}

// jeitos de ensinar cada palavra (bem devagar, repetindo, como se fala com bebe)
function ensino(palavra, nome) {
  const p = palavra.toLowerCase(), s = p.normalize('NFD').replace(/[̀-ͯ]/g, '');
  const silaba = s.slice(0, 2), dupla = silaba + silaba;
  return sorteia([
    `${cap(silaba)}... ${silaba}... ${p}! ${nome}, fala ${p}!`,
    `${cap(dupla)}! ${cap(p)}! Fala ${p}, ${nome}!`,
    `Vamos, ${nome}, fala ${p}! ${cap(p)}!`,
    `${cap(silaba)}-${silaba}-${silaba}... ${p}! Isso, ${nome}!`,
    `${nome}, quem é ${p == 'papai' || p == 'vovô' ? 'o' : 'a'} ${p}? ${cap(p)}! ${cap(p)}!`,
    `${cap(p)}, ${p}, ${p}! ${nome}, fala ${p}!`,
  ]);
}
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);

/** acha o bebe na cena: marcado na pagina > rosto com o nome dela > o rosto/pessoa mais perto */
function acha(cena) {
  if (baba.marcado) return cena.alvo ? { x: cena.alvo.x, y: cena.alvo.y, larg: cena.alvo.w } : null;
  const nome = simples(cfg.babaNome);
  const r = cena.rostos.find(f => nome && simples(f.nome) === nome) || cena.rostos[0];
  if (r) return { x: r.x, y: r.y, larg: r.w };
  const p = cena.objetos.filter(o => o.rotulo === 'person').sort((a, b) => b.w - a.w)[0];
  return p ? { x: p.x, y: p.y, larg: p.w } : null;
}

export function marcaAlvo(x, y) {
  if (!travaPonto(x, y)) return 'a câmera não está pronta';
  baba.marcado = true;
  return 'marquei: vou cuidar de quem você tocou';
}
export function desmarca() { baba.marcado = false; soltaAlvo(); }
export function ensina(palavra) {
  baba.ensinando = (palavra || '').trim();
  return baba.ensinando ? 'vou ensinar a falar ' + baba.ensinando : 'parei de ensinar';
}
export function distancia(cm) { cfg.babaDist = limita(Math.round(+cm || 120), 50, 300); salvaCfg(); return 'distância mínima ' + cfg.babaDist + ' cm'; }

/** a atividade (roda dentro de acoes.comeca ate cancelar) */
export async function cuida(ficha) {
  Object.assign(baba, { ativa: true, vendo: false, ultimaVez: Date.now() });
  avisa('baba', true);
  tq.rostoMeio();
  let proxConversa = Date.now() + 20000, proxEnsino = Date.now() + 4000, proxMexida = Date.now() + 60000, rostoPos = tanque.e.rosto ?? 50;
  let avisouSumiu = false, ultX = null, ultAvisoMov = 0, procura = 0;
  try {
    while (!ficha.cancelado) {
      await espera(200);
      const cena = visao.cena;
      if (Date.now() - cena.t > 2000) continue;
      const a = acha(cena), nome = cfg.babaNome || 'neném';
      baba.vendo = !!a;
      if (!a) {
        tq.dirige(0, 0);
        const sumido = Date.now() - baba.ultimaVez;
        if (sumido > 30000 && !avisouSumiu) { avisouSumiu = true; avisaPais('Não estou vendo ' + nome + ' há 30 segundos.'); }
        // procura com calma: gira 30 graus para o lado em que ela estava, de vez em quando
        if (sumido > 4000 && ++procura % 25 === 0 && tanque.e.mov === 'parado') await tq.gira((ultX ?? 0.5) >= 0.5 ? 30 : -30, () => ficha.cancelado);
        continue;
      }
      if (avisouSumiu) avisaPais('Achei ' + nome + ' de novo.');
      avisouSumiu = false; procura = 0; baba.ultimaVez = Date.now();
      // mexeu muito de repente (rolou, levantou, engatinhou rapido)
      if (ultX !== null && Math.abs(a.x - ultX) > 0.25 && Date.now() - ultAvisoMov > 60000) { ultAvisoMov = Date.now(); avisaPais(nome + ' se mexeu bastante.'); }
      ultX = a.x;
      const ex = a.x - 0.5, ey = a.y - 0.5;
      olha(ex * 2, ey * 2, 600);
      if (Math.abs(ey) > 0.12) { rostoPos = limita(rostoPos - ey * 15, 0, 100); tq.rosto(rostoPos); }
      // gira devagar para manter no meio; anda so para guardar a distancia (nunca mais perto que babaDist)
      const giro = Math.abs(ex) < 0.12 ? 0 : limita(ex * 70, -35, 35);
      let frente = 0;
      if (Math.abs(ex) < 0.15 && tanque.e.dok) {
        const d = tanque.e.d;
        if (d < cfg.babaDist - 10) frente = -30;                                   // perto demais: recua
        else if (cfg.babaAproxima && d > cfg.babaDist + 60) frente = 25;          // longe demais: chega um pouco
      }
      tq.dirige(frente, giro);
      // ensinar palavra, conversar, mexidinhas
      if (baba.ensinando && Date.now() > proxEnsino && voz.estado !== 'falando') {
        proxEnsino = Date.now() + 11000 + Math.random() * 6000;
        emocao(sorteia(['feliz', 'amor', 'rindo']), 3000, { semLed: true });
        voz.diz(ensino(baba.ensinando, nome), { forca: true });
        continue;
      }
      if (!baba.ensinando && cfg.babaConversa && Date.now() > proxConversa && voz.estado === 'ouvindo') {
        proxConversa = Date.now() + 60000 + Math.random() * 90000;
        emocao('feliz', 3000, { semLed: true });
        if (!voz.comenta(`Você está cuidando de ${nome}, um bebê, de longe. Diga uma frase bem curtinha e carinhosa para ela, do jeito que se fala com bebê.`))
          voz.diz(sorteia([`Oi, ${nome}! Cadê a ${nome}? Achou!`, `Que lindinha, ${nome}!`, `${nome}, olha eu aqui!`]), { forca: true });
        continue;
      }
      if (Date.now() > proxMexida && tanque.e.mov === 'parado') {
        proxMexida = Date.now() + 70000 + Math.random() * 80000;
        tq.dirige(0, 0);
        await tique(sorteia(['simSim', 'cabecaSobe', 'tremidinha', 'espiaDeLado']));
      }
    }
    return 'cancelado';
  } finally {
    Object.assign(baba, { ativa: false, vendo: false });
    avisa('baba', false);
    paraMusiquinha();
    if (!ficha.cancelado) tq.para();
  }
}

export { tocaMusiquinha, paraMusiquinha };
