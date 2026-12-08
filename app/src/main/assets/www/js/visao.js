// VISAO: a camera da frente do celular, sempre ligada. Tudo e analisado no proprio celular:
// rostos (MediaPipe), coisas (MediaPipe, 80 tipos), corpo (MediaPipe Pose, so quando precisa) e quem e quem (face-api).
// Coordenadas sempre do ponto de vista do robo: x 0 = esquerda dele, 1 = direita; y 0 = em cima.
import { FaceDetector, ObjectDetector, PoseLandmarker, FilesetResolver } from '../mp/vision_bundle.mjs';
import { cfg, log, avisa, espera } from './nucleo.js';
import { memoria } from './memoria.js';

export const visao = { ligada: false, cena: { t: 0, rostos: [], objetos: [], pose: null }, querPose: 0 };
let video, detRosto, detCoisas, detPose, faceapi = null, quadro = 0, ultReconhece = 0, simuladaAte = 0;

/** cena vinda de fora (testes no tanque virtual): a camera de verdade fica em segundo plano por ms */
export function injeta(cena, ms = 500) {
  simuladaAte = Date.now() + ms;
  visao.cena = Object.assign({ t: Date.now(), rostos: [], objetos: [], pose: null }, cena, { t: Date.now() });
  avisa('visao:cena', visao.cena);
}

const NOMES = { person: 'pessoa', bicycle: 'bicicleta', car: 'carro', motorcycle: 'moto', airplane: 'avião', bus: 'ônibus', train: 'trem', truck: 'caminhão',
  boat: 'barco', 'traffic light': 'semáforo', 'fire hydrant': 'hidrante', 'stop sign': 'placa de pare', 'parking meter': 'parquímetro', bench: 'banco',
  bird: 'passarinho', cat: 'gato', dog: 'cachorro', horse: 'cavalo', sheep: 'ovelha', cow: 'vaca', elephant: 'elefante', bear: 'urso', zebra: 'zebra',
  giraffe: 'girafa', backpack: 'mochila', umbrella: 'guarda-chuva', handbag: 'bolsa', tie: 'gravata', suitcase: 'mala', frisbee: 'frisbee', skis: 'esqui',
  snowboard: 'snowboard', 'sports ball': 'bola', kite: 'pipa', 'baseball bat': 'taco', 'baseball glove': 'luva', skateboard: 'skate', surfboard: 'prancha',
  'tennis racket': 'raquete', bottle: 'garrafa', 'wine glass': 'taça', cup: 'copo', fork: 'garfo', knife: 'faca', spoon: 'colher', bowl: 'tigela',
  banana: 'banana', apple: 'maçã', sandwich: 'sanduíche', orange: 'laranja', broccoli: 'brócolis', carrot: 'cenoura', 'hot dog': 'cachorro-quente',
  pizza: 'pizza', donut: 'rosquinha', cake: 'bolo', chair: 'cadeira', couch: 'sofá', 'potted plant': 'planta', bed: 'cama', 'dining table': 'mesa',
  toilet: 'vaso sanitário', tv: 'televisão', laptop: 'notebook', mouse: 'mouse', remote: 'controle remoto', keyboard: 'teclado', 'cell phone': 'celular',
  microwave: 'micro-ondas', oven: 'forno', toaster: 'torradeira', sink: 'pia', refrigerator: 'geladeira', book: 'livro', clock: 'relógio', vase: 'vaso',
  scissors: 'tesoura', 'teddy bear': 'ursinho', 'hair drier': 'secador', toothbrush: 'escova de dentes' };
export const nomeDaCoisa = rotulo => NOMES[rotulo] || rotulo;
export const coisasConhecidas = () => Object.values(NOMES);

const espelha = x => cfg.camEspelho ? 1 - x : x;

