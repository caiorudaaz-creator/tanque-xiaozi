// Visao do bichinho: acha rostos com a camera da frente (MediaPipe, roda no proprio celular,
// sem internet), marca o alvo, faz os olhos seguirem a pessoa e, se pedirem, segue com o tanque.
import { FaceDetector, FilesetResolver } from './mp/vision_bundle.mjs';

const V = window.visao = {
  ligada: false, ligando: null, seguindo: false,
  rostos: [],          // [{x, y, w, h}] normalizados 0..1, x = direita do ROBO
  alvo: null,          // rosto escolhido
  ultVisto: 0, semNinguemDesde: Date.now(), dist: -1, sensorOk: false,
};
let video, det, rodando = false, ultFrame = -1, travado = null;
const pv = document.getElementById('cam'), pg = pv.getContext('2d');

V.liga = function () {
  if (V.ligada) return Promise.resolve(true);
  if (V.ligando) return V.ligando;
  V.ligando = (async () => {
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      video = document.createElement('video');
      video.muted = true; video.playsInline = true; video.srcObject = st;
      await video.play();
      const base = new URL('mp/wasm', location.href).href;
      const fs = await FilesetResolver.forVisionTasks(base);
      const opc = d => ({ baseOptions: { modelAssetPath: new URL('mp/face.tflite', location.href).href, delegate: d }, runningMode: 'VIDEO', minDetectionConfidence: 0.6 });
      try { det = await FaceDetector.createFromOptions(fs, opc('GPU')); }
      catch (e) { det = await FaceDetector.createFromOptions(fs, opc('CPU')); }
      V.ligada = true; pv.classList.add('vis');
      window.appLog && appLog('câmera ligada ' + video.videoWidth + 'x' + video.videoHeight);
      if (!rodando) { rodando = true; laco(); }
      return true;
    } catch (e) {
      window.appLog && appLog('câmera falhou: ' + (e.message || e));
      return false;
    } finally { V.ligando = null; }
  })();
  return V.ligando;
};

V.desliga = function () {
  V.para();
  V.ligada = false; rodando = false; pv.classList.remove('vis');
  if (video && video.srcObject) video.srcObject.getTracks().forEach(t => t.stop());
  V.rostos = []; V.alvo = null;
};

// ------------------------------------------------------------ deteccao (uns 12 por segundo)
function laco() {
  if (!rodando) return;
  setTimeout(laco, 80);
  if (!det || video.readyState < 2 || video.currentTime === ultFrame) return;
  ultFrame = video.currentTime;
  let r;
  try { r = det.detectForVideo(video, performance.now()); } catch (e) { return; }
  const vw = video.videoWidth, vh = video.videoHeight, inv = window.cfg && cfg.camInv;
  V.rostos = (r.detections || []).map(d => {
    const b = d.boundingBox;
    let x = (b.originX + b.width / 2) / vw;
    if (inv) x = 1 - x;
    return { x, y: (b.originY + b.height / 2) / vh, w: b.width / vw, h: b.height / vh, bx: b.originX / vw, by: b.originY / vh };
  });
  escolheAlvo();
  desenhaPrevia();
  window.aoVerRostos && aoVerRostos(V);
}

function escolheAlvo() {
  const agora = Date.now();
  if (!V.rostos.length) {
    if (V.alvo && agora - V.ultVisto > 1500) V.alvo = null;
    if (!V.alvo && !V.semNinguemDesde) V.semNinguemDesde = agora;
    return;
  }
  let melhor;
  if (travado) {   // alvo marcado com o dedo: segue o rosto mais perto de onde ele estava
    melhor = V.rostos.reduce((a, b) => Math.hypot(a.x - travado.x, a.y - travado.y) < Math.hypot(b.x - travado.x, b.y - travado.y) ? a : b);
    if (Math.hypot(melhor.x - travado.x, melhor.y - travado.y) > 0.35) melhor = null;
  }
  if (!melhor && V.alvo) {
    const perto = V.rostos.reduce((a, b) => Math.hypot(a.x - V.alvo.x, a.y - V.alvo.y) < Math.hypot(b.x - V.alvo.x, b.y - V.alvo.y) ? a : b);
    if (Math.hypot(perto.x - V.alvo.x, perto.y - V.alvo.y) < 0.25) melhor = perto;
  }
  if (!melhor) melhor = V.rostos.reduce((a, b) => (a.w * a.h > b.w * b.h ? a : b));   // o maior (mais perto)
  V.alvo = melhor; V.ultVisto = agora; V.semNinguemDesde = 0;
  if (travado) travado = { x: melhor.x, y: melhor.y };
}

