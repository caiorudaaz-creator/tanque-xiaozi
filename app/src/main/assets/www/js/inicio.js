// INICIO: liga tudo e cuida da tela principal (olhos, legenda, avisos, botao parar).
import { cfg, ouve, log, VERSAO } from './nucleo.js';
import { aoEvento } from './ponte.js';
import { tanque, inicia as iniciaTanque } from './tanque.js';
import { voz } from './voz.js';
import { saida } from './audio.js';
import * as rosto from './rosto.js';
import { liga as ligaCamera, visao, injeta } from './visao.js';
import { mcp, executa } from './comandos.js';
import * as acoes from './acoes.js';
import { memoria } from './memoria.js';
import * as menu from './menu.js';
import './mapa.js';
import './vontades.js';

const $ = id => document.getElementById(id);
log('Amiguinho', VERSAO);
voz.mcp = mcp;
memoria.recuperaSeVazia();
rosto.inicia($('olhos'));
rosto.rosto.falando = () => voz.falando() ? Math.max(0.05, voz.nivel()) : 0;
menu.inicia();
iniciaTanque();

// tela principal
const chip = (id, texto, tipo) => { const c = $(id); c.textContent = texto; c.className = 'chip ' + (tipo || ''); };
ouve('tanque:online', on => chip('chipTanque', on ? 'tanque ✓' : 'tanque desconectado', on ? 'ok' : 'erro'));
ouve('tanque:estado', e => { if (e.bat > 0) chip('chipTanque', 'tanque · ' + e.bat + '%', e.bat < 20 ? 'atencao' : 'ok'); });
const NOMES_VOZ = { desligado: 'amiguinho desconectado', conectando: 'conectando…', ativar: 'ativar amiguinho', ouvindo: 'ouvindo', pensando: 'pensando…', falando: 'falando', pausa: 'toque para falar' };
ouve('voz:estado', e => {
  chip('chipVoz', NOMES_VOZ[e] || e, e === 'desligado' ? 'erro' : e === 'ativar' || e === 'conectando' ? 'atencao' : 'ok');
  $('ativacao').classList.toggle('oculto', e !== 'ativar');
  $('codigo').textContent = voz.codigo;
  if (e === 'pensando') rosto.emocao('pensando', 2500, { semLed: true });
});
ouve('atividade', nome => { $('parar').classList.toggle('oculto', !nome); chip('chipAtividade', nome, ''); $('chipAtividade').classList.toggle('oculto', !nome); });
let tLegenda = 0;
const legenda = (ouvi, disse) => { if (ouvi !== null) $('ouvi').textContent = ouvi; if (disse !== null) $('disse').textContent = disse; clearTimeout(tLegenda); tLegenda = setTimeout(() => { $('ouvi').textContent = $('disse').textContent = ''; }, 8000); };
ouve('voz:ouviu', t => legenda(t, ''));
ouve('voz:frase', t => legenda(null, t));
$('parar').onclick = () => { acoes.para('botão'); };

// controle de PS3 (pela placa): botoes que precisam do app
const PS3 = {
  'ps3:parar': () => acoes.para('controle'), 'ps3:para': () => acoes.para('controle'),
  'ps3:ouvir': () => voz.toque(), 'ps3:fala': () => voz.toque(),
  'ps3:aprova': () => rosto.emocao('feliz', 3000), 'ps3:reprova': () => rosto.emocao('triste', 3000),
  'ps3:careta': () => rosto.emocao(['bravo', 'surpresa', 'rindo', 'amor'][Math.floor(Math.random() * 4)], 2500),
  'ps3:tonto': () => { rosto.emocao('assustado', 3000); voz.diz('Ai, que tontura!'); },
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
window.amiguinho = { voz, tanque, acoes, memoria, cfg, visao, injeta };   // para testes e depuracao