export async function liga() {
  if (visao.ligada) return true;
  try {
    video = document.createElement('video');
    video.muted = true; video.playsInline = true;
    video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 15 } }, audio: false });
    await video.play();
    const fs = await FilesetResolver.forVisionTasks(new URL('mp/wasm', location.href).href);
    const modelo = (arq, d) => ({ modelAssetPath: new URL('mp/' + arq, location.href).href, delegate: d });
    detRosto = await FaceDetector.createFromOptions(fs, { baseOptions: modelo('face.tflite', 'GPU'), runningMode: 'VIDEO', minDetectionConfidence: 0.6 })
      .catch(() => FaceDetector.createFromOptions(fs, { baseOptions: modelo('face.tflite', 'CPU'), runningMode: 'VIDEO', minDetectionConfidence: 0.6 }));
    detCoisas = await ObjectDetector.createFromOptions(fs, { baseOptions: modelo('objetos.tflite', 'CPU'), runningMode: 'VIDEO', scoreThreshold: 0.45, maxResults: 8 });
    PoseLandmarker.createFromOptions(fs, { baseOptions: modelo('pose.task', 'GPU'), runningMode: 'VIDEO', numPoses: 1 })
      .catch(() => PoseLandmarker.createFromOptions(fs, { baseOptions: modelo('pose.task', 'CPU'), runningMode: 'VIDEO', numPoses: 1 }))
      .then(p => { detPose = p; }).catch(e => log('pose indisponível:', e.message || e));
    carregaReconhecimento();
    visao.ligada = true;
    log('câmera ligada');
    laco();
    return true;
  } catch (e) {
    log('câmera não ligou:', e.message || e);
    return false;
  }
}

async function carregaReconhecimento() {
  try {
    const m = await import('../fa/face-api.esm.js');
    const base = new URL('fa/', location.href).href;
    await m.nets.tinyFaceDetector.loadFromUri(base);
    await m.nets.faceLandmark68TinyNet.loadFromUri(base);
    await m.nets.faceRecognitionNet.loadFromUri(base);
    faceapi = m;
    log('reconhecimento de rostos pronto');
  } catch (e) { log('reconhecimento indisponível:', e.message || e); }
}

async function laco() {
  let ultimo = -1;
  while (visao.ligada) {
    await espera(110);   // ~8 quadros/s: sobra celular para o resto
    if (Date.now() < simuladaAte) continue;
    if (video.readyState < 2 || video.currentTime === ultimo) continue;
    ultimo = video.currentTime;
    const t = performance.now(), W = video.videoWidth, H = video.videoHeight, c = visao.cena, novo = { t: Date.now(), rostos: c.rostos, objetos: c.objetos, pose: c.pose };
    quadro++;
    try {
      const r = detRosto.detectForVideo(video, t);
      novo.rostos = (r.detections || []).map(d => {
        const b = d.boundingBox, x = espelha((b.originX + b.width / 2) / W);
        return { x, y: (b.originY + b.height / 2) / H, w: b.width / W, h: b.height / H, caixa: b, nome: '' };
      }).sort((a, b) => b.w - a.w);
      // quem e: mantem o nome do rosto que estava quase no mesmo lugar
      for (const f of novo.rostos) { const ant = c.rostos.find(o => Math.abs(o.x - f.x) < 0.1 && Math.abs(o.y - f.y) < 0.1); if (ant) f.nome = ant.nome; }
    } catch (e) { }
    if (quadro % 3 === 0) {
      try {
        const o = detCoisas.detectForVideo(video, t + 0.5);
        novo.objetos = (o.detections || []).map(d => {
          const b = d.boundingBox, cat = d.categories[0];
          return { rotulo: cat.categoryName, nome: nomeDaCoisa(cat.categoryName), score: cat.score, x: espelha((b.originX + b.width / 2) / W), y: (b.originY + b.height / 2) / H, w: b.width / W, h: b.height / H };
        });
      } catch (e) { }
    }
    if (detPose && (visao.querPose > 0 || quadro % 8 === 0)) {
      try {
        const p = detPose.detectForVideo(video, t + 1);
        const l = p.landmarks && p.landmarks[0];
        novo.pose = l ? partesDoCorpo(l) : null;
      } catch (e) { }
    }
    visao.cena = novo;
    avisa('visao:cena', novo);
    if (faceapi && novo.rostos.length && Date.now() - ultReconhece > 1500) { ultReconhece = Date.now(); reconhece(novo.rostos[0]); }
  }
}

