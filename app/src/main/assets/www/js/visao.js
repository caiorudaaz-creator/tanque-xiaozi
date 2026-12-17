// VISAO: a camera da frente do celular, sempre ligada. Tudo e analisado no proprio celular:
// rostos (MediaPipe), coisas (MediaPipe, 80 tipos), corpo (MediaPipe Pose, so quando precisa) e quem e quem (face-api).
// Coordenadas sempre do ponto de vista do robo: x 0 = esquerda dele, 1 = direita; y 0 = em cima.
import { R } from './rastreio.js';
import { FaceDetector, ObjectDetector, PoseLandmarker, ImageEmbedder, GestureRecognizer, FilesetResolver } from '../mp/vision_bundle.mjs';
import { cfg, log, avisa, espera, simples } from './nucleo.js';
import { memoria } from './memoria.js';

export const visao = { ligada: false, cena: { t: 0, rostos: [], objetos: [], pose: null, alvo: null }, querPose: 0, querCoisa: 0, procurando: '' };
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
export const nomeDaCoisa = rotulo => NOMES[rotulo] || String(rotulo).replace(/^@/, '');
export const coisasConhecidas = () => Object.values(NOMES);
// jeitos de falar que o detector entende (bolinha = bola...)
const APELIDOS = { bolinha: 'sports ball', 'bola de futebol': 'sports ball', bola: 'sports ball', gatinho: 'cat', gata: 'cat', cao: 'dog', cachorrinho: 'dog', cachorra: 'dog',
  cadela: 'dog', cadelinha: 'dog', ursinho: 'teddy bear', urso: 'teddy bear', pelucia: 'teddy bear', 'bicho de pelucia': 'teddy bear', telefone: 'cell phone',
  carrinho: 'car', controle: 'remote', passaro: 'bird', garrafinha: 'bottle', copinho: 'cup', caneca: 'cup', tv: 'tv', televisao: 'tv', computador: 'laptop',
  vasinho: 'potted plant', plantinha: 'potted plant', livrinho: 'book', mochilinha: 'backpack' };
/** o rotulo do detector para o que foi dito ("a bolinha" -> sports ball), ou '' se a camera nao conhece */
export function rotuloDe(texto) {
  const ensinada = memoria.coisa(simples(texto).replace(/^(a |o |os |as |aquela |aquele |essa |esse )+/, ''));
  if (ensinada) return '@' + ensinada.nome;   // coisa que me ensinaram tem preferencia ("segue a minha caneca")
  const t = simples(texto).replace(/^(a |o |os |as |minha |meu |aquela |aquele |essa |esse )+/, '').replace(/\s+(azul|vermelh[oa]|verde|amarel[oa]|branc[oa]|pret[oa]|rosa|grande|pequen[oa])$/, '');
  if (APELIDOS[t]) return APELIDOS[t];
  for (const k in NOMES) if (simples(NOMES[k]) === t || k === t) return k;
  for (const k in NOMES) { const n = simples(NOMES[k]); if (t.length > 2 && (n.startsWith(t) || t.startsWith(n))) return k; }
  return '';
}
// alvo travado para seguir: o rastreador de cores acompanha em todo quadro; o detector confirma
let alvoRotulo = '';
export function travaAlvo(rotulo) { alvoRotulo = rotulo || ''; R.esquece(); visao.cena.alvo = null; }
export function travaCentro() { alvoRotulo = ''; if (video && video.readyState >= 2 && Date.now() >= simuladaAte) { R.aprendeCentro(video); return true; } return false; }
/** marca o alvo tocando na imagem (pagina do outro celular): x, y na imagem crua (como na foto) */
export function travaPonto(x, y) {
  if (!video || video.readyState < 2) return false;
  alvoRotulo = '';
  const vx = espelha(x), caixa = visao.cena.objetos.filter(o => o.rotulo === 'person' && Math.abs(o.x - vx) < o.w / 2 && Math.abs(o.y - y) < o.h / 2).sort((a, b) => a.w - b.w)[0];
  if (caixa) R.aprende(video, espelha(caixa.x), caixa.y, caixa.w, caixa.h, 'person');
  else R.aprendeCentro(video, x, y);
  return true;
}
export function soltaAlvo() { alvoRotulo = ''; R.esquece(); visao.cena.alvo = null; }

