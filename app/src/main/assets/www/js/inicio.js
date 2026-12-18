// INICIO: liga tudo e cuida da tela principal (so os olhos, ponto do microfone, botao parar, ativacao).
import { ligaToques } from './toque.js';
import { cfg, ouve, avisa, log, VERSAO } from './nucleo.js';
import { aoEvento } from './ponte.js';
import { tanque, inicia as iniciaTanque } from './tanque.js';
import { voz } from './voz.js';
import { saida, bipe } from './audio.js';
import * as rosto from './rosto.js';
import { liga as ligaCamera, visao, injeta, fotoNova, travaCentro } from './visao.js';
import { mcp, executa, marcaAlvo } from './comandos.js';
import * as acoes from './acoes.js';
import { memoria } from './memoria.js';
import * as menu from './menu.js';
import './mapa.js';
import './vontades.js';
import './coordena.js';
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

// controle de PS3 (pela placa): cada botao chega como "ps3:<acao>" (o mapa dos botoes e trocado em Configurar > Controle de PS3).
// O que a placa faz sozinha (parar, dancar, distancia, turbo...) ela ja fez; aqui vem a voz, os olhos e o que so o app sabe.
const numero = t => +((String(t || '').match(/\d+/) || [0])[0]);
let jogoVez = 0;
const BUZINA = ['Bi bi! Sai da frente!', 'Licença, licença!', 'Fom fom! Passando!', 'Abre caminho aí!'];
const PS3 = {
  'ps3:parar': () => acoes.para('controle'),
  'ps3:ouvir': () => voz.toque(), 'ps3:fala': () => voz.toque(),
  'ps3:aprova': () => { rosto.emocao('feliz', 3000); avisa('nota', 1); }, 'ps3:reprova': () => { rosto.emocao('triste', 3000); avisa('nota', -1); },
  'ps3:careta': () => rosto.emocao(['bravo', 'surpresa', 'rindo', 'amor'][Math.floor(Math.random() * 4)], 2500),
  'ps3:tonto': () => { rosto.emocao('tonto', 3000); voz.diz('Ai, que tontura. Para com isso.'); },
  'ps3:conectou': () => { rosto.emocao('feliz', 2500); voz.diz('Controle conectado. Bora!', { forca: true }); },
  'ps3:saiu': () => voz.diz('O controle desconectou.', { forca: true }),
  'ps3:bravo': () => { rosto.emocao('bravo', 3000); voz.diz('Ei! Decide: vai ou volta?'); },
  'ps3:segue': () => executa('self.tanque.seguir', { alvo: 'eu' }, null, { fala: 'eu' }),
  // marca o alvo: o que esta no meio da camera; segue mantendo ele centralizado (esteiras no lado, cabeca em cima/baixo)
  'ps3:guardaAlvo': () => { rosto.emocao('curioso', 1500); marcaAlvo(); },   // SELECT: segue a pessoa ou a coisa do meio da camera
  'ps3:busca': () => executa('self.tanque.procurar', {}, null, { fala: 'eu' }),
  'ps3:baba': () => executa('self.baba.ligar', {}, null, { fala: 'eu' }),
  'ps3:jogos': () => { jogoVez = (jogoVez + 1) % 2; executa('self.brincar', { jogo: jogoVez ? 'estatua' : 'jokenpo' }, null, { fala: 'eu' }); },   // alterna estatua e jokenpo
  'ps3:base': () => memoria.lugar('base') ? executa('self.mapa.ir_ate', { nome: 'base' }, null, { fala: 'eu' }) : voz.diz('Não tenho base marcada. Me leva até lá e diga: aqui é a base.'),
  'ps3:distMais': ev => voz.diz('Distância mínima: ' + numero(ev.txt) + ' centímetros.', { forca: true }),
  'ps3:distMenos': ev => voz.diz('Distância mínima: ' + numero(ev.txt) + ' centímetros.', { forca: true }),
  'ps3:exprProx': ev => rosto.emocao(String(ev.txt || '').trim(), 4000), 'ps3:exprAnt': ev => rosto.emocao(String(ev.txt || '').trim(), 4000),
  'ps3:autonomo': ev => voz.diz(/ligado/.test(ev.txt) && !/desligado/.test(ev.txt) ? 'Modo sozinho. Vou dar uma volta.' : 'Tá, parei de passear.', { forca: true }),
  'ps3:buzina': () => voz.diz(BUZINA[Math.floor(Math.random() * BUZINA.length)], { forca: true }),
};
ouve('tanque:evento', ev => PS3[ev.tipo] && PS3[ev.tipo](ev));
// analogico direito do controle: os olhos olham para o lado
ouve('tanque:estado', e => { if (Math.abs(e.olhar || 0) > 0.25) rosto.olha(e.olhar, 0, 400); });
ligaToques($('olhos'));   // toque = cutucao, arrastar = carinho, segurar = me escuta (toque.js)
aoEvento('voltar', () => menu.volta());

// sempre ligado: camera e conversa
ligaCamera();
voz.liga();
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (voz.estado === 'desligado') voz.liga(); } });
window.amiguinho = { voz, tanque, sentidos, acoes, memoria, cfg, visao, rosto: rosto.rosto || rosto, injeta, fotoNova, tique, musiquinha: musiquinhaTocando };   // para testes e depuracao
