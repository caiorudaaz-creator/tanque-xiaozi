// Visao do bichinho: acha rostos com a camera da frente (MediaPipe, roda no proprio celular,
// sem internet), marca o alvo, faz os olhos seguirem a pessoa e, se pedirem, segue com o tanque.
import { FaceDetector, ObjectDetector, PoseLandmarker, ImageEmbedder, FilesetResolver } from './mp/vision_bundle.mjs';
import R from './rastreio.js';

const V = window.visao = {
  ligada: false, ligando: null, seguindo: false,
  rostos: [],          // [{x, y, w, h}] normalizados 0..1, x = direita do ROBO
  alvo: null,          // rosto escolhido
  ultVisto: 0, semNinguemDesde: Date.now(), dist: -1, sensorOk: false,
  objetos: [],         // [{nome (en), pt, score, x, y, w, h}] coisas que a camera reconhece
  pessoas: [],         // [{nome|null, x, w, feliz}] rostos reconhecidos (se ligado)
  segueObj: null,      // nome (en) do objeto que o tanque esta seguindo; null = segue rostos
};
// nomes das 80 coisas que o detector conhece, em portugues
const PT = { person: 'pessoa', bicycle: 'bicicleta', car: 'carro', motorcycle: 'moto', airplane: 'avião', bus: 'ônibus', train: 'trem', truck: 'caminhão', boat: 'barco',
  'traffic light': 'semáforo', 'fire hydrant': 'hidrante', 'stop sign': 'placa de pare', 'parking meter': 'parquímetro', bench: 'banco', bird: 'passarinho', cat: 'gato', dog: 'cachorro',
  horse: 'cavalo', sheep: 'ovelha', cow: 'vaca', elephant: 'elefante', bear: 'urso', zebra: 'zebra', giraffe: 'girafa', backpack: 'mochila', umbrella: 'guarda-chuva', handbag: 'bolsa',
  tie: 'gravata', suitcase: 'mala', frisbee: 'frisbee', skis: 'esqui', snowboard: 'snowboard', 'sports ball': 'bola', kite: 'pipa', 'baseball bat': 'taco', 'baseball glove': 'luva',
  skateboard: 'skate', surfboard: 'prancha', 'tennis racket': 'raquete', bottle: 'garrafa', 'wine glass': 'taça', cup: 'copo', fork: 'garfo', knife: 'faca', spoon: 'colher', bowl: 'tigela',
  banana: 'banana', apple: 'maçã', sandwich: 'sanduíche', orange: 'laranja', broccoli: 'brócolis', carrot: 'cenoura', 'hot dog': 'cachorro-quente', pizza: 'pizza', donut: 'rosquinha',
  cake: 'bolo', chair: 'cadeira', couch: 'sofá', 'potted plant': 'vaso de planta', bed: 'cama', 'dining table': 'mesa', toilet: 'vaso sanitário', tv: 'televisão', laptop: 'notebook',
  mouse: 'mouse', remote: 'controle remoto', keyboard: 'teclado', 'cell phone': 'celular', microwave: 'micro-ondas', oven: 'forno', toaster: 'torradeira', sink: 'pia',
  refrigerator: 'geladeira', book: 'livro', clock: 'relógio', vase: 'vaso', scissors: 'tesoura', 'teddy bear': 'ursinho de pelúcia', 'hair drier': 'secador', toothbrush: 'escova de dente' };
V.PT = PT;
V.nomeEn = function (pt) {   // 'copo' -> 'cup'
  pt = String(pt || '').toLowerCase().trim().replace(/^(o|a|os|as|um|uma|do|da|meu|minha) /, '');
  const AL = { bolinha: 'sports ball', 'bola de futebol': 'sports ball', gatinho: 'cat', gata: 'cat', 'cão': 'dog', cachorrinho: 'dog', cachorra: 'dog', 'cadelinha': 'dog', ursinho: 'teddy bear', urso: 'teddy bear', 'pelúcia': 'teddy bear', 'telefone': 'cell phone', carrinho: 'car', 'controle': 'remote', 'passarinho': 'bird', 'pássaro': 'bird', 'garrafinha': 'bottle', 'copinho': 'cup' };
  if (AL[pt]) return AL[pt];
  for (const k in PT) if (PT[k] === pt || k === pt) return k;
  for (const k in PT) if (PT[k].startsWith(pt) || pt.startsWith(PT[k])) return k;
  return null;
};
let objDet = null, ultObj = 0, poseDet = null, poseCarregando = false, ultPose = 0, visionFs = null;
let video, det, rodando = false, ultFrame = -1, travado = null;
const pv = document.getElementById('cam'), pg = pv.getContext('2d');

