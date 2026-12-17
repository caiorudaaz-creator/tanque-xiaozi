// INICIO: liga tudo e cuida da tela principal (so os olhos, ponto do microfone, botao parar, ativacao).
import { cfg, ouve, avisa, log, VERSAO } from './nucleo.js';
import { aoEvento } from './ponte.js';
import { tanque, inicia as iniciaTanque } from './tanque.js';
import { voz } from './voz.js';
import { saida, bipe } from './audio.js';
import * as rosto from './rosto.js';
import { liga as ligaCamera, visao, injeta, fotoNova } from './visao.js';
import { mcp, executa } from './comandos.js';
import * as acoes from './acoes.js';
import { memoria } from './memoria.js';
import * as menu from './menu.js';
import './mapa.js';
import './vontades.js';
import { sentidos, inicia as iniciaSentidos } from './sentidos.js';
import { tique } from './tiques.js';
import './web.js';
import { musiquinhaTocando } from './musiquinhas.js';

const $ = id => document.getElementById(id);
log('Amiguinho', VERSAO);
voz.mcp = mcp;
memoria.recuperaSeVazia();
rosto.inicia($('olhos'));
rosto.rosto.nivel = () => voz.falando() ? Math.max(0.05, voz.nivel()) : 0;
menu.inicia();
iniciaTanque();
iniciaSentidos();

// tela principal: so os olhos (e o icone do microfone quando ouve); o resto fica no menu.
const PONTO = { ouvindo: 'ouvindo' };   // so o microfone aparece, e so quando esta ouvindo
let estadoAntes = '';
ouve('voz:estado', e => {
  if (e === 'ouvindo' && cfg.bipe && ['falando', 'pausa', 'pensando'].includes(estadoAntes)) bipe();
  estadoAntes = e;
  $('mic').className = PONTO[e] || '';
  $('ativacao').classList.toggle('oculto', e !== 'ativar');
  $('codigo').textContent = voz.codigo;
  if (e === 'pensando') rosto.emocao('pensando', 2500, { semLed: true });
});
// os olhos vao na frente: virando, olham para o lado da curva; de re, olham para baixo
ouve('tanque:curva', c => rosto.olha(c.x * 0.85, c.y, 1800));
ouve('atividade', nome => $('parar').classList.toggle('oculto', !nome));
$('parar').onclick = () => { acoes.para('botão'); };

// controle de PS3 (pela placa): botoes que precisam do app
const PS3 = {
  'ps3:parar': () => acoes.para('controle'), 'ps3:para': () => acoes.para('controle'),
  'ps3:ouvir': () => voz.toque(), 'ps3:fala': () => voz.toque(),
  'ps3:aprova': () => { rosto.emocao('feliz', 3000); avisa('nota', 1); }, 'ps3:reprova': () => { rosto.emocao('triste', 3000); avisa('nota', -1); },
  'ps3:careta': () => rosto.emocao(['bravo', 'surpresa', 'rindo', 'amor'][Math.floor(Math.random() * 4)], 2500),
  'ps3:tonto': () => { rosto.emocao('tonto', 3000); voz.diz('Ai, que tontura!'); },
  'ps3:conectou': () => { rosto.emocao('feliz', 2500); voz.diz('Controle conectado!', { forca: true }); },
  'ps3:saiu': () => voz.diz('O controle desconectou.', { forca: true }),
  'ps3:bravo': () => { rosto.emocao('bravo', 3000); voz.diz('Ei! Para de me sacudir!'); },
  'ps3:segue': () => executa('self.tanque.seguir', { alvo: 'eu' }),
  'ps3:jokenpo': () => voz.comenta('Vamos jogar pedra, papel e tesoura: conte "pedra, papel, tesoura!" e diga o que você escolheu.'),
};
ouve('tanque:evento', ev => PS3[ev.tipo] && PS3[ev.tipo]());
$('olhos').onclick = () => { saida.ctx && saida.ctx.resume(); voz.toque(); };
aoEvento('voltar', () => menu.volta());

// sempre ligado: camera e conversa
ligaCamera();
voz.liga();
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (voz.estado === 'desligado') voz.liga(); } });
window.amiguinho = { voz, tanque, sentidos, acoes, memoria, cfg, visao, injeta, fotoNova, tique, musiquinha: musiquinhaTocando };   // para testes e depuracao