// previa pequena da camera, espelhada como um espelho, com os rostos marcados
function desenhaPrevia() {
  const W = pv.width, H = pv.height, inv = window.cfg && cfg.camInv;
  pg.save();
  pg.translate(W, 0); pg.scale(-1, 1);
  pg.drawImage(video, 0, 0, W, H);
  pg.restore();
  for (const f of V.rostos) {
    // a previa e espelhada: um rosto na direita do robo aparece na esquerda da previa
    const cxp = inv ? f.x : 1 - f.x;            // centro do rosto na previa espelhada
    const px = (cxp - f.w / 2) * W, py = f.by * H;
    const eAlvo = f === V.alvo;
    pg.lineWidth = eAlvo ? 3 : 1.5;
    pg.strokeStyle = eAlvo ? (V.seguindo ? '#F87171' : '#2DD4BF') : 'rgba(255,255,255,.7)';
    pg.strokeRect(px, py, f.w * W, f.h * H);
    if (eAlvo) { pg.fillStyle = pg.strokeStyle; pg.font = 'bold 11px system-ui'; pg.fillText(V.seguindo ? 'SEGUINDO' : 'ALVO', px, Math.max(10, py - 3)); }
  }
}
pv.addEventListener('click', e => {   // toque num rosto da previa: marca esse como alvo
  const q = pv.getBoundingClientRect();
  const mx = (e.clientX - q.left) / q.width, my = (e.clientY - q.top) / q.height;
  const xr = (window.cfg && cfg.camInv) ? mx : 1 - mx;
  const f = V.rostos.find(f => Math.abs(f.x - xr) < f.w / 2 + 0.03 && Math.abs(f.y - my) < f.h / 2 + 0.03);
  if (f) { travado = { x: f.x, y: f.y }; V.alvo = f; window.balao && balao('Alvo marcado! 🎯'); }
  else { travado = null; window.balao && balao('Alvo: o mais perto'); }
});

// ------------------------------------------------------------ seguir com o tanque
let segueT = 0, cabV = 50, cabEnviada = 50, cabT = 0, perdeuAvisado = false;
V.segue = async function () {
  if (!await V.liga()) throw new Error('não consegui ligar a câmera');
  V.seguindo = true; perdeuAvisado = false;
  clearInterval(segueT); segueT = setInterval(passo, 160);
  return true;
};
V.para = function () {
  if (!V.seguindo) return;
  V.seguindo = false; clearInterval(segueT);
  tankGet('/j?x=0&y=0').catch(() => {});
};
async function passo() {
  const a = V.alvo, agora = Date.now();
  let x = 0, y = 0;
  const distMin = (window.cfg && cfg.distMin) || 40, velMax = (window.cfg && cfg.velSegue) || 55;
  if (a && agora - V.ultVisto < 700) {
    perdeuAvisado = false;
    const errX = a.x - 0.5;
    if (Math.abs(errX) > 0.07) x = Math.max(-1, Math.min(1, errX * 2.4)) * 50;   // gira para centralizar
    // distancia: usa o sensor ultrassonico; se ele nao enxergar, usa o tamanho do rosto
    if (V.sensorOk && V.dist > 0 && V.dist < 200) {
      const d = V.dist;
      if (d < distMin - 8) y = -35;                                  // perto demais: da re
      else if (d > distMin + 12) y = Math.min(1, (d - distMin) / 60) * velMax;
    } else {
      const alvoTam = 0.22;
      if (a.w > alvoTam * 1.6) y = -30;
      else if (a.w < alvoTam * 0.8) y = Math.min(1, (alvoTam - a.w) * 6) * velMax;
    }
    if (V.dist > 0 && V.dist < distMin && y > 0) y = 0;                // nunca avanca dentro da distancia minima
    if (Math.abs(x) > 30) y *= 0.5;                                    // virando forte: anda devagar
    // cabeca: inclina para o rosto ficar no meio da camera
    if (cfg.camCabeca) {
      const errY = a.y - 0.45;
      if (Math.abs(errY) > 0.08) cabV = Math.max(0, Math.min(100, cabV - errY * 10));
    }
  } else if (!perdeuAvisado && agora - V.ultVisto > 1500) {
    perdeuAvisado = true;
    window.reage && reage('triste', 1800); window.balao && balao('Cadê você? 🔍');
  }
  try {
    const j = await tankGet('/j?x=' + Math.round(x) + '&y=' + Math.round(y));
    if (j && typeof j === 'object') {
      V.dist = j.d; V.sensorOk = !!j.s;
      if (j.p) { V.para(); window.balao && balao('O PARAR está ligado'); }
    }
  } catch (e) { }
  if (cfg.camCabeca && Math.abs(cabV - cabEnviada) >= 2 && agora - cabT > 350) {
    cabEnviada = cabV; cabT = agora; tankGet('/cab?v=' + Math.round(cabV)).catch(() => {});
  }
}

// descricao para a IA
V.descreve = function () {
  if (!V.ligada) return 'câmera desligada';
  const n = V.rostos.length;
  if (!n) return 'não estou vendo nenhum rosto agora' + (V.seguindo ? ' (estou procurando a pessoa que eu seguia)' : '');
  const lado = f => f.x < 0.38 ? 'à minha esquerda' : f.x > 0.62 ? 'à minha direita' : 'bem na minha frente';
  const perto = f => f.w > 0.35 ? 'bem perto' : f.w > 0.18 ? 'perto' : 'longe';
  const lista = V.rostos.map(f => lado(f) + ', ' + perto(f));
  return 'vejo ' + n + (n === 1 ? ' rosto: ' : ' rostos: ') + lista.join('; ') +
    (V.seguindo ? '. Estou seguindo o alvo' : '') + '.' + (V.sensorOk && V.dist > 0 ? ' Sensor de distância: ' + Math.round(V.dist) + ' cm.' : '');
};

window.dispatchEvent(new Event('visao-pronta'));