// partes do corpo (MediaPipe Pose, 33 pontos) no ponto de vista do robo
function partesDoCorpo(l) {
  const P = i => l[i] && l[i].visibility > 0.5 ? { x: espelha(l[i].x), y: l[i].y } : null;
  const meio = (a, b) => a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a || b;
  const ombros = meio(P(11), P(12)), quadril = meio(P(23), P(24));
  // "mao direita" da pessoa: no robo aparece a esquerda (ela esta de frente)
  return { rosto: P(0), maoDireita: P(16), maoEsquerda: P(15), ombros, quadril, pes: meio(P(27), P(28)), corpo: meio(ombros, quadril),
    bracoLevantado: (P(15) && P(11) && P(15).y < P(11).y - 0.05) || (P(16) && P(12) && P(16).y < P(12).y - 0.05) };
}

// ------------------------------------------------------------------ quem e quem
function recorte(f, escala = 1.8) {
  const b = f.caixa, W = video.videoWidth, H = video.videoHeight;
  const lado = Math.min(Math.max(b.width, b.height) * escala, W, H);
  const cx = b.originX + b.width / 2, cy = b.originY + b.height / 2;
  const c = document.createElement('canvas'); c.width = c.height = 160;
  c.getContext('2d').drawImage(video, Math.max(0, cx - lado / 2), Math.max(0, cy - lado / 2), lado, lado, 0, 0, 160, 160);
  return c;
}
async function descritor(f) {
  const d = await faceapi.detectSingleFace(recorte(f), new faceapi.TinyFaceDetectorOptions({ inputSize: 160, scoreThreshold: 0.4 })).withFaceLandmarks(true).withFaceDescriptor();
  return d ? Array.from(d.descriptor) : null;
}
async function reconhece(f) {
  try {
    const d = await descritor(f);
    if (!d) return;
    const quem = memoria.quemTemRosto(d);
    const nomeAntes = f.nome;
    for (const r of visao.cena.rostos) if (Math.abs(r.x - f.x) < 0.12) r.nome = quem || '';
    if (quem && quem !== nomeAntes) avisa('visao:reconheceu', quem);
  } catch (e) { }
}
/** grava o rosto de quem esta na frente: junta 5 amostras em uns 4 s */
export async function aprendeRosto(nome) {
  if (!faceapi) throw new Error('o reconhecimento de rostos ainda está carregando');
  const amostras = [];
  for (let i = 0; i < 20 && amostras.length < 5; i++) {
    const f = visao.cena.rostos[0];
    if (f) { const d = await descritor(f); if (d) amostras.push(d); }
    await espera(300);
  }
  if (amostras.length < 2) throw new Error('não consegui ver o rosto direito; fique de frente para mim, perto');
  memoria.guardaRosto(nome, amostras);
  for (const r of visao.cena.rostos) r.nome = nome;
  return amostras.length;
}

// ------------------------------------------------------------------ fotos e descricao
/** foto do quadro de agora (sem espelhar) em JPEG base64 */
export function foto(largura = 640, qualidade = 0.8) {
  if (!visao.ligada || video.readyState < 2) return '';
  const c = document.createElement('canvas'), k = largura / video.videoWidth;
  c.width = largura; c.height = Math.round(video.videoHeight * k);
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', qualidade).split(',')[1];
}
export function descreve() {
  const c = visao.cena, partes = [];
  if (Date.now() - c.t > 3000) return 'a câmera não está vendo nada agora';
  const nomes = c.rostos.map(r => r.nome).filter(Boolean);
  if (c.rostos.length) partes.push(c.rostos.length === 1 ? (nomes[0] ? 'o rosto de ' + nomes[0] : 'um rosto') : c.rostos.length + ' rostos' + (nomes.length ? ' (' + nomes.join(', ') + ')' : ''));
  const coisas = [...new Set(c.objetos.filter(o => o.rotulo !== 'person').map(o => o.nome))];
  if (coisas.length) partes.push(coisas.join(', '));
  if (!partes.length) return 'não vejo ninguém nem nada que eu conheça';
  return 'vejo ' + partes.join('; ') + (c.pose && c.pose.bracoLevantado ? '; alguém com o braço levantado' : '');
}
