// ACOES: uma atividade de cada vez (seguir, explorar, ir ate, dancar...). Uma nova cancela a anterior.
// Faz primeiro, fala depois: quem fala o "pronto" e o comandos.js, quando a atividade termina.
import { log, avisa } from './nucleo.js';
import * as tq from './tanque.js';

export const atividade = { nome: '', desde: 0, parouEm: 0 };   // parouEm: quando mandaram parar (as vontades respeitam um tempo)
let ficha = null;   // {cancelado}

/** comeca uma atividade: fn(ficha) roda ate terminar ou ate ficha.cancelado */
export async function comeca(nome, fn) {
  para('nova atividade', { semParar: true });
  const f = ficha = { cancelado: false, nome };
  atividade.nome = nome; atividade.desde = Date.now();
  avisa('atividade', nome);
  log('atividade:', nome);
  try { return await fn(f); }
  catch (e) { log('atividade', nome, 'falhou:', e.message || e); return 'não deu: ' + (e.message || e); }
  finally {
    if (ficha === f) { ficha = null; atividade.nome = ''; avisa('atividade', ''); }
  }
}
/** para a atividade (e o tanque) */
export function para(motivo = 'parar', { semParar = false } = {}) {
  if (ficha) { ficha.cancelado = true; log('parou', ficha.nome, '(' + motivo + ')'); }
  ficha = null; atividade.nome = '';
  if (!semParar) { tq.para(); atividade.parouEm = Date.now(); avisa('atividade', ''); }
}
export const ocupado = () => !!ficha;