// resolucao e FPS baixos de proposito: tudo roda no celular, sem travar (o rastreador usa 160x120)
const PEDE_CAM = { video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 15, max: 20 } }, audio: false };
V.liga = function () {
  if (V.ligada) return Promise.resolve(true);
  if (V.ligando) return V.ligando;
  V.ligando = (async () => {
    try {
      const st = await navigator.mediaDevices.getUserMedia(PEDE_CAM);
      video = document.createElement('video');
      video.muted = true; video.playsInline = true; video.srcObject = st;
      // o video fica NA pagina (quase invisivel): fora da pagina o Android pode parar de atualizar os quadros (so o primeiro aparecia)
      video.style.cssText = 'position:fixed;left:0;top:0;width:4px;height:3px;opacity:0.02;pointer-events:none;z-index:0';
      document.body.appendChild(video);
      seguraQuadros(video);
      await video.play();
      const base = new URL('mp/wasm', location.href).href;
      const fs = visionFs = await FilesetResolver.forVisionTasks(base);
      const opc = d => ({ baseOptions: { modelAssetPath: new URL('mp/face.tflite', location.href).href, delegate: d }, runningMode: 'VIDEO', minDetectionConfidence: 0.6 });
      try { det = await FaceDetector.createFromOptions(fs, opc('GPU')); }
      catch (e) { det = await FaceDetector.createFromOptions(fs, opc('CPU')); }
      try {   // detector de coisas (copo, bola, gato...): roda mais devagar que o de rostos
        objDet = await ObjectDetector.createFromOptions(fs, { baseOptions: { modelAssetPath: new URL('mp/objetos.tflite', location.href).href, delegate: 'CPU' },
          runningMode: 'VIDEO', scoreThreshold: 0.45, maxResults: 6 });
      } catch (e) { window.appLog && appLog('detector de objetos falhou: ' + (e.message || e)); }
      V.ligada = true; ultQuadroEm = Date.now(); pv.classList.add('vis');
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

// quadros de verdade: requestVideoFrameCallback avisa cada quadro novo que a camera entrega (o relogio do video
// anda mesmo com a camera travada, entao nao serve para saber se a imagem mudou)
const TEM_RVFC = typeof HTMLVideoElement !== 'undefined' && 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
let nReal = 0, quadroNovo = false;
function seguraQuadros(v) {
  if (!TEM_RVFC || v.__rvfc) return; v.__rvfc = true;
  const cb = () => { nReal++; quadroNovo = true; ultQuadroEm = Date.now(); v.requestVideoFrameCallback(cb); };
  v.requestVideoFrameCallback(cb);
}
// camera travada (o Android as vezes para de mandar quadros): reabre so o video, sem recarregar os modelos
let ultQuadroEm = 0, reabrindo = null;
V.reabre = function () {
  if (reabrindo || !V.ligada) return reabrindo || Promise.resolve(false);
  reabrindo = (async () => {
    window.appLog && appLog('câmera sem quadro novo: reabrindo o vídeo');
    try { if (video.srcObject) video.srcObject.getTracks().forEach(t => t.stop()); } catch (e) { }
    try {
      const st = await navigator.mediaDevices.getUserMedia(PEDE_CAM);
      video.srcObject = st; await video.play(); ultQuadroEm = Date.now(); seguraQuadros(video); V.reaberturas = (V.reaberturas || 0) + 1; return true;
    } catch (e) { window.appLog && appLog('não consegui reabrir a câmera: ' + (e.message || e)); return false; }
    finally { reabrindo = null; }
  })();
  return reabrindo;
};
let nQuadros = 0, fpsT = Date.now();
setInterval(() => {
  if (!V.ligada || V.ligando) return;
  if (video && video.paused) video.play().catch(() => {});                       // o sistema pausou o video: volta a tocar
  const agora = Date.now(); if (agora - fpsT >= 2000) { V.fps = Math.round(nQuadros * 10000 / (agora - fpsT)) / 10; nQuadros = 0; fpsT = agora; }
  if (ultQuadroEm && agora - ultQuadroEm > 3000) V.reabre();
}, 1000);
// foto garantidamente nova: espera um quadro novo da camera (reabre se travou)
V.fotoNova = async function (lado = 640, q = 0.8) {
  if (!V.ligada || !video) return null;
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const marca = () => TEM_RVFC ? nReal : video.currentTime;
    const t = marca(), ini = Date.now();
    while (Date.now() - ini < 1500 && marca() === t) await new Promise(r => setTimeout(r, 50));
    if (marca() !== t) return V.foto(lado, q);
    await V.reabre();
  }
  return null;
};
V.quadroIdade = () => ultQuadroEm ? Date.now() - ultQuadroEm : 1e9;

// "impressao digital" do lugar: vetor da imagem (MobileNet, no celular) para reconhecer os comodos
let embedder = null, embCarregando = null;
async function carregaEmbedder() {
  if (embedder) return embedder;
  if (!embCarregando) embCarregando = (async () => {
    const fs = visionFs || await FilesetResolver.forVisionTasks(new URL('mp/wasm', location.href).href);
    embedder = await ImageEmbedder.createFromOptions(fs, { baseOptions: { modelAssetPath: new URL('mp/lugar.tflite', location.href).href, delegate: 'CPU' }, runningMode: 'IMAGE', l2Normalize: true, quantize: false });
    return embedder;
  })().catch(e => { embCarregando = null; window.appLog && appLog('modelo de lugar falhou: ' + (e.message || e)); return null; });
  return embCarregando;
}
const ec = document.createElement('canvas'); ec.width = 224; ec.height = 168;
V.assinatura = async function () {
  if (!await V.liga()) return null;
  const e = await carregaEmbedder(); if (!e) return null;
  await V.fotoNova(160, 0.5);                                     // garante um quadro novo
  ec.getContext('2d').drawImage(video, 0, 0, ec.width, ec.height);
  try { const r = e.embed(ec); return Float32Array.from(r.embeddings[0].floatEmbedding); } catch (er) { return null; }
};
V.parecido = (a, b) => { let s = 0; const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) s += a[i] * b[i]; return s; };   // cosseno (ja normalizados)

V.desliga = function () {
  V.para();
  V.ligada = false; rodando = false; ultQuadroEm = 0; pv.classList.remove('vis');
  if (video && video.srcObject) video.srcObject.getTracks().forEach(t => t.stop());
  V.rostos = []; V.alvo = null;
};

// ------------------------------------------------------------ deteccao
// Os modelos pesados rodam no mesmo processo da tela, do som e dos comandos do tanque. Para nada travar:
// a cada volta roda o detector de rostos (leve) e NO MAXIMO UM modelo pesado (objetos, gestos, quem e quem ou pixels).
// Seguindo uma coisa, o rastreador de cores (leve) acha o objeto em todo quadro e o detector so confirma de vez em quando.
let ultPesado = 0, livreEm = 0;
// ODOMETRIA VISUAL: quanto a imagem inteira andou para o lado entre dois quadros. Mostra se as esteiras giraram
// de verdade, quanto e para que lado (o tanque so tem servo na vertical; o giro e todo das esteiras).
const OW = 64, OH = 36, oc = document.createElement('canvas'); oc.width = OW; oc.height = OH;
const og = oc.getContext('2d', { willReadFrequently: true });
let cinzaAnt = null, cenaRef = null; V.fluxo = 0; V.mudanca = 0; V.fluxoAcc = 0;
function odometria(inv) {
  og.drawImage(video, 0, 0, OW, OH);
  const d = og.getImageData(0, 0, OW, OH).data, g = new Float32Array(OW * OH);
  let m = 0; for (let i = 0, k = 0; k < OW * OH; i += 4, k++) { g[k] = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; m += g[k]; }
  m /= OW * OH; for (let k = 0; k < OW * OH; k++) g[k] -= m;          // tira a diferenca de luz
  if (cinzaAnt) {
    const sad = new Float32Array(17);
    for (let s = -8; s <= 8; s++) {
      let t = 0, n = 0; const x0 = Math.max(0, s), x1 = Math.min(OW, OW + s);
      for (let y = 0; y < OH; y++) { const r = y * OW; for (let x = x0; x < x1; x++) { t += Math.abs(g[r + x] - cinzaAnt[r + x - s]); n++; } }
      sad[s + 8] = t / n;
    }
    let b = 8; for (let i = 0; i < 17; i++) if (sad[i] < sad[b]) b = i;
    let f = b - 8;
    if (b > 0 && b < 16) { const a = sad[b - 1], c = sad[b + 1], den = a - 2 * sad[b] + c; if (den > 0) f += 0.5 * (a - c) / den; }   // meio pixel
    V.fluxo = (inv ? -f : f) / OW; V.fluxoAcc += V.fluxo;
  }
  cinzaAnt = g;
  // cena de referencia (muda devagar): quanto a imagem de agora difere dela (0..1). Girando, a referencia recomeca.
  if (!cenaRef || Math.abs(V.fluxo) > 0.004 || xCmd) { cenaRef = g.slice(); V.mudanca = 0; }
  else {
    let dsum = 0, dv = 0; for (let k = 0; k < OW * OH; k++) { dsum += Math.abs(g[k] - cenaRef[k]); dv += Math.abs(cenaRef[k]); cenaRef[k] = cenaRef[k] * 0.98 + g[k] * 0.02; }
    V.mudanca = dsum / Math.max(1, dv);
  }
}
V.tempos = {};   // ms medios de cada etapa (para ver o que pesa)
const mede = (k, t0) => { const d = performance.now() - t0; V.tempos[k] = Math.round(((V.tempos[k] || d) * 0.8 + d * 0.2) * 10) / 10; };
function laco() {
  if (!rodando) return;
  setTimeout(laco, 66);
  if (!det || video.readyState < 2) return;
  if (TEM_RVFC) { if (!quadroNovo) return; quadroNovo = false; }
  else { if (video.currentTime === ultFrame) return; ultFrame = video.currentTime; ultQuadroEm = Date.now(); }
  nQuadros++;
  const t0 = performance.now();
  const vw = video.videoWidth, vh = video.videoHeight, inv = window.cfg && cfg.camInv;
  const seguindoCoisa = V.seguindo && (V.segueObj || V.trava);
  if (!seguindoCoisa || (++laco.n % 3 === 0)) {
    let r;
    const tf = performance.now();
    try { r = det.detectForVideo(video, performance.now()); } catch (e) { r = null; }
    mede('rosto', tf);
    if (r) V.rostos = (r.detections || []).map(d => {
      const b = d.boundingBox;
      let x = (b.originX + b.width / 2) / vw;
      if (inv) x = 1 - x;
      return { x, y: (b.originY + b.height / 2) / vh, w: b.width / vw, h: b.height / vh, bx: b.originX / vw, by: b.originY / vh };
    });
  }
  try { odometria(inv); } catch (e) { }
  if (V.seguindo && !xCmd && Math.abs(V.fluxo) < 0.01 && V.movimento > 0.18) V.bruscoEm = Date.now();
  if (R.ativo) { const tr = performance.now(); try { R.passo(video); } catch (e) { } mede('rastreio', tr); }
  const agora = performance.now();
  // um pesado por vez e com folga: depois de um modelo pesado, espera 3x o tempo que ele levou (no maximo ~25% do tempo
  // ocupado), para o rastreador e o rosto rodarem em TODO quadro e nada travar
  if (agora - t0 < 40 && agora >= livreEm) {
    const querObj = objDet && (!window.cfg || cfg.objetos !== false || V.seguindo);
    const intObj = seguindoCoisa ? (R.ativo && R.ok ? 1000 : 400) : V.seguindo ? (R.ativo && R.ok ? 900 : 450) : 1500;
    let pesado = '';
    if (querObj && agora - ultObj > intObj) { ultObj = agora; detectaObjetos(vw, vh, inv); pesado = 'objetos'; }
    else if (V.seguindo && !V.segueObj && !V.trava && !(window.bebe && bebe.babaOn) && agora - ultPose > 450) { ultPose = agora; poseSegue(agora, inv); pesado = 'pose'; }   // seguindo gente: partes do corpo
    else if (!V.seguindo && V.rostos.length && gestosLigado() && agora - ultPose > 1500) { ultPose = agora; olhaPose(agora); pesado = 'pose'; }
    else if (!seguindoCoisa && pessoasLigado() && agora - ultRec > 1500 && V.rostos.length) { reconhece(); pesado = 'quem'; }
    else if (agora - ultPix > 300) { ultPix = agora; analisaPixels(); mede('pixels', agora); }
    if (pesado) { const fim = performance.now(); mede(pesado, agora); ultPesado = fim; livreEm = fim + Math.max(60, (fim - agora) * 3); }
  }
  escolheAlvo();
  window.aoVerRostos && aoVerRostos(V);
  mede('volta', t0);
}
laco.n = 0;
function detectaObjetos(vw, vh, inv) {
  try {
    const o = objDet.detectForVideo(video, performance.now() + 0.5);
    const todos = (o.detections || []).map(d => {
      const c = d.categories[0], b = d.boundingBox;
      const cx = (b.originX + b.width / 2) / vw;
      return { nome: c.categoryName, pt: PT[c.categoryName] || c.categoryName, score: c.score, x: inv ? 1 - cx : cx, cx, cy: (b.originY + b.height / 2) / vh, y: (b.originY + b.height / 2) / vh, w: b.width / vw, h: b.height / vh, bx: b.originX / vw, by: b.originY / vh };
    });
    V.objetos = todos.filter(o => o.nome !== 'person');
    V.corpos = todos.filter(o => o.nome === 'person' && o.score > 0.4);   // pessoas pelo corpo (ou parte dele)
    V.ultObjetos = Date.now();
    if (V.seguindo && V.segueObj && V.segueObj !== 'caminha') {
      const l = V.objetos.filter(x => x.nome === V.segueObj);
      if (!R.ativo && l.length) {                      // pediram "segue a bola": trava na bola mais no meio/maior
        const b = l.reduce((a, c) => (c.w * c.h) / (1 + Math.abs(c.cx - 0.5) * 3) > (a.w * a.h) / (1 + Math.abs(a.cx - 0.5) * 3) ? c : a);
        R.aprende(video, b.cx, b.cy, b.w, b.h, b.nome);
      } else if (l.length) R.confirma(l);
    } else if (V.seguindo && !V.segueObj && !V.trava) {   // seguindo pessoa: qualquer parte do corpo, sempre a mesma pessoa
      const cands = V.corpos.map(c => ({ cx: c.cx, cy: c.cy, w: c.w, h: c.h }));
      for (const f of V.rostos) { const fx = inv ? 1 - f.x : f.x; cands.push({ cx: fx, cy: Math.min(0.95, f.y + f.h * 1.7), w: Math.min(1, f.w * 2.2), h: Math.min(1, f.h * 2.4), rosto: true }); }
      if (cands.length) {
        const perdido = !R.ativo || (!R.ok && Date.now() - R.ultBom > 1200);
        if (perdido) {
          const ref = R.ativo ? { cx: R.x, cy: R.y } : { cx: 0.5, cy: 0.5 };
          const b = cands.reduce((a, c) => Math.hypot(c.cx - ref.cx, c.cy - ref.cy) - c.w * c.h < Math.hypot(a.cx - ref.cx, a.cy - ref.cy) - a.w * a.h ? c : a);
          if (!R.ativo || Math.hypot(b.cx - ref.cx, b.cy - ref.cy) < 0.45 || Date.now() - R.ultBom > 4000) R.aprende(video, b.cx, b.cy, b.w, b.h, 'person');
        } else R.confirma(cands);
      }
    } else if (V.seguindo && V.trava && R.ativo && R.nome) {
      R.confirma(V.objetos.filter(x => x.nome === R.nome));
    }
    window.aoVerObjetos && aoVerObjetos(V);
  } catch (e) { }
}

// ------------------------------------------------------------ partes do corpo (seguir): pes, pernas, maos, bracos, tronco, cabeca
// Com a pose ele acha a pessoa mesmo sem o rosto e sem o corpo inteiro (de perto so aparecem as pernas e os pes).
const PARTES = { cabeça: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], ombros: [11, 12], braços: [13, 14], mãos: [15, 16, 17, 18, 19, 20, 21, 22], quadril: [23, 24], pernas: [25, 26], pés: [27, 28, 29, 30, 31, 32] };
V.partes = []; V.ultPartes = 0;
function poseSegue(agora, inv) {
  if (!poseDet) { carregaPose(); return; }
  let r; try { r = poseDet.detectForVideo(video, agora + 1); } catch (e) { return; }
  const p = r.landmarks && r.landmarks[0]; if (!p) { V.partes = []; return; }
  const vis = k => p[k] && (p[k].visibility === undefined || p[k].visibility > 0.55) && p[k].x > -0.05 && p[k].x < 1.05 && p[k].y > -0.05 && p[k].y < 1.05;
  const partes = Object.keys(PARTES).filter(n => PARTES[n].some(vis));
  const pts = []; for (let k = 0; k < 33; k++) if (vis(k)) pts.push(p[k]);
  if (pts.length < 3) { V.partes = []; return; }
  let x0 = 1, x1 = 0, y0 = 1, y1 = 0; for (const q of pts) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
  const w = Math.max(0.08, x1 - x0), h = Math.max(0.1, y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  V.partes = partes; V.ultPartes = Date.now();
  // so a parte de baixo (pernas/pes): a pessoa esta perto e alta; so a de cima: o rosto esta acima
  V.soBaixo = !partes.some(n => n === 'cabeça' || n === 'ombros') && partes.some(n => n === 'pernas' || n === 'pés');
  const c = { cx, cy, w, h, pose: true };
  const perdido = !R.ativo || (!R.ok && Date.now() - R.ultBom > 1200);
  if (perdido) { if (!R.ativo || Math.hypot(cx - R.x, cy - R.y) < 0.45 || Date.now() - R.ultBom > 4000) R.aprende(video, cx, cy, w, h, 'person'); }
  else R.confirma([c]);
  void inv;
}

// ------------------------------------------------------------ gestos (pose do corpo): acenar, apontar, maos para cima
const gestosLigado = () => !window.cfg || cfg.gestos !== false;
const histPulso = [];   // [t, x] do pulso que esta levantado
const ultGesto = {};
function carregaPose() {
  if (poseDet || poseCarregando || !visionFs) return;
  poseCarregando = true;
  PoseLandmarker.createFromOptions(visionFs, { baseOptions: { modelAssetPath: new URL('mp/pose.task', location.href).href, delegate: 'GPU' }, runningMode: 'VIDEO', numPoses: 1 })
    .catch(() => PoseLandmarker.createFromOptions(visionFs, { baseOptions: { modelAssetPath: new URL('mp/pose.task', location.href).href, delegate: 'CPU' }, runningMode: 'VIDEO', numPoses: 1 }))
    .then(d => { poseDet = d; window.appLog && appLog('gestos prontos'); })
    .catch(e => { window.appLog && appLog('gestos falharam: ' + (e.message || e)); })
    .finally(() => { poseCarregando = false; });
}
function gesto(nome, lado) {
  const t = Date.now(); if (t - (ultGesto[nome] || 0) < 5000) return;
  ultGesto[nome] = t; V.ultGesto = { nome, lado, t };
  window.appLog && appLog('gesto: ' + nome + (lado ? ' ' + lado : ''));
  window.aoGesto && aoGesto(nome, lado);
}
function olhaPose(agora) {
  if (!poseDet) { carregaPose(); return; }
  let r; try { r = poseDet.detectForVideo(video, agora + 1); } catch (e) { return; }
  const p = r.landmarks && r.landmarks[0]; if (!p) { histPulso.length = 0; return; }
  const vis = k => (p[k].visibility === undefined || p[k].visibility > 0.5);
  const inv = window.cfg && cfg.camInv, X = k => inv ? 1 - p[k].x : p[k].x;   // x no lado do robo (como os rostos)
  const nariz = p[0], oE = p[11], oD = p[12], pE = p[15], pD = p[16];
  if (!vis(0) || !vis(11) || !vis(12)) return;
  const ombro = Math.abs(oE.x - oD.x) || 0.2;
  // maos para cima: os dois pulsos acima do nariz
  if (vis(15) && vis(16) && pE.y < nariz.y && pD.y < nariz.y) { histPulso.length = 0; return gesto('festa'); }
  // apontar: braco esticado para o lado na altura do ombro
  for (const [pk, ok] of [[15, 11], [16, 12]]) {
    if (!vis(pk)) continue;
    const dx = X(pk) - X(ok), dy = Math.abs(p[pk].y - p[ok].y);
    if (dy < ombro * 0.45 && Math.abs(dx) > ombro * 1.6) return gesto('aponta', dx > 0 ? 'direita' : 'esquerda');
  }
  // acenar: um pulso acima do ombro, balancando de um lado pro outro
  const k = vis(15) && pE.y < oE.y ? 15 : vis(16) && pD.y < oD.y ? 16 : -1;
  if (k < 0) { histPulso.length = 0; return; }
  histPulso.push([agora, p[k].x]); while (histPulso.length && agora - histPulso[0][0] > 1800) histPulso.shift();
  let trocas = 0, dir = 0, amp = 0;
  for (let i = 1; i < histPulso.length; i++) {
    const d = histPulso[i][1] - histPulso[i - 1][1];
    if (Math.abs(d) < 0.01) continue;
    const s = Math.sign(d); if (dir && s !== dir) trocas++; dir = s;
  }
  const xs = histPulso.map(h => h[1]); amp = Math.max(...xs) - Math.min(...xs);
  if (trocas >= 3 && amp > ombro * 0.4) { histPulso.length = 0; gesto('aceno'); }
}

// ------------------------------------------------------------ pixels: marca colorida da caminha e movimento (guarda noturno)
let ultPix = 0, pixAnt = null;
const pc = document.createElement('canvas'); pc.width = 64; pc.height = 48;
const pcg = pc.getContext('2d', { willReadFrequently: true });
const CORES_MARCA = { verde: [120, 35], azul: [215, 30], rosa: [315, 30], vermelho: [0, 18], amarelo: [55, 15], laranja: [28, 12] };   // [matiz, tolerancia]
V.marca = null; V.movimento = 0;
function analisaPixels() {
  pcg.drawImage(video, 0, 0, 64, 48);
  const d = pcg.getImageData(0, 0, 64, 48).data, inv = window.cfg && cfg.camInv;
  const cm = CORES_MARCA[(window.cfg && cfg.corCaminha) || 'verde'] || CORES_MARCA.verde;
  let n = 0, sx = 0, sy = 0, mov = 0;
  const cinza = new Uint8Array(64 * 48);
  for (let i = 0, k = 0; i < d.length; i += 4, k++) {
    const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
    cinza[k] = (r + g + g + b) >> 2;
    if (pixAnt) mov += Math.abs(cinza[k] - pixAnt[k]) > 25 ? 1 : 0;
    if (c < 60 || mx < 70 || c / mx < 0.45) continue;                // precisa ser cor forte (papel colorido)
    let h = mx === r ? 60 * (((g - b) / c) % 6) : mx === g ? 60 * ((b - r) / c + 2) : 60 * ((r - g) / c + 4);
    if (h < 0) h += 360;
    let dh = Math.abs(h - cm[0]); if (dh > 180) dh = 360 - dh;
    if (dh <= cm[1]) { n++; sx += k % 64; sy += (k / 64) | 0; }
  }
  V.movimento = pixAnt ? mov / (64 * 48) : 0;
  pixAnt = cinza;
  const area = n / (64 * 48);
  if (area > 0.012) {
    let x = (sx / n + 0.5) / 64; if (inv) x = 1 - x;
    V.marca = { x, y: (sy / n + 0.5) / 48, w: Math.sqrt(area), h: Math.sqrt(area), area, caminha: true, quando: Date.now() };
  } else if (V.marca && Date.now() - V.marca.quando > 1500) V.marca = null;
}

// ------------------------------------------------------------ reconhecer pessoas pelo rosto (face-api, no celular)
let fa = null, faCarregando = null, ultRec = 0, recOcupado = false;
const pessoasLigado = () => window.cfg && cfg.pessoas !== false;
function carregaFa() {
  if (fa) return Promise.resolve(fa);
  if (faCarregando) return faCarregando;
  faCarregando = (async () => {
    const m = await import('./fa/face-api.esm.js');
    try { await m.tf.setBackend('webgl'); } catch (e) { await m.tf.setBackend('cpu'); }
    await m.tf.ready();
    const base = new URL('fa/', location.href).href;
    await m.nets.tinyFaceDetector.loadFromUri(base);
    await m.nets.faceLandmark68TinyNet.loadFromUri(base);
    await m.nets.faceRecognitionNet.loadFromUri(base);
    await m.nets.faceExpressionNet.loadFromUri(base);
    fa = m;
    window.appLog && appLog('reconhecimento de pessoas pronto (' + m.tf.getBackend() + ')');
    return fa;
  })().catch(e => { window.appLog && appLog('reconhecimento de pessoas falhou: ' + (e.message || e)); faCarregando = null; ultRec = performance.now() + 60000; return null; });
  return faCarregando;
}
function memoria() { try { return JSON.parse(localStorage.getItem('pessoas') || '[]'); } catch (e) { return []; } }
function guardaMemoria(l) { localStorage.setItem('pessoas', JSON.stringify(l)); }
V.conhecidos = () => memoria().map(p => p.nome);
function dist(a, b) { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } return Math.sqrt(s); }
function quemE(desc) {
  let melhor = null, md = 9;
  for (const p of memoria()) for (const d of p.d) { const x = dist(desc, d); if (x < md) { md = x; melhor = p.nome; } }
  return md < 0.5 ? { nome: melhor, dist: md } : { nome: null, dist: md };
}
async function leRostos() {
  const m = await carregaFa(); if (!m || !V.ligada) return [];
  const r = await m.detectAllFaces(video, new m.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 })).withFaceLandmarks(true).withFaceDescriptors().withFaceExpressions();
  const vw = video.videoWidth, inv = window.cfg && cfg.camInv;
  return r.map(f => {
    const b = f.detection.box; let x = (b.x + b.width / 2) / vw; if (inv) x = 1 - x;
    return { x, w: b.width / vw, desc: Array.from(f.descriptor), feliz: f.expressions.happy || 0, surpreso: f.expressions.surprised || 0 };
  });
}
async function reconhece() {
  if (recOcupado) return; recOcupado = true; ultRec = performance.now();
  try {
    const l = await leRostos();
    V.pessoas = l.map(f => Object.assign({ x: f.x, w: f.w, feliz: f.feliz, surpreso: f.surpreso }, quemE(f.desc)));
    V.ultPessoas = Date.now();
    window.aoReconhecer && aoReconhecer(V);
  } catch (e) { } finally { recOcupado = false; }
}
// aprende o rosto mais perto com esse nome (junta algumas fotos em ~3 s)
V.aprende = async function (nome) {
  nome = String(nome || '').trim(); if (!nome) throw new Error('falta o nome');
  if (!await V.liga()) throw new Error('não consegui ligar a câmera');
  if (!await carregaFa()) throw new Error('o reconhecimento de pessoas não carregou');
  const amostras = [];
  for (let i = 0; i < 8 && amostras.length < 5; i++) {
    recOcupado = true;
    try { const l = await leRostos(); if (l.length) amostras.push(l.reduce((a, b) => a.w > b.w ? a : b).desc); } catch (e) { }
    recOcupado = false;
    await new Promise(r => setTimeout(r, 350));
  }
  if (!amostras.length) throw new Error('não estou vendo nenhum rosto para aprender');
  const mem = memoria();
  let p = mem.find(x => x.nome.toLowerCase() === nome.toLowerCase());
  if (!p) { p = { nome, d: [] }; mem.push(p); }
  p.d = p.d.concat(amostras).slice(-12);
  guardaMemoria(mem);
  window.appLog && appLog('aprendi o rosto de ' + nome + ' (' + p.d.length + ' fotos)');
  return amostras.length;
};
// ---- o que o amiguinho sabe de cada pessoa (fica junto do rosto)
const acha = (mem, nome) => mem.find(x => x.nome.toLowerCase() === String(nome || '').trim().toLowerCase());
V.info = function (nome) { const p = acha(memoria(), nome); return p ? { nome: p.nome, fatos: p.fatos || [], falas: p.falas || [], visitas: p.visitas || 0, ultima: p.ultima || 0 } : null; };
V.lembra = function (nome, fato) {
  const mem = memoria(), p = acha(mem, nome); fato = String(fato || '').trim();
  if (!p || !fato) return false;
  p.fatos = (p.fatos || []).filter(f => f.t.toLowerCase() !== fato.toLowerCase()).concat([{ t: fato.slice(0, 140), q: Date.now() }]).slice(-20);
  guardaMemoria(mem); return true;
};
V.anotaFala = function (nome, texto) {
  const mem = memoria(), p = acha(mem, nome); texto = String(texto || '').trim();
  if (!p || texto.length < 4) return;
  p.falas = (p.falas || []).concat([{ t: texto.slice(0, 120), q: Date.now() }]).slice(-8);
  guardaMemoria(mem);
};
V.visita = function (nome) {   // devolve quando foi a visita anterior
  const mem = memoria(), p = acha(mem, nome); if (!p) return 0;
  const antes = p.ultima || 0; p.ultima = Date.now(); p.visitas = (p.visitas || 0) + 1; guardaMemoria(mem); return antes;
};
V.esquece = function (nome) {
  const mem = memoria(), n = mem.length;
  const resto = mem.filter(p => p.nome.toLowerCase() !== String(nome).toLowerCase());
  guardaMemoria(resto); return resto.length < n;
};

