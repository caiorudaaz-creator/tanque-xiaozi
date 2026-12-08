// ACOES: uma atividade de cada vez (seguir, explorar, ir ate, dancar...). Uma nova cancela a anterior.
// "Fala antes de agir": o que a IA pede espera a fala dela terminar e so entao acontece.
import { log, avisa, ouve } from './nucleo.js';
import { voz } from './voz.js';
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
  fila.length = 0;
  if (!semParar) { tq.para(); atividade.parouEm = Date.now(); avisa('atividade', ''); }
}
export const ocupado = () => !!ficha;

// ------------------------------------------------------------------ depois da fala
// Pedidos da mesma fala rodam em sequencia ("gira e depois anda"); um pedido de uma fala nova
// cancela o que estava rodando de antes (nao fica esperando na fila).
const fila = [];
let rodando = false, turno = 0, turnoAtual = -1;
ouve('voz:ouviu', () => turno++);
/** guarda fn para rodar quando a IA terminar de falar (no maximo 12 s de espera) */
export function depoisDaFala(fn) {
  for (let i = fila.length - 1; i >= 0; i--) if (fila[i].turno !== turno) fila.splice(i, 1);
  fila.push({ fn, turno });
  if (rodando && turnoAtual !== turno && ficha) { ficha.cancelado = true; log('pedido novo: parou', ficha.nome); }
  if (!rodando) roda();
}
async function roda() {
  rodando = true;
  while (fila.length) {
    await voz.calada(12000);
    const item = fila.shift();
    if (!item) break;
    turnoAtual = item.turno;
    try { await item.fn(); } catch (e) { log('ação falhou:', e.message || e); }
  }
  rodando = false; turnoAtual = -1;
}
