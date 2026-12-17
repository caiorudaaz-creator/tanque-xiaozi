// JEITO: a personalidade dele, trocavel em Menu > Configurar > Jeito dele.
// 'temperamental' (padrao): marrento, competitivo, ironico, de pavio curto, mas no fundo gosta da turma.
// 'fofo': o jeito carinhoso e infantil de antes.
// As falas prontas das brincadeiras e da busca saem daqui; os comentarios que o app pede para a IA levam a dica do jeito.
import { cfg, sorteia } from './nucleo.js';

export const JEITOS = { temperamental: 'Temperamental', fofo: 'Fofinho' };
export const jeito = () => JEITOS[cfg.jeito] ? cfg.jeito : 'temperamental';

/** dica para a IA falar do jeito escolhido */
export const dicaJeito = () => jeito() === 'fofo'
  ? 'Fale de um jeito carinhoso e animado.'
  : 'Fale com personalidade forte: marrento, competitivo, irônico e meio impaciente, mas nunca maldoso; sem voz de bebê, sem diminutivos.';

const F = {
  achei: { temperamental: ['Achei você. Esconder de mim não dá.', 'Te achei. Fácil demais.', 'Ali está você. Achou que ia sumir?'],
    fofo: ['Achei você!', 'Oba, te achei!'] },
  acheiNome: { temperamental: ['Achei você, {n}. Nem adianta se esconder.', 'Te achei, {n}. Fácil.', '{n}, eu sempre acho.'],
    fofo: ['Achei você, {n}!', 'Oba, achei a {n}!'] },
  naoAchei: { temperamental: ['Olhei tudo em volta e nada. Sumiram todos?', 'Não tem ninguém aqui. Que abandono.'],
    fofo: ['Olhei em volta e não achei ninguém.'] },
  naoAcheiNome: { temperamental: ['Olhei em volta e nada de {n}. Fugiu de mim, é?', 'Nem sinal de {n}. Depois eu acho.'],
    fofo: ['Olhei em volta e não achei {n}.'] },
  voltou: { temperamental: ['Achei!', 'Ah, aí está.', 'Não escapa, não.'], fofo: ['Achei!'] },
};
/** uma fala pronta do jeito escolhido; {n} vira o nome */
export function frase(chave, n = '') {
  const g = F[chave]; if (!g) return '';
  return sorteia(g[jeito()] || g.temperamental).replace(/\{n\}/g, n);
}
/** escolhe entre duas listas de falas conforme o jeito */
export const doJeito = (temperamental, fofo) => sorteia(jeito() === 'fofo' ? fofo : temperamental);
