// TOQUE NA TELA: o rosto do amiguinho e a tela do celular. Tocar nele e como tocar num bichinho:
//  - toque rapido           = cutucao (ele reage; varios seguidos deixam nervoso)  -> aviso 'rosto:cutucao'
//  - arrastar o dedo        = carinho (olhos de amor, se acalma)                     -> aviso 'rosto:carinho' (a cada ~0,5 s)
//  - segurar o dedo ~0,7 s  = "me escuta" (ou interrompe a fala dele)                -> voz.toque()
//  - com a conversa desligada, o toque liga a conversa.
import { avisa } from './nucleo.js';
import { voz } from './voz.js';
import { saida } from './audio.js';

const SEGURAR = 700, ARRASTA_PX = 40;

export function ligaToques(el) {
  let ini = null, timer = 0, andou = 0, ultCarinho = 0, ultX = 0, ultY = 0;
  el.style.touchAction = 'none';
  el.addEventListener('pointerdown', ev => {
    saida.ctx && saida.ctx.resume();
    ini = { t: Date.now(), x: ev.clientX, y: ev.clientY, segurou: false };
    ultX = ev.clientX; ultY = ev.clientY; andou = 0;
    clearTimeout(timer);
    timer = setTimeout(() => { if (ini && andou < ARRASTA_PX) { ini.segurou = true; voz.toque(); } }, SEGURAR);
  });
  el.addEventListener('pointermove', ev => {
    if (!ini) return;
    andou += Math.hypot(ev.clientX - ultX, ev.clientY - ultY); ultX = ev.clientX; ultY = ev.clientY;
    if (andou >= ARRASTA_PX) {
      clearTimeout(timer);
      if (Date.now() - ultCarinho > 500) { ultCarinho = Date.now(); avisa('rosto:carinho', Date.now() - ini.t); }
    }
  });
  const fim = () => {
    clearTimeout(timer);
    if (!ini) return;
    const foi = ini; ini = null;
    if (foi.segurou || andou >= ARRASTA_PX) return;
    if (voz.estado === 'desligado') return voz.liga();
    avisa('rosto:cutucao');
  };
  el.addEventListener('pointerup', fim);
  el.addEventListener('pointercancel', () => { clearTimeout(timer); ini = null; });
}