// foto da camera (sem espelhar) em JPEG base64, para mandar para a IA ver
V.foto = function (lado = 640, q = 0.8) {
  if (!V.ligada || !video || video.readyState < 2) return null;
  const vw = video.videoWidth, vh = video.videoHeight, k = Math.min(1, lado / Math.max(vw, vh));
  const c = document.createElement('canvas'); c.width = Math.round(vw * k); c.height = Math.round(vh * k);
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', q).split(',')[1];
};

function escolheAlvo() {
  const agora = Date.now();
  if (V.segueObj === 'caminha') {
    if (V.marca) { V.alvo = V.marca; V.ultVisto = agora; } else if (V.alvo && agora - V.ultVisto > 1500) V.alvo = null;
    return;
  }
  if (V.segueObj || V.trava) {   // seguindo uma coisa: quem diz onde ela esta e o rastreador de cores (todo quadro)
    if (R.ativo && R.ok) {
      const inv = window.cfg && cfg.camInv;
      V.alvo = { nome: R.nome || 'objeto', x: inv ? 1 - R.x : R.x, y: R.y, w: R.w, h: R.h, by: R.y - R.h / 2, rastreio: true };
      V.ultVisto = agora; V.semNinguemDesde = 0;
    } else if (V.alvo && agora - V.ultVisto > 1500) V.alvo = null;
    return;
  }
  if (V.seguindo && R.ativo && R.nome === 'person') {   // seguindo pessoa pelo rastreador (corpo, perna, costas...)
    if (R.ok) {
      const inv = window.cfg && cfg.camInv, x = inv ? 1 - R.x : R.x;
      const f = V.rostos.find(f => Math.abs(f.x - x) < Math.max(0.15, R.w / 2));   // rosto da mesma pessoa: mira o pescoco nele
      V.alvo = { x: f ? f.x : x, y: f ? f.y : R.y, w: R.w, h: R.h, by: R.y - R.h / 2, corpo: true, pessoa: true, rosto: !!f };
      V.ultVisto = agora; V.semNinguemDesde = 0;
    } else if (V.alvo && agora - V.ultVisto > 1500) V.alvo = null;
    return;
  }
  if (V.alvo && (V.alvo.nome || V.alvo.caminha)) V.alvo = null;
  if (!V.rostos.length) {
    const c = corpoAlvo();                       // sem rosto: segue pelo corpo (costas, pernas, meio corpo)
    if (c) { V.alvo = c; V.ultVisto = agora; V.semNinguemDesde = 0; return; }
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

V.corpos = [];
function corpoAlvo() {
  if (!V.corpos.length || Date.now() - (V.ultObjetos || 0) > 900) return null;
  let c;
  if (V.alvo) {
    c = V.corpos.reduce((a, b) => Math.abs(a.x - V.alvo.x) < Math.abs(b.x - V.alvo.x) ? a : b);
    if (Math.abs(c.x - V.alvo.x) > 0.35 && V.corpos.length > 1) c = null;
  }
  if (!c) c = V.corpos.reduce((a, b) => a.w * a.h > b.w * b.h ? a : b);
  // a cabeca mira um pouco abaixo do topo do corpo (onde fica o rosto)
  return { x: c.x, y: Math.min(0.6, c.by + c.h * 0.12), w: c.w, h: c.h, by: c.by, corpo: true, ref: c };
}

// previa pequena da camera, espelhada como um espelho, com os rostos marcados
function desenhaPrevia() {
  const W = pv.width, H = pv.height, inv = window.cfg && cfg.camInv;
  pg.save();
  pg.translate(W, 0); pg.scale(-1, 1);
  pg.drawImage(video, 0, 0, W, H);
  pg.restore();
  pg.font = 'bold 11px system-ui';
  for (const o of V.objetos) {
    const cxp = inv ? o.x : 1 - o.x, px = (cxp - o.w / 2) * W, py = o.by * H, eAlvo = o === V.alvo;
    pg.lineWidth = eAlvo ? 3 : 1.5; pg.strokeStyle = eAlvo ? (V.seguindo ? '#F87171' : '#FBBF24') : 'rgba(251,191,36,.8)';
    pg.strokeRect(px, py, o.w * W, o.h * H);
    pg.fillStyle = pg.strokeStyle; pg.fillText((eAlvo && V.seguindo ? 'SEGUINDO ' : '') + o.pt, px + 2, Math.max(10, py + 11));
  }
  if (V.alvo && V.alvo.corpo) {
    const c = V.alvo.ref, cxp = inv ? c.x : 1 - c.x, px = (cxp - c.w / 2) * W, py = c.by * H;
    pg.lineWidth = 3; pg.strokeStyle = V.seguindo ? '#F87171' : '#A78BFA'; pg.strokeRect(px, py, c.w * W, c.h * H);
    pg.fillStyle = pg.strokeStyle; pg.fillText(V.seguindo ? 'SEGUINDO (corpo)' : 'PESSOA (corpo)', px + 2, Math.max(10, py + 11));
  }
  for (const p of V.pessoas) if (p.nome && Date.now() - (V.ultPessoas || 0) < 3000) {
    const cxp = inv ? p.x : 1 - p.x; pg.fillStyle = '#A7F3D0'; pg.fillText(p.nome, (cxp - p.w / 2) * W, H - 4);
  }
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

// ------------------------------------------------------------ seguir com o tanque (pessoa ou coisa)
// Controle calmo, em estados:
//  - horizontal (esteiras): so comeca a virar quando o alvo sai do meio (histerese) e para quando volta ao meio;
//    velocidade em rampa (sem tranco) e com forca minima para as esteiras girarem de verdade
//  - vertical (pescoco): mantem o alvo na altura do meio, com zona morta
//  - distancia: anda/recua so quando precisa (sensor ou tamanho), parando com folga; recua se o objeto nao cabe
//  - um comando por vez para o tanque (nada de fila); parado, nao fica mandando comando
//  - perdeu: vai para o lado estimado, depois uma volta de 360 graus devagar ate achar; nao achou, avisa
let calib = { acc: 0, n: 0, ok: false }, exAnt = null;
let segueT = 0, cabV = 50, cabEnviada = -1, cabT = 0, tamRef = 0, ocupadoTq = false, xCmd = 0, yCmd = 0, ultZero = 0;
const trk = { x: 0.5, y: 0.45, vx: 0, vy: 0, w: 0, h: 0, t: 0, visto: 0, perdeuEm: 0, fase: '', lado: 1, vert: 0, avisou: false, buscaIni: 0, virando: false, indo: 0 };
V.rastreio = trk;
function comecaSeguir() {
  V.alvo = null; tamRef = 0; cabEnviada = -1; xCmd = yCmd = 0;
  Object.assign(trk, { t: 0, visto: 0, perdeuEm: 0, fase: '', vx: 0, vy: 0, avisou: false, virando: false, indo: 0 });
  V.seguindo = true; V.desde = Date.now();
  clearInterval(segueT); segueT = setInterval(passo, 100);
}
V.segue = async function (objeto) {
  if (!await V.liga()) throw new Error('não consegui ligar a câmera');
  if (V.seguindo && V.segueObj === (objeto || null) && !V.trava && Date.now() - V.desde < 5000) return true;   // ja pediram agora (voz + IA)
  R.esquece(); V.trava = false; V.segueObj = objeto || null;
  comecaSeguir(); calib = { acc: 0, n: 0, ok: false };
  return true;
};
// "segue esse objeto": trava no que esta sendo mostrado no meio da camera (o detector diz o que e, se souber)
V.segueEste = async function () {
  if (!await V.liga()) throw new Error('não consegui ligar a câmera');
  if (V.seguindo && V.trava && Date.now() - V.desde < 5000) return 'já estou seguindo';
  await new Promise(r => setTimeout(r, 150));
  const l = (Date.now() - (V.ultObjetos || 0) < 1500 ? V.objetos : []).filter(o => Math.abs(o.cx - 0.5) < 0.3 && Math.abs(o.cy - 0.5) < 0.35);
  let nome = null;
  if (l.length) {
    const b = l.reduce((a, c) => (c.w * c.h) / (1 + Math.abs(c.cx - 0.5) * 3) > (a.w * a.h) / (1 + Math.abs(a.cx - 0.5) * 3) ? c : a);
    R.aprende(video, b.cx, b.cy, b.w, b.h, b.nome); nome = b.pt;
  } else R.aprendeCentro(video);   // nao sei o nome: guardo a mancha de cor que se destaca no meio (nao o fundo)
  V.segueObj = null; V.trava = true;
  comecaSeguir(); calib = { acc: 0, n: 0, ok: false };
  return nome ? 'seguindo: ' + nome + ' (guardei as cores dele)' : 'seguindo o que está no meio da câmera (guardei as cores)';
};
V.para = function () {
  if (!V.seguindo) return;
  V.seguindo = false; V.segueObj = null; V.trava = false; R.esquece(); clearInterval(segueT); trk.fase = '';
  tankGet('/j?x=0&y=0').catch(() => {});
};
const lim = (v, a, b) => Math.max(a, Math.min(b, v));
const rampa = (atual, quer, passo) => atual + lim(quer - atual, -passo, passo);
function atualizaRastro(a) {
  if (V.ultVisto === trk.visto) return;
  const t = V.ultVisto, dt = trk.t ? Math.min(0.6, (t - trk.t) / 1000) : 0;
  if (!dt || t - trk.t > 900) Object.assign(trk, { x: a.x, y: a.y, vx: 0, vy: 0 });
  else {
    const px = trk.x + trk.vx * dt, py = trk.y + trk.vy * dt, rx = a.x - px, ry = a.y - py;
    trk.x = px + 0.55 * rx; trk.y = py + 0.55 * ry;
    trk.vx = lim(trk.vx * 0.8 + 0.3 * rx / dt, -1.5, 1.5); trk.vy = lim(trk.vy * 0.8 + 0.3 * ry / dt, -1.5, 1.5);
  }
  trk.w = a.w; trk.h = a.h || a.w; trk.t = t; trk.visto = t;
}
function nomeAlvo() { return V.segueObj === 'caminha' ? 'minha caminha' : V.segueObj ? 'o ' + (PT[V.segueObj] || V.segueObj) : V.trava ? (R.nome ? 'o ' + (PT[R.nome] || R.nome) : 'o objeto') : 'você'; }
function fala(txt) { if (window.bebe && (bebe.ativo || bebe.babaOn)) return; window.falaX ? falaX(txt) : window.balao && balao(txt); }
// confere cada passinho de giro pela odometria visual: se a imagem nao andou, as esteiras nao venceram o atrito
// (aumenta a forca); se andou para o lado errado varias vezes, o lado do giro esta trocado (corrige).
const giroV = { ini: 0, sinal: 0, acc0: 0, solto: 0, sem: 0, contra: 0, pro: 0 };
function vigiaGiro(agora, cfg) {
  const imu = window.mapa && mapa.imuOk && mapa.imuOk();   // giroscopio do tanque: mede o giro de verdade
  if (xCmd && !giroV.ini) { giroV.ini = agora; giroV.sinal = Math.sign(xCmd); giroV.acc0 = V.fluxoAcc; giroV.r0 = imu ? mapa.rumo() : null; giroV.solto = 0; return; }
  if (!giroV.ini) return;
  if (xCmd) { giroV.solto = 0; return; }
  if (!giroV.solto) { giroV.solto = agora; return; }
  if (agora - giroV.solto < 300) return;                        // espera a imagem assentar
  const mov = V.fluxoAcc - giroV.acc0, sinal = giroV.sinal; giroV.ini = 0;
  const graus = imu && giroV.r0 != null ? Math.abs(((mapa.rumo() - giroV.r0 + 540) % 360) - 180) : null;
  if (graus != null ? graus < 1.5 : Math.abs(mov) < 0.012) {
    if (++giroV.sem >= 2) { giroV.sem = 0; cfg.giroForca = Math.min(45, (cfg.giroForca || 0) + 4); window.salvaCfg && salvaCfg(); window.appLog && appLog('seguir: as esteiras não viraram; força do giro +' + cfg.giroForca); }
    return;
  }
  giroV.sem = 0;
  if (Math.abs(mov) < 0.012) return;                              // girou (giroscopio) mas a imagem quase nao andou: sem como saber o lado
  if (Math.sign(mov) === sinal) giroV.contra++; else { giroV.pro++; giroV.contra = Math.max(0, giroV.contra - 1); }
  if (giroV.contra >= 3 && !imu) { giroV.contra = giroV.pro = 0; cfg.giroInv = !cfg.giroInv; window.salvaCfg && salvaCfg(); window.appLog && appLog('seguir: a câmera viu que o giro estava ao contrário; corrigi'); }
  if ((graus != null ? graus > 25 : Math.abs(mov) > 0.3) && cfg.giroForca) { cfg.giroForca = Math.max(0, cfg.giroForca - 2); window.salvaCfg && salvaCfg(); }
}
V.giroV = giroV;
// calibracao explicita ("aprende a virar"): passinhos cada vez mais fortes ate a imagem andar; acha a forca minima e o lado
V.calibraGiro = async function () {
  if (!await V.liga()) return 'não consegui ligar a câmera';
  V.para(); const cfg = window.cfg, esp = ms => new Promise(r => setTimeout(r, ms));
  await esp(600);
  for (const s of [12, 18, 24, 30, 38, 46, 55, 65]) {
    const a0 = V.fluxoAcc, fim = Date.now() + 380, bruto = Math.round(s * (cfg.giroInv ? -1 : 1));
    while (Date.now() < fim) { await tankGet('/j?x=' + bruto + '&y=0').catch(() => {}); await esp(110); }
    await tankGet('/j?x=0&y=0').catch(() => {}); await esp(700);
    const mov = V.fluxoAcc - a0;
    if (Math.abs(mov) > 0.02) {
      const trocou = mov > 0;                                      // virou "para a direita" e a imagem foi para a direita: lado trocado
      if (trocou) cfg.giroInv = !cfg.giroInv;
      cfg.giroForca = Math.max(0, s - 14); window.salvaCfg && salvaCfg();
      const fim2 = Date.now() + 380;                               // volta para onde estava
      while (Date.now() < fim2) { await tankGet('/j?x=' + (-bruto) + '&y=0').catch(() => {}); await esp(110); }
      await tankGet('/j?x=0&y=0').catch(() => {});
      window.appLog && appLog('calibração do giro: força ' + s + ', lado ' + (trocou ? 'trocado (corrigi)' : 'certo') + ', imagem andou ' + (mov * 100).toFixed(0) + '%');
      return 'aprendi a virar: preciso de força ' + s + (trocou ? ' e o lado estava trocado (corrigi)' : '');
    }
  }
  return 'não vi a imagem andar nem com força 65: as esteiras não viraram (o PARAR está ligado, a bateria está fraca ou o chão prende muito)';
};
const passinho = (agora, periodo, liga) => (agora - trk.pulsoIni) % periodo < liga;
function passo() {
  if (ocupadoTq) return;
  if (V.quadroIdade() > 400) {                                   // sem quadro novo da camera: nao anda as cegas
    if (xCmd || yCmd) { xCmd = yCmd = 0; ocupadoTq = true; tankGet('/j?x=0&y=0').catch(() => {}).finally(() => { ocupadoTq = false; }); }
    return;
  }                                          // um comando por vez
  if (window.dirigindo && dirigindo()) return;                    // alguem esta dirigindo pelo controle
  const a = V.alvo, agora = Date.now(), cfg = window.cfg || {};
  let x = 0, y = 0, cabQuer = null;
  const distMin = V.segueObj === 'caminha' ? 12 : cfg.distMin || 40, velMax = cfg.velSegue || 55;
  const coisa = V.trava || (V.segueObj && V.segueObj !== 'caminha');
  const cabOn = cfg.camCabeca !== false;
  if (a && agora - V.ultVisto < 450) {
    atualizaRastro(a);
    if (trk.fase === 'busca' || trk.fase === 'procura' || trk.fase === 'perdido') {
      if (agora - trk.perdeuEm > 2500) { window.reage && reage('feliz', 1500); fala('Achei!'); }
    }
    trk.fase = 'segue'; trk.avisou = false;
    if (!xCmd && (Math.abs(trk.vx) > 0.8 || Math.abs(trk.vy) > 0.8)) V.bruscoEm = agora;   // o alvo deu um pulo (tanque parado)
    const lead = 0.2, ex = lim(trk.x + trk.vx * lead, 0, 1) - 0.5, ey = lim(trk.y + trk.vy * lead, 0, 1) - 0.45;
    // esteiras: histerese (comeca a virar fora de 0,14; para dentro de 0,05)
    if (!trk.virando && Math.abs(ex) > 0.14) trk.virando = true;
    else if (trk.virando && Math.abs(ex) < 0.05) trk.virando = false;
    // vira em passinhos: gira um pouco e para para a camera ver de novo (nada de girar sem olhar)
    const dinamico = cfg.seguirDinamico !== false && !(window.bebe && bebe.babaOn);   // pessoas e coisas: curva continua, proporcional (a baba fica calma, para perceber movimento brusco)
    if (dinamico) {   // seguir dinamico: curva proporcional e continua (sem parar para olhar), mais forte quanto mais longe do meio
      trk.virando = Math.abs(ex) > 0.06;
      x = trk.virando ? Math.sign(ex) * Math.min(48, 12 + (Math.abs(ex) - 0.06) * 90) : 0;
    } else if (trk.virando) { if (!trk.pulsoIni) trk.pulsoIni = agora; x = passinho(agora, 650, Math.abs(ex) > 0.3 ? 300 : 220) ? Math.sign(ex) * Math.min(30, 14 + (Math.abs(ex) - 0.04) * 40) : 0; }
    else trk.pulsoIni = 0;
    exAnt = ex;
    // pescoco: zona morta e passo proporcional
    if (cabOn) {   // cabeca sempre ativa: o pescoco deixa o alvo na altura do meio (dentro dos limites calibrados)
      const vy = trk.vy || 0;
      if (Math.abs(ey) > (dinamico ? 0.04 : 0.07)) cabV = lim(cabV - (ey + vy * 0.15) * (dinamico ? 32 : 20), 0, 100);
      if (dinamico && V.soBaixo && Date.now() - V.ultPartes < 1500 && !a.rosto) cabV = lim(cabV + 4, 0, 100);   // so ve pernas/pes: levanta a cabeca para achar o rosto
      cabQuer = cabV;
    }
    // distancia (com folga para nao ficar indo e voltando)
    let quer = 0;
    if (V.sensorOk && V.dist > 0 && V.dist < 200 && Math.abs(ex) < 0.2 && !(dinamico && coisa)) {   // coisa no dinamico: distancia pelo tamanho (o sensor so freia)
      const d = V.dist;
      if (d < distMin - 10) quer = -1; else if (d > distMin + 25) quer = 1; else if (trk.indo === 1 && d > distMin + 8) quer = 1;
      if (quer === 1) y = Math.min(1, (d - distMin) / 60 + 0.25) * velMax;
      if (dinamico && d > distMin + 8) { quer = 1; y = Math.min(1, (d - distMin) / 90 + 0.2) * velMax * 1.15; }   // dinamico: acompanha o passo da pessoa
    } else if (a.caminha) {
      if (a.area < 0.25) { quer = 1; y = Math.min(1, (0.25 - a.area) * 6 + 0.3) * velMax * 0.7; }
    } else {
      const tam = coisa ? Math.max(a.w, a.h || 0) : a.corpo ? a.h : a.w;
      const longe = window.bebe && bebe.babaOn;
      if (dinamico && coisa) {   // coisa: distancia pelo tamanho na imagem, velocidade proporcional (cresce = perto, diminui = longe)
        if (!tamRef) tamRef = lim(tam, 0.12, 0.45);
        const r = tam / tamRef;
        if (r > 1.35 || (a.h || 0) > 0.85) { quer = -1; y = -Math.min(35, 15 + (r - 1.35) * 40); }
        else if (r < 0.85) { quer = 1; y = Math.min(1, (1 - r) * 2.2 + 0.25) * velMax; }
        else if (trk.indo === 1 && r < 0.95) { quer = 1; y = 0.25 * velMax; }
      } else {                       // baba: fica mais longe (alvo menor na imagem)
      if (!tamRef) tamRef = coisa ? lim(tam, 0.12, 0.45) : a.corpo ? (longe ? 0.5 : 0.8) : (longe ? 0.12 : 0.22);
      const r = tam / tamRef;
      if (r > 1.5 || (a.h || 0) > 0.85) quer = -1; else if (r < 0.65) quer = 1; else if (trk.indo === 1 && r < 0.9) quer = 1; else if (trk.indo === -1 && r > 1.2) quer = -1;
      if (quer === 1) y = Math.min(1, (1 - r) * 1.5 + 0.35) * velMax;
      }
    }
    if (quer === -1 && y >= 0) y = -30;
    // pescoco no limite e o alvo escapando: recua para caber na camera
    if (cabOn && ((cabV >= 99 && ey < -0.12) || (cabV <= 1 && ey > 0.15)) && y >= 0) { y = -28; quer = -1; }
    trk.indo = quer;
    if (dinamico && V.soBaixo && Date.now() - V.ultPartes < 1500 && y > 0) y = Math.min(y, velMax * 0.3);   // so as pernas: esta pertinho
    if (Math.abs(ex) > (dinamico ? 0.38 : 0.3)) y = Math.min(y, 0);  // quase saindo pelo lado: so gira
    else if (dinamico) y *= 1 - Math.min(0.6, Math.abs(ex));         // dinamico: anda e vira junto (arco), mais devagar na curva
    else if (Math.abs(x) > 35) y *= 0.5;
    if (V.dist > 0 && V.dist < distMin && y > 0) y = 0;               // nunca avanca dentro da distancia minima
  } else if (trk.visto) {
    if (trk.fase === 'segue') {
      trk.fase = 'procura'; trk.perdeuEm = agora; trk.virando = false; exAnt = null; trk.pulsoIni = 0;
      const fx = trk.x + trk.vx * 0.5, fy = trk.y + trk.vy * 0.5;
      trk.lado = Math.abs(fx - 0.5) > 0.12 ? Math.sign(fx - 0.5) : (Math.sign(trk.vx) || 1);
      trk.vert = fy < 0.15 ? 1 : fy > 0.85 ? -1 : 0;
      window.appLog && appLog('seguir: perdi o alvo; deve ter ido para a ' + (trk.lado > 0 ? 'direita' : 'esquerda') + (trk.vert > 0 ? ' e para cima' : trk.vert < 0 ? ' e para baixo' : ''));
    }
    const t = agora - trk.perdeuEm;
    if (trk.fase === 'procura') {
      if (t < 300) { /* espera um instante: pode ter sido so um quadro ruim */ }
      else if (t < 1700) {
        if (!trk.pulsoIni) trk.pulsoIni = agora;
        x = passinho(agora, 1100, 250) ? trk.lado * 18 : 0;       // passinho para o lado estimado e espera a camera
        if (trk.vert && cabOn) { cabV = lim(cabV + trk.vert * 3, 0, 100); cabQuer = cabV; }
        if (trk.w > 0.5) y = -20;
      } else { trk.fase = 'busca'; trk.buscaIni = agora; trk.pulsoIni = 0; trk.girou = 0; trk.rumoAnt = null; trk.trocou = false; trk.invBusca = !!cfg.giroInv; trk.trocaIni = agora; trk.girouTroca = 0; window.reage && reage('curioso', 2500, false); window.ficaCurioso && ficaCurioso(6000); }
    }
    if (trk.fase === 'busca') {
      const b = agora - trk.buscaIni, rb = window.rumoBussola ? rumoBussola() : null;
      if (rb != null) { if (trk.rumoAnt != null) trk.girou += Math.abs(((rb - trk.rumoAnt + 540) % 360) - 180); trk.rumoAnt = rb; }
      if (trk.invBusca !== !!cfg.giroInv) { trk.invBusca = !!cfg.giroInv; trk.trocou = false; trk.trocaIni = agora; trk.girouTroca = trk.girou; }   // o lado do giro foi corrigido: recomeca a conta
      if (!trk.trocou && (rb != null ? trk.girou - trk.girouTroca >= 70 : agora - trk.trocaIni > 12000)) {   // chute errado? volta e procura do outro lado
        trk.trocou = true; trk.lado = -trk.lado; trk.girou = -70;
        window.appLog && appLog('seguir: não está para esse lado; procuro do outro');
      }
      const deuVolta = rb != null ? trk.girou >= 350 : b > 67000;
      if (!deuVolta && b < 75000) {
        if (!trk.pulsoIni) trk.pulsoIni = agora;
        x = (window.bebe && bebe.babaOn) ? 0 : passinho(agora, 1500, 220) ? trk.lado * 14 : 0;   // volta inteira em passinhos com pausa para olhar; na baba so olha
        if (cabOn) { cabV = trk.vert > 0 ? 68 : trk.vert < 0 ? 35 : 52; cabQuer = cabV; }
      } else if (!trk.avisou) {
        trk.avisou = true; trk.fase = 'perdido';
        window.reage && reage('triste', 2000);
        fala(coisa ? 'Dei uma volta e não achei ' + nomeAlvo() + '. Me mostra onde está?' : 'Dei uma volta e não te achei. Cadê você?');
      }
    }
  }
  // rampa: muda a velocidade aos poucos (sem tranco); parar e na hora
  const passoR = cfg.seguirDinamico !== false && !(window.bebe && bebe.babaOn) ? 10 : 6;
  xCmd = x === 0 ? 0 : (Math.sign(x) !== Math.sign(xCmd) ? x * 0.7 : rampa(xCmd, x, passoR)); yCmd = y === 0 ? 0 : rampa(yCmd, y, passoR);   // muda a velocidade aos poucos
  vigiaGiro(agora, cfg);
  const parado = !xCmd && !yCmd;
  if ((trk.fase === 'procura' || trk.fase === 'busca') && window.tqOlharBusca) setTimeout(() => tqOlharBusca(trk.lado, trk.vert), 0);
  if (parado && agora - ultZero < 500) { mandaCab(cabQuer, agora); return; }   // parado: nao fica mandando comando
  if (parado) ultZero = agora; else ultZero = 0;
  const forca = cfg.giroForca || 0, xEnv = xCmd ? Math.sign(xCmd) * Math.min(70, Math.abs(xCmd) + forca) : 0;
  ocupadoTq = true;
  tankGet('/j?x=' + Math.round(xEnv * (cfg.giroInv ? -1 : 1)) + '&y=' + Math.round(yCmd)).then(j => {
    if (j && typeof j === 'object') { V.dist = j.d; V.sensorOk = !!j.s; if (j.p) { V.para(); window.balao && balao('O PARAR está ligado'); } }
  }).catch(() => {}).finally(() => { ocupadoTq = false; mandaCab(cabQuer, Date.now()); });
}
function mandaCab(cabQuer, agora) {
  if (cabQuer === null || Math.abs(cabQuer - cabEnviada) < 2 || agora - cabT < 200) return;
  cabEnviada = cabQuer; cabT = agora; tankGet('/cab?v=' + Math.round(cabQuer)).catch(() => {});
}
window.FRASES_JOGOS = (window.FRASES_JOGOS || []).concat(['Achei!', 'Dei uma volta e não te achei. Cadê você?']);

// cor do que esta no meio da camera ("que cor e essa?")
const NOMES_COR = [[0, 'vermelho'], [22, 'laranja'], [48, 'amarelo'], [75, 'verde-claro'], [130, 'verde'], [180, 'azul-claro'], [220, 'azul'], [270, 'roxo'], [315, 'rosa'], [345, 'vermelho']];
V.corCentro = function () {
  if (!V.ligada || !video || video.readyState < 2) return null;
  const c = document.createElement('canvas'); c.width = 24; c.height = 24;
  const g = c.getContext('2d', { willReadFrequently: true });
  const vw = video.videoWidth, vh = video.videoHeight, l = Math.min(vw, vh) * 0.25;
  g.drawImage(video, (vw - l) / 2, (vh - l) / 2, l, l, 0, 0, 24, 24);
  const d = g.getImageData(0, 0, 24, 24).data;
  let r = 0, gg = 0, b = 0, n = d.length / 4;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
  r /= n; gg /= n; b /= n;
  const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), cc = mx - mn, lum = (mx + mn) / 2;
  if (cc < 22) return lum > 200 ? 'branco' : lum < 55 ? 'preto' : 'cinza';
  let h = mx === r ? 60 * (((gg - b) / cc) % 6) : mx === gg ? 60 * ((b - r) / cc + 2) : 60 * ((r - gg) / cc + 4);
  if (h < 0) h += 360;
  if (h > 15 && h < 45 && lum < 110) return 'marrom';
  let nome = 'vermelho'; for (const [ang, nm] of NOMES_COR) if (h >= ang) nome = nm;
  return nome;
};
// descricao para a IA
V.descreve = function () {
  if (!V.ligada) return 'câmera desligada';
  const n = V.rostos.length;
  const lado = f => f.x < 0.38 ? 'à minha esquerda' : f.x > 0.62 ? 'à minha direita' : 'bem na minha frente';
  const perto = f => f.w > 0.35 ? 'bem perto' : f.w > 0.18 ? 'perto' : 'longe';
  let t;
  const nc = Date.now() - (V.ultObjetos || 0) < 2000 ? V.corpos.length : 0;
  if (!n) t = 'não estou vendo nenhum rosto agora' + (nc ? ', mas vejo ' + nc + (nc === 1 ? ' pessoa' : ' pessoas') + ' pelo corpo (de costas ou só uma parte)' : '') + (V.seguindo && !V.segueObj ? (V.alvo && V.alvo.corpo ? ' (estou seguindo pelo corpo)' : ' (estou procurando a pessoa que eu seguia)') : '') + '.';
  else {
    const recentes = Date.now() - (V.ultPessoas || 0) < 3000 ? V.pessoas : [];
    const nomes = recentes.filter(p => p.nome).map(p => p.nome), novos = recentes.filter(p => !p.nome).length;
    t = 'vejo ' + n + (n === 1 ? ' rosto: ' : ' rostos: ') + V.rostos.map(f => lado(f) + ', ' + perto(f)).join('; ') + '.';
    if (nomes.length) t += ' Reconheço: ' + nomes.join(', ') + '.';
    if (novos) t += ' ' + novos + (novos === 1 ? ' pessoa que não conheço' : ' pessoas que não conheço') + ' (pergunte o nome e use self.pessoas.memoria para aprender).';
    if (recentes.some(p => p.feliz > 0.7)) t += ' Alguém está sorrindo.';
  }
  if (V.quadroIdade() > 3000) t += ' (A câmera parou de mandar imagem nova; estou reabrindo.)';
  if (V.objetos.length && Date.now() - (V.ultObjetos || 0) < 2500) t += ' Coisas que reconheço: ' + V.objetos.map(o => o.pt + ' ' + lado(o)).join('; ') + '.';
  if (V.partes.length && Date.now() - V.ultPartes < 2000) t += ' Partes do corpo que vejo: ' + V.partes.join(', ') + '.';
  if (V.seguindo) t += V.segueObj ? ' Estou seguindo: ' + (PT[V.segueObj] || V.segueObj) + '.' : ' Estou seguindo a pessoa.';
  const cor = V.corCentro(); if (cor) t += ' A cor do que está bem no meio da câmera é ' + cor + '.';
  if (V.sensorOk && V.dist > 0) t += ' Sensor de distância: ' + Math.round(V.dist) + ' cm.';
  return t;
};

window.dispatchEvent(new Event('visao-pronta'));