export const espelha = x => cfg.camEspelho ? 1 - x : x;
export const simulada = () => Date.now() < simuladaAte;

let ligando = false, ultTentativa = 0;
export async function liga() {
  if (visao.ligada || ligando) return visao.ligada;
  ligando = true; ultTentativa = Date.now();
  try {
    if (video) video.remove();
    video = document.createElement('video');
    video.muted = true; video.playsInline = true;
    video.srcObject = await navigator.mediaDevices.getUserMedia(PEDE_CAM);
    // o video fica NA pagina (quase invisivel): fora da pagina o Android para de atualizar os quadros
    // (so o primeiro aparecia, e "o que voce esta vendo" dizia sempre a mesma coisa)
    video.style.cssText = 'position:fixed;left:0;top:0;width:4px;height:3px;opacity:0.02;pointer-events:none;z-index:0';
    document.body.appendChild(video);
    seguraQuadros(video);
    vigiaTrilha();
    await video.play();
    ultQuadroEm = Date.now();
    const fs = fsVisao = await FilesetResolver.forVisionTasks(new URL('mp/wasm', location.href).href);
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
    try { if (video && video.srcObject) video.srcObject.getTracks().forEach(t => t.stop()); } catch (er) { }
    return false;
  } finally { ligando = false; }
}

// quadros de verdade: requestVideoFrameCallback avisa cada quadro novo que a camera entrega
// (o relogio do video anda mesmo com a camera travada, entao nao serve para saber se a imagem mudou)
const PEDE_CAM = { video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 30, max: 30 } }, audio: false };
const TEM_RVFC = typeof HTMLVideoElement !== 'undefined' && 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
let nReal = 0, ultQuadroEm = 0, reabrindo = null;
function seguraQuadros(v) {
  if (!TEM_RVFC) return;
  const cb = () => { nReal++; ultQuadroEm = Date.now(); v.requestVideoFrameCallback(cb); };
  v.requestVideoFrameCallback(cb);
}
/** camera travada (o Android as vezes para de mandar quadros): reabre so o video, sem recarregar os modelos */
export function reabre() {
  if (reabrindo || !visao.ligada) return reabrindo || Promise.resolve(false);
  reabrindo = (async () => {
    log('câmera sem quadro novo: reabrindo');
    try { if (video.srcObject) video.srcObject.getTracks().forEach(t => t.stop()); } catch (e) { }
    try {
      video.srcObject = await navigator.mediaDevices.getUserMedia(PEDE_CAM);
      vigiaTrilha();
      await video.play(); ultQuadroEm = Date.now(); visao.reaberturas = (visao.reaberturas || 0) + 1;
      return true;
    } catch (e) { log('não consegui reabrir a câmera:', e.message || e); return false; }
    finally { reabrindo = null; }
  })();
  return reabrindo;
}
// a camera acabou (outro app usou, o Android tirou): reabre sozinho
function vigiaTrilha() {
  try { for (const t of video.srcObject.getVideoTracks()) t.onended = () => { log('câmera fechada pelo sistema'); setTimeout(reabre, 500); }; } catch (e) { }
}
// voltou para o app (depois do Spotify, por exemplo): confere a camera
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !visao.ligada || !video) return;
  const viva = video.srcObject && video.srcObject.getVideoTracks().some(t => t.readyState === 'live');
  if (!viva) reabre(); else if (video.paused) video.play().catch(() => { });
});
setInterval(() => {
  if (!visao.ligada) { if (!ligando && Date.now() - ultTentativa > 10000) liga(); return; }   // camera sempre ligada: tenta de novo
  if (!video || Date.now() < simuladaAte) return;
  if (video.paused) video.play().catch(() => { });                  // o sistema pausou o video: volta a tocar
  if (TEM_RVFC && ultQuadroEm && Date.now() - ultQuadroEm > 3000) reabre();
}, 1000);
/** foto garantidamente nova: espera um quadro novo da camera (reabre se travou) */
export async function fotoNova(largura = 640, qualidade = 0.85) {
  if (!visao.ligada || !video) return '';
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const marca = () => TEM_RVFC ? nReal : video.currentTime;
    const t = marca(), ini = Date.now();
    while (Date.now() - ini < 1500 && marca() === t) await espera(50);
    if (marca() !== t) return foto(largura, qualidade);
    await reabre();
  }
  return '';
}
export const quadroIdade = () => ultQuadroEm ? Date.now() - ultQuadroEm : 1e9;

