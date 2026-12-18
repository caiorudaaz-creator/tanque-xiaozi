// Diagnostico USB beta: somente metricas numericas, sem imagens, audio ou nomes.
import { ouve } from './nucleo.js';
import { visao, quadroIdade } from './visao.js';
let ultimo = 0, amostras = 0, pessoas = 0, rostos = 0, objetos = 0, pose = 0;
let estado = 'inativo', atividade = '';
const emite = dados => {
  try {
    const json = JSON.stringify(dados);
    if (window.AmiguinhoDiagUSB && typeof window.AmiguinhoDiagUSB.registrar === 'function') {
      window.AmiguinhoDiagUSB.registrar(json);
    } else {
      console.info('AMIGUINHO_DIAG ' + json);
    }
  } catch (e) { console.error('AMIGUINHO_DIAG falhou', e); }
};
ouve('visao:cena', cena => {
  amostras++;
  pessoas = (cena.objetos || []).filter(o => o.rotulo === 'person').length;
  rostos = (cena.rostos || []).length;
  objetos = (cena.objetos || []).length;
  pose = cena.pose ? 1 : 0;
  const agora = Date.now();
  if (agora - ultimo < 1000) return;
  emite({ t: agora, tipo: 'visao', camera: !!visao.ligada, idadeQuadroMs: quadroIdade(),
    fps: Math.round((visao.fps || 0)*10)/10, cenas: amostras,
    pessoas, rostos, objetos, pose, alvo: !!cena.alvo, estado, atividade });
  ultimo = agora; amostras = 0;
});
ouve('atividade', a => { atividade = String(a || '').slice(0,40); emite({t:Date.now(),tipo:'atividade',atividade}); });
ouve('voz:estado', e => { estado = String(e || '').slice(0,24); });
window.addEventListener('error', e => emite({t:Date.now(),tipo:'erro',arquivo:String(e.filename||'').split('/').pop(),linha:e.lineno||0,mensagem:String(e.message||'').slice(0,150)}));
window.addEventListener('unhandledrejection', e => emite({t:Date.now(),tipo:'promessa',mensagem:String(e.reason && e.reason.message || e.reason).slice(0,150)}));
emite({t:Date.now(),tipo:'inicio',versao:'3.0-beta-diagnostico'});
