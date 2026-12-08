// MUSICA: Spotify no celular (sem login no app: abre a busca e toca). Com musica tocando, o tanque danca na batida.
import { agora, aoEvento } from './ponte.js';
import { log, avisa } from './nucleo.js';
import * as tq from './tanque.js';
import { emocao } from './rosto.js';

let dancando = false, ultPasso = 0, lado = 1;
export const musica = {
  temSpotify: () => agora('spotify', { acao: 'tem' }) === 'sim',
  tocando: () => agora('spotify', { acao: 'tocando' }) === 'sim',
  toca(busca) {
    if (!this.temSpotify()) return 'o Spotify não está instalado neste celular';
    agora('spotify', { acao: 'toca', busca: busca || 'músicas infantis' });
    log('spotify: tocar', busca);
    return 'ok';
  },
  controla(acao) { agora('spotify', { acao }); return 'ok'; },
  volume(pct) { return +agora('volume', pct === undefined ? {} : { pct }) || 0; },
  danca(liga) {
    dancando = liga;
    if (liga) { if (agora('spotify', { acao: 'ritmo' }) !== 'ok') { dancando = false; return 'não consigo ouvir o ritmo neste celular'; } }
    else { agora('spotify', { acao: 'semRitmo' }); tq.para(); }
    avisa('musica:danca', liga);
    return 'ok';
  },
  get dancando() { return dancando; },
};
// cada batida forte: um passinho para um lado (alternando), os olhos acompanham
aoEvento('batida', f => {
  if (!dancando || Date.now() - ultPasso < 350) return;
  ultPasso = Date.now(); lado = -lado;
  tq.dirige(0, lado * (35 + 40 * (+f || 0.5)));
  if (Math.random() < 0.2) emocao('feliz', 1500);
});