// ------------------------------------------------------------------ coisas que ensinaram (impressao digital da imagem)
// "isso e a minha caneca": guarda vetores do MobileNet do meio da camera; depois compara com o meio e com as caixas do detector.
let embedder = null, embCarregando = null, fsVisao = null, aprendidas = [], ultAprendidas = 0;
const ultVista = {};
const SIM_MIN = 0.78, FOLGA_MIN = 0.03;
async function carregaEmbedder() {
  if (embedder) return embedder;
  if (!embCarregando) embCarregando = (async () => {
    const fs = fsVisao || await FilesetResolver.forVisionTasks(new URL('mp/wasm', location.href).href);
    embedder = await ImageEmbedder.createFromOptions(fs, { baseOptions: { modelAssetPath: new URL('mp/embedder.tflite', location.href).href, delegate: 'CPU' }, runningMode: 'IMAGE', l2Normalize: true, quantize: false });
    log('aprender coisas: pronto');
    return embedder;
  })().catch(e => { embCarregando = null; log('modelo de coisas falhou:', e.message || e); return null; });
  return embCarregando;
}
const ec = document.createElement('canvas'); ec.width = ec.height = 224;
const ecx = ec.getContext('2d', { willReadFrequently: true });
/** vetor de um pedaco da imagem crua (x,y = centro 0..1, lado = fracao do menor lado da imagem) */
function vetorDe(cx, cy, lado) {
  if (!embedder || !video || video.readyState < 2) return null;
  const W = video.videoWidth, H = video.videoHeight, l = Math.min(W, H) * lado;
  const x0 = Math.max(0, Math.min(W - l, cx * W - l / 2)), y0 = Math.max(0, Math.min(H - l, cy * H - l / 2));
  ecx.drawImage(video, x0, y0, l, l, 0, 0, 224, 224);
  try { const r = embedder.embed(ec); return Float32Array.from(r.embeddings[0].floatEmbedding); } catch (e) { return null; }
}
/** aprende a coisa que esta bem no meio da camera: varias amostras em ~3 s, em tamanhos diferentes */
export async function aprendeCoisa(nome, historia = '') {
  if (!visao.ligada) throw new Error('a câmera não está ligada');
  if (!await carregaEmbedder()) throw new Error('o modelo de aprender coisas não carregou');
  // ~5 s olhando enquanto a pessoa vira a coisa devagar: varios angulos e tamanhos
  const vs = [];
  for (const lado of [0.45, 0.6, 0.75, 0.5, 0.65, 0.55, 0.4, 0.7, 0.6, 0.5]) {
    await fotoNova(160, 0.3);   // espera um quadro novo
    const v = vetorDe(0.5, 0.5, lado); if (v) vs.push(v);
    await espera(400);
  }
  if (vs.length < 3) throw new Error('não consegui ver direito');
  const jpeg = foto(240, 0.6);   // uma fotinho para lembrar (aparece na pagina do outro celular)
  memoria.guardaCoisa(nome, vs, { historia, foto: jpeg });
  return vs.length;
}
/** o que e isso no meio da camera (so as coisas que me ensinaram) */
export async function oQueEIsso() {
  if (!memoria.coisas().length || !await carregaEmbedder()) return null;
  await fotoNova(160, 0.3);
  let melhor = null;
  for (const lado of [0.45, 0.6, 0.75]) { const v = vetorDe(0.5, 0.5, lado); const q = v && memoria.qualCoisa(v); if (q && (!melhor || q.sim > melhor.sim)) melhor = q; }
  return melhor && melhor.sim >= SIM_MIN - 0.03 ? melhor : null;
}
/** procura as coisas ensinadas no meio e nas caixas do detector (~1 vez por segundo) */
function procuraAprendidas(objetos) {
  if (!memoria.coisas().length) { aprendidas = []; return; }
  if (!embedder) { carregaEmbedder(); return; }
  const lugares = [{ x: 0.5, y: 0.5, lado: 0.55 }];
  for (const o of objetos.filter(o => o.rotulo !== 'person' && !o.aprendida).slice(0, 2)) lugares.push({ x: espelha(o.x), y: o.y, lado: Math.min(1, Math.max(o.w, o.h) * 1.15 * Math.max(video.videoWidth, video.videoHeight) / Math.min(video.videoWidth, video.videoHeight)) });
  const achadas = new Map();
  for (const l of lugares) {
    const v = vetorDe(l.x, l.y, l.lado), q = v && memoria.qualCoisa(v);
    if (!q || q.sim < SIM_MIN || q.folga < FOLGA_MIN) continue;
    // reconheceu com folga mas de um jeito um pouco diferente: guarda mais esse angulo (aprende sozinho, devagar)
    if (q.sim < 0.9 && q.sim > SIM_MIN + 0.04 && q.folga > 0.08 && Date.now() - (ultVista[q.nome] || 0) > 60000) { ultVista[q.nome] = Date.now(); memoria.vistaNova(q.nome, v); }
    const ant = achadas.get(q.nome);
    if (!ant || q.sim > ant.score) achadas.set(q.nome, { rotulo: '@' + q.nome, nome: q.nome, score: q.sim, aprendida: true, x: espelha(l.x), y: l.y, w: l.lado * 0.75, h: l.lado });
  }
  aprendidas = [...achadas.values()]; ultAprendidas = Date.now();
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

// ritmo: espera o proximo quadro da camera (requestVideoFrameCallback) e mede quantos quadros/s sao analisados
let ultCoisas = 0, ultPose = 0, ultAprendT = 0, janela = [];
const custo = { coisas: 40, pose: 40 };
visao.fps = 0; visao.custo = custo;
function proximoQuadro() {
  if (!TEM_RVFC || !video) return espera(33);
  return new Promise(res => { const tm = setTimeout(res, 120); video.requestVideoFrameCallback(() => { clearTimeout(tm); res(); }); });
}
function contaQuadro(t) {
  janela.push(t); while (janela.length && t - janela[0] > 1000) janela.shift();
  visao.fps = janela.length;
  if (quadro % 300 === 0) log('câmera:', visao.fps, 'quadros/s analisados; coisas', Math.round(custo.coisas), 'ms, corpo', Math.round(custo.pose), 'ms');
}
async function laco() {
  let ultimo = -1;
  while (visao.ligada) {
    await proximoQuadro();   // a camera manda ate 30 quadros/s: TODO quadro novo e analisado
    if (Date.now() < simuladaAte) { await espera(30); continue; }
    if (video.readyState < 2 || video.currentTime === ultimo) continue;
    ultimo = video.currentTime;
    const t = performance.now(), W = video.videoWidth, H = video.videoHeight, c = visao.cena, novo = { t: Date.now(), rostos: c.rostos, objetos: c.objetos, pose: c.pose, alvo: null };
    quadro++; contaQuadro(t);
    try {
      const r = detRosto.detectForVideo(video, t);
      novo.rostos = (r.detections || []).map(d => {
        const b = d.boundingBox, x = espelha((b.originX + b.width / 2) / W);
        return { x, y: (b.originY + b.height / 2) / H, w: b.width / W, h: b.height / H, caixa: b, nome: '' };
      }).sort((a, b) => b.w - a.w);
      // quem e: mantem o nome do rosto que estava quase no mesmo lugar
      for (const f of novo.rostos) { const ant = c.rostos.find(o => Math.abs(o.x - f.x) < 0.1 && Math.abs(o.y - f.y) < 0.1); if (ant) f.nome = ant.nome; }
    } catch (e) { }
    // coisas (pesado): seguindo ou procurando, o mais rapido que o celular aguenta sem atrasar os quadros; senao 1x/s
    if (t - ultCoisas >= (visao.querCoisa > 0 ? Math.max(60, custo.coisas * 1.6) : 1000)) {
      ultCoisas = t;
      try {
        const t0 = performance.now();
        const o = detCoisas.detectForVideo(video, t + 0.5);
        custo.coisas = custo.coisas * 0.8 + (performance.now() - t0) * 0.2;
        novo.objetos = (o.detections || []).map(d => {
          const b = d.boundingBox, cat = d.categories[0];
          return { rotulo: cat.categoryName, nome: nomeDaCoisa(cat.categoryName), score: cat.score, x: espelha((b.originX + b.width / 2) / W), y: (b.originY + b.height / 2) / H, w: b.width / W, h: b.height / H };
        });
        if (t - ultAprendT > 1000 || String(alvoRotulo).startsWith('@') || String(visao.procurando).startsWith('@')) { ultAprendT = t; procuraAprendidas(novo.objetos); }
        if (Date.now() - ultAprendidas < 2500) novo.objetos = novo.objetos.concat(aprendidas);
        if (visao.querCoisa > 0 && alvoRotulo) {   // confirma o alvo (ou trava nele na primeira vez que aparece)
          const cx = o2 => espelha(o2.x);   // volta para a imagem crua (espelhar duas vezes desfaz)
          const caixas = novo.objetos.filter(o2 => o2.rotulo === alvoRotulo).map(o2 => ({ cx: cx(o2), cy: o2.y, w: o2.w, h: o2.h }));
          if (caixas.length && !R.ativo) { const m = caixas.sort((a, b) => b.w - a.w)[0]; R.aprende(video, m.cx, m.cy, m.w, m.h, alvoRotulo); }
          else if (caixas.length) R.confirma(caixas);
        }
      } catch (e) { }
    }
    if (R.ativo) { R.passo(video); if (R.ok) novo.alvo = { x: espelha(R.x), y: R.y, w: R.w, h: R.h }; }
    if (detPose && t - ultPose >= (visao.querPose > 0 ? Math.max(80, custo.pose * 2) : 3000)) {   // corpo: so quando precisa
      ultPose = t;
      try {
        const t0 = performance.now();
        const p = detPose.detectForVideo(video, t + 1);
        custo.pose = custo.pose * 0.8 + (performance.now() - t0) * 0.2;
        const l = p.landmarks && p.landmarks[0];
        novo.pose = l ? partesDoCorpo(l) : null;
      } catch (e) { }
    }
    visao.cena = novo;
    avisa('visao:cena', novo);
    if (faceapi && novo.rostos.length && Date.now() - ultReconhece > (novo.rostos[0].nome ? 10000 : 3000)) { ultReconhece = Date.now(); reconhece(novo.rostos[0]); }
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


// ------------------------------------------------------------------ gestos da mao (jokenpo) e movimento (estatua)
// Gestos: modelo de gestos do MediaPipe (so carrega quando uma brincadeira pede). Punho = pedra, mao aberta = papel, "V" = tesoura.
let detGestos = null, gestosCarregando = null, ultGestoT = 0;
const GESTO = { Closed_Fist: 'pedra', Open_Palm: 'papel', Victory: 'tesoura' };
export function carregaGestos() {
  if (detGestos) return Promise.resolve(detGestos);
  if (!gestosCarregando) gestosCarregando = (async () => {
    const fs = fsVisao || await FilesetResolver.forVisionTasks(new URL('mp/wasm', location.href).href);
    const op = d => ({ baseOptions: { modelAssetPath: new URL('mp/gestos.task', location.href).href, delegate: d }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.5 });
    detGestos = await GestureRecognizer.createFromOptions(fs, op('GPU')).catch(() => GestureRecognizer.createFromOptions(fs, op('CPU')));
    log('gestos da mão: pronto');
    return detGestos;
  })().catch(e => { gestosCarregando = null; log('modelo de gestos falhou:', e.message || e); return null; });
  return gestosCarregando;
}
/** maos na camera agora: [{gesto: 'pedra'|'papel'|'tesoura'|'', score, x, y}] (x do ponto de vista do robo) */
export async function gestos() {
  if (simulada()) return visao.cena.gestos || [];
  if (!visao.ligada || !video || video.readyState < 2 || !await carregaGestos()) return [];
  let t = performance.now(); if (t <= ultGestoT) t = ultGestoT + 1; ultGestoT = t;
  try {
    const r = detGestos.recognizeForVideo(video, t), out = [];
    (r.gestures || []).forEach((g, i) => {
      const c = g[0], lm = r.landmarks && r.landmarks[i];
      const x = lm ? lm.reduce((s, p) => s + p.x, 0) / lm.length : 0.5, y = lm ? lm.reduce((s, p) => s + p.y, 0) / lm.length : 0.5;
      out.push({ gesto: GESTO[c.categoryName] || '', bruto: c.categoryName, score: c.score, x: espelha(x), y });
    });
    return out;
  } catch (e) { return []; }
}
// Movimento: imagem pequena em tons de cinza; compara com a anterior dentro da caixa de cada pessoa.
const mc = document.createElement('canvas'); mc.width = 80; mc.height = 60;
const mcx = mc.getContext('2d', { willReadFrequently: true });
let cinzaAnt = null;
/** quanto cada caixa mexeu desde a ultima chamada: fracao (0..1) dos pixels que mudaram. caixas no ponto de vista do robo */
export function mexeu(caixas) {
  if (simulada()) return caixas.map(c => (visao.cena.mexidas || []).filter(m => Math.abs(m.x - c.x) < c.w / 2).reduce((a, m) => Math.max(a, m.quanto), 0));
  if (!visao.ligada || !video || video.readyState < 2) return caixas.map(() => 0);
  mcx.drawImage(video, 0, 0, 80, 60);
  const d = mcx.getImageData(0, 0, 80, 60).data, g = new Uint8Array(4800);
  for (let i = 0, k = 0; k < 4800; i += 4, k++) g[k] = (d[i] * 3 + d[i + 1] * 6 + d[i + 2]) / 10;
  const ant = cinzaAnt; cinzaAnt = g;
  if (!ant) return caixas.map(() => 0);
  return caixas.map(c => {
    const cx = espelha(c.x) * 80, cy = c.y * 60, w = c.w * 80 / 2, h = c.h * 60 / 2;
    let n = 0, m = 0;
    for (let y = Math.max(0, Math.round(cy - h)); y < Math.min(60, Math.round(cy + h)); y++)
      for (let x = Math.max(0, Math.round(cx - w)); x < Math.min(80, Math.round(cx + w)); x++) { n++; if (Math.abs(g[y * 80 + x] - ant[y * 80 + x]) > 22) m++; }
    return n ? m / n : 0;
  });
}
export const esqueceMovimento = () => { cinzaAnt = null; };

// ------------------------------------------------------------------ fotos e descricao
/** foto do quadro de agora (sem espelhar) em JPEG base64 */
export function foto(largura = 640, qualidade = 0.8) {
  if (!visao.ligada || video.readyState < 2) return '';
  const c = document.createElement('canvas'), k = largura / video.videoWidth;
  c.width = largura; c.height = Math.round(video.videoHeight * k);
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', qualidade).split(',')[1];
}
/** cor do que esta no meio da camera, em portugues */
export function corDoMeio() {
  let r, g, b;
  if (Date.now() < simuladaAte && visao.cena.cor) [r, g, b] = visao.cena.cor;   // tanque virtual
  else {
    if (!visao.ligada || !video || video.readyState < 2) return '';
    const c = document.createElement('canvas'); c.width = c.height = 24;
    const W = video.videoWidth, H = video.videoHeight, l = Math.min(W, H) * 0.2;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(video, (W - l) / 2, (H - l) / 2, l, l, 0, 0, 24, 24);
    const d = x.getImageData(0, 0, 24, 24).data; r = g = b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4; r /= n; g /= n; b /= n;
  }
  return nomeDaCor(r, g, b);
}
export function nomeDaCor(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), v = mx / 255, s = mx ? (mx - mn) / mx : 0;
  if (v < 0.18) return 'preto';
  if (s < 0.18) return v > 0.8 ? 'branco' : 'cinza';
  let hh = mx === r ? ((g - b) / (mx - mn)) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4;
  hh = (hh * 60 + 360) % 360;
  if (hh < 15 || hh >= 340) return v < 0.5 && s < 0.7 ? 'marrom' : s < 0.45 ? 'rosa' : 'vermelho';
  if (hh < 40) return v < 0.55 ? 'marrom' : 'laranja';
  if (hh < 68) return 'amarelo';
  if (hh < 165) return 'verde';
  if (hh < 200) return 'azul-claro';
  if (hh < 255) return 'azul';
  if (hh < 290) return 'roxo';
  return 'rosa';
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
