// VISAO: a camera da frente do celular, sempre ligada. Tudo e analisado no proprio celular:
// rostos (MediaPipe), coisas (MediaPipe, 80 tipos), corpo (MediaPipe Pose, so quando precisa) e quem e quem (face-api).
// Coordenadas sempre do ponto de vista do robo: x 0 = esquerda dele, 1 = direita; y 0 = em cima.
import { R } from './rastreio.js';
import { FaceDetector, ObjectDetector, PoseLandmarker, ImageEmbedder, GestureRecognizer, FilesetResolver } from '../mp/vision_bundle.mjs';
import { cfg, log, avisa, ouve, espera, simples } from './nucleo.js';
import { memoria } from './memoria.js';
import { pessoasDaCena } from './pessoas.js';

export const visao = { ligada: false, cena: { t: 0, rostos: [], objetos: [], pose: null, alvo: null }, querPose: 0, querCoisa: 0, procurando: '' };
let video, detRosto, detCoisas, detPose, faceapi = null, quadro = 0, simuladaAte = 0;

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
    if (!detRosto) {   // modelos: so na primeira vez (religar a camera nao recarrega)
      const fs = fsVisao = await FilesetResolver.forVisionTasks(new URL('mp/wasm', location.href).href);
      const modelo = (arq, d) => ({ modelAssetPath: new URL('mp/' + arq, location.href).href, delegate: d });
      detRosto = await FaceDetector.createFromOptions(fs, { baseOptions: modelo('face.tflite', 'GPU'), runningMode: 'VIDEO', minDetectionConfidence: 0.6 })
        .catch(() => FaceDetector.createFromOptions(fs, { baseOptions: modelo('face.tflite', 'CPU'), runningMode: 'VIDEO', minDetectionConfidence: 0.6 }));
      detCoisas = await ObjectDetector.createFromOptions(fs, { baseOptions: modelo('objetos.tflite', 'CPU'), runningMode: 'VIDEO', scoreThreshold: 0.45, maxResults: 8 });
      PoseLandmarker.createFromOptions(fs, { baseOptions: modelo('pose.task', 'GPU'), runningMode: 'VIDEO', numPoses: 2, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.55 })
        .catch(() => PoseLandmarker.createFromOptions(fs, { baseOptions: modelo('pose.task', 'CPU'), runningMode: 'VIDEO', numPoses: 2, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.55 }))
        .then(p => { detPose = p; }).catch(e => log('pose indisponível:', e.message || e));
    }
    if (!faceapi) carregaReconhecimento();
    visao.ligada = true; ultUso = Date.now();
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
// camera sempre ligada (Ajustes > Jeito dele > Camera): olhando o tempo todo. Desligada nos ajustes, ela liga
// sozinha quando precisa (seguir, procurar, brincar, "o que voce esta vendo") e desliga 1 min depois.
let ultUso = 0;
const precisa = () => visao.querCoisa > 0 || visao.querPose > 0;
export async function garanteLigada() { ultUso = Date.now(); if (!visao.ligada) await liga(); return visao.ligada; }
export function desliga() {
  if (!visao.ligada) return;
  visao.ligada = false;
  try { if (video && video.srcObject) video.srcObject.getTracks().forEach(t => t.stop()); } catch (e) { }
  log('câmera desligada (volta sozinha quando precisar)');
}
setInterval(() => {
  if (precisa()) ultUso = Date.now();
  if (!visao.ligada) { if (!ligando && (cfg.camSempre !== false || precisa()) && Date.now() - ultTentativa > (precisa() ? 1500 : 10000)) liga(); return; }   // tenta de novo
  if (cfg.camSempre === false && Date.now() - ultUso > 60000 && Date.now() >= simuladaAte) { desliga(); return; }
  if (!video || Date.now() < simuladaAte) return;
  if (video.paused) video.play().catch(() => { });                  // o sistema pausou o video: volta a tocar
  if (TEM_RVFC && ultQuadroEm && Date.now() - ultQuadroEm > 3000) reabre();
}, 1000);
/** foto garantidamente nova: espera um quadro novo da camera (reabre se travou) */
export async function fotoNova(largura = 640, qualidade = 0.85) {
  if (!visao.ligada && Date.now() >= simuladaAte) await garanteLigada();
  ultUso = Date.now();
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
  // ImageData (copia dos pixels): com o canvas direto o MediaPipe podia reaproveitar a imagem anterior (tudo parecia igual)
  try { const r = embedder.embed(ecx.getImageData(0, 0, 224, 224)); return Float32Array.from(r.embeddings[0].floatEmbedding); } catch (e) { return null; }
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
let ultCoisas = 0, ultPose = 0, ultAprendT = 0, ultAnalise = 0, janela = [];
const custo = { coisas: 40, pose: 40 };
visao.fps = 0; visao.custo = custo;
// conversando (o microfone mandando audio ou a fala tocando): a visao divide a mesma linha do JavaScript com o audio,
// entao fica mais leve para nao atrasar os pacotes: no maximo 15 quadros/s, corpo a 10/s, coisas 1x/s, rosto 1x/s
let conversando = false;
ouve('voz:estado', e => { conversando = e === 'ouvindo' || e === 'falando'; });
visao.conversando = () => conversando;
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
    await proximoQuadro();   // a camera manda ate 30 quadros/s
    // a toa: olha no ritmo dos ajustes (padrao 10 qps); seguindo/procurando/brincando: todo quadro que o celular aguentar
    const qps = precisa() ? (conversando ? 15 : 30) : Math.min(conversando ? 15 : 30, Math.max(2, cfg.camQps || 10));
    if (performance.now() - ultAnalise < 1000 / qps - 8) continue;
    ultAnalise = performance.now();
    if (Date.now() < simuladaAte) { await espera(30); continue; }
    if (video.readyState < 2 || video.currentTime === ultimo) continue;
    ultimo = video.currentTime;
    const t = performance.now(), W = video.videoWidth, H = video.videoHeight, c = visao.cena, novo = { t: Date.now(), rostos: c.rostos, objetos: c.objetos, pose: c.pose, poses: c.poses || [], alvo: null };
    quadro++; contaQuadro(t);
    try {
      const r = detRosto.detectForVideo(video, t);
      novo.rostos = (r.detections || []).map(d => {
        const b = d.boundingBox, x = espelha((b.originX + b.width / 2) / W);
        return { x, y: (b.originY + b.height / 2) / H, w: b.width / W, h: b.height / H, caixa: b, nome: '' };
      }).sort((a, b) => b.w - a.w);
      ligaTrilhas(novo.rostos, novo.t);   // cada rosto ganha a trilha (e o nome confirmado) de quem ele era no quadro anterior
    } catch (e) { }
    // coisas (pesado): seguindo ou procurando, o mais rapido que o celular aguenta sem atrasar os quadros; senao 1x/s
    if (t - ultCoisas >= (visao.querCoisa > 0 ? (conversando ? 1000 : Math.max(60, custo.coisas * 1.6)) : 3000)) {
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
    if (detPose && t - ultPose >= (visao.querPose > 0 ? Math.max(conversando ? 100 : 50, custo.pose * 1.3) : 5000)) {   // corpo: seguindo, quase todo quadro; parado, de vez em quando
      ultPose = t;
      try {
        const t0 = performance.now();
        const p = detPose.detectForVideo(video, t + 1);
        custo.pose = custo.pose * 0.8 + (performance.now() - t0) * 0.2;
        novo.poses = (p.landmarks || []).map(partesDoCorpo).filter(Boolean);   // ate 2 pessoas
        novo.pose = novo.poses[0] || null;
      } catch (e) { }
    }
    visao.cena = novo;
    avisa('visao:cena', novo);
    if (faceapi && !reconhecendo) { const f = qualReconhecer(novo.rostos); if (f) reconhece(f); }
  }
}

// partes do corpo (MediaPipe Pose, 33 pontos) no ponto de vista do robo
function partesDoCorpo(l) {
  const P = i => l[i] && (l[i].visibility ?? 1) > 0.5 && l[i].x > -0.05 && l[i].x < 1.05 && l[i].y > -0.05 && l[i].y < 1.05 ? { x: espelha(l[i].x), y: l[i].y } : null;
  const meio = (a, b) => a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a || b;
  const dist2 = (a, b) => a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  // anatomia de quem esta em pe: pes abaixo dos joelhos, joelhos abaixo do quadril, quadril abaixo dos ombros, rosto acima.
  // Quando so aparece um pedaco (so pernas), o modelo as vezes "inventa" o resto dentro da imagem: o que nao fecha, cai fora.
  const Q = {}; for (let i = 0; i < 33; i++) Q[i] = P(i);
  const yM = (...ix) => { const v = ix.map(i => Q[i]).filter(Boolean); return v.length ? v.reduce((s, q) => s + q.y, 0) / v.length : null; };
  const corta = ix => ix.forEach(i => { Q[i] = null; });
  const CIMA = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];
  const yP = yM(27, 28), yJ = yM(25, 26), yQ = yM(23, 24), yO = yM(11, 12), yR = yM(0);
  if (yJ !== null && yP !== null && yP < yJ) corta([27, 28, 29, 30, 31, 32]);
  if (yQ !== null && yJ !== null && yQ > yJ - 0.02) corta(CIMA.concat([23, 24]));          // quadril abaixo do joelho: o de cima e invencao
  else if (yO !== null && yQ !== null && yO > yQ - 0.02) corta(CIMA);                        // ombros abaixo do quadril
  else if (yR !== null && yO !== null && yR > yO) corta([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]); // rosto abaixo dos ombros
  const Pv = i => Q[i];
  const ombros = meio(Pv(11), Pv(12)), quadril = meio(Pv(23), Pv(24));
  const pts = []; for (let i = 0; i < 33; i++) { const q = Pv(i); if (q) pts.push(q); }
  if (pts.length < 3) return null;
  const xs = pts.map(q => q.x), ys = pts.map(q => q.y);
  // "mao direita" da pessoa: no robo aparece a esquerda (ela esta de frente)
  return { rosto: Pv(0), maoDireita: Pv(16), maoEsquerda: Pv(15), cotovelos: meio(Pv(13), Pv(14)), ombros, quadril,
    joelhos: meio(Pv(25), Pv(26)), pes: meio(Pv(27), Pv(28)), corpo: meio(ombros, quadril),
    bracos: meio(meio(Pv(13), Pv(15)), meio(Pv(14), Pv(16))), pernas: meio(meio(Pv(25), Pv(27)), meio(Pv(26), Pv(28))),
    larguraOmbros: dist2(Pv(11), Pv(12)), larguraQuadril: dist2(Pv(23), Pv(24)), canela: Math.max(dist2(Pv(25), Pv(27)), dist2(Pv(26), Pv(28))),
    caixa: { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) },
    bracoLevantado: (Pv(15) && Pv(11) && Pv(15).y < Pv(11).y - 0.05) || (Pv(16) && Pv(12) && Pv(16).y < Pv(12).y - 0.05) };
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
  let d = await faceapi.detectSingleFace(recorte(f), new faceapi.TinyFaceDetectorOptions({ inputSize: 160, scoreThreshold: 0.4 })).withFaceLandmarks(true).withFaceDescriptor();
  // nao achou no recorte: procura na imagem inteira o rosto mais perto de onde o MediaPipe viu
  if (!d && video) {
    const todos = await faceapi.detectAllFaces(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.4 })).withFaceLandmarks(true).withFaceDescriptors();
    const cx = f.caixa.originX + f.caixa.width / 2;
    d = todos.sort((a, b) => Math.abs(a.detection.box.x + a.detection.box.width / 2 - cx) - Math.abs(b.detection.box.x + b.detection.box.width / 2 - cx))[0];
    if (d && Math.abs(d.detection.box.x + d.detection.box.width / 2 - cx) > f.caixa.width * 0.6) d = null;   // longe demais: seria o rosto de outra pessoa
  }
  return d ? Array.from(d.descriptor) : null;
}
// ------------------------------------------------------------------ quem e quem: trilhas de rosto e voto
// Cada rosto da camera ganha uma TRILHA (segue o rosto de quadro em quadro pela posicao prevista). O nome fica preso a trilha,
// nao ao lugar da imagem. O nome so vale depois de CONFIRMADO: 3 dos ultimos 5 reconhecimentos com a mesma pessoa, perto
// (dist < 0.45) e com folga para a 2a pessoa mais parecida. Quando duas trilhas se cruzam (ficam ambiguas), o nome fica
// "em duvida": um reconhecimento contrario ja derruba o nome, e 2 seguidos iguais tiram a duvida.
const VOTOS = 5, PRECISA = 3, DIST_OK = 0.45, FOLGA_OK = 0.05;
const trilhas = new Map();   // id -> { id, x, y, w, vx, vy, t, visto, nome, votos: [{ nome, dist }], duvida, ultRec }
let proxTrilha = 1, reconhecendo = false;
const ultRostoNovo = {};
function ligaTrilhas(rostos, agora) {
  const vivas = [...trilhas.values()].filter(tr => agora - tr.visto < 1500);
  const pares = [];
  for (const f of rostos) for (const tr of vivas) {
    const dt = Math.min(0.5, (agora - tr.t) / 1000), px = tr.x + tr.vx * dt, py = tr.y + tr.vy * dt;
    const d = Math.hypot(f.x - px, f.y - py), porta = Math.max(0.12, 0.8 * Math.max(f.w, tr.w));
    if (d < porta && f.w / tr.w < 1.8 && tr.w / f.w < 1.8) pares.push({ f, tr, d });
  }
  pares.sort((a, b) => a.d - b.d);
  const usados = new Set(), feitos = new Set();
  for (const { f, tr, d } of pares) {
    if (usados.has(tr.id) || feitos.has(f)) continue;
    usados.add(tr.id); feitos.add(f);
    // ambiguo: outro rosto deste quadro tambem cabia nesta trilha quase tao bem (as pessoas se cruzando)
    if (pares.some(o => o.tr === tr && o.f !== f && o.d < d + 0.06) || pares.some(o => o.f === f && o.tr !== tr && o.d < d + 0.06)) tr.duvida = true;
    const dt = Math.max(0.03, (agora - tr.t) / 1000);
    tr.vx = tr.vx * 0.6 + ((f.x - tr.x) / dt) * 0.4; tr.vy = tr.vy * 0.6 + ((f.y - tr.y) / dt) * 0.4;
    Object.assign(tr, { x: f.x, y: f.y, w: f.w, t: agora, visto: agora });
    f.id = tr.id; f.nome = tr.nome; f.duvida = tr.duvida;
  }
  for (const f of rostos) if (!feitos.has(f)) {
    const tr = { id: proxTrilha++, x: f.x, y: f.y, w: f.w, vx: 0, vy: 0, t: agora, visto: agora, nome: '', votos: [], duvida: false, ultRec: 0 };
    trilhas.set(tr.id, tr); f.id = tr.id; f.nome = ''; f.duvida = false;
  }
  for (const tr of trilhas.values()) if (agora - tr.visto > 1500) trilhas.delete(tr.id);
}
// qual rosto reconhecer agora: quem ainda nao tem nome confirmado (ou esta em duvida) vem primeiro; os ja confirmados
// sao conferidos de novo a cada 4 s (o nome pode cair se outra pessoa tomou o lugar)
function qualReconhecer(rostos) {
  const agora = Date.now();
  let melhor = null, nota = -1;
  for (const f of rostos) {
    const tr = trilhas.get(f.id); if (!tr) continue;
    const espera_ = Math.max(conversando ? 1000 : 0, tr.duvida || tr.conferir || !tr.nome ? (tr.votos.length < VOTOS ? 250 : 1500) : 4000);
    if (agora - tr.ultRec < espera_) continue;
    const n = (tr.duvida ? 3 : !tr.nome ? 2 : 1) + f.w;
    if (n > nota) { nota = n; melhor = f; }
  }
  return melhor;
}
function voto(qd) { return qd.nome && qd.dist < DIST_OK && qd.folga >= FOLGA_OK ? qd.nome : ''; }
function contaVotos(tr) {
  const c = {}; for (const v of tr.votos) c[v.nome] = (c[v.nome] || 0) + 1;
  return c;
}
/** junta um reconhecimento a trilha e decide o nome; devolve o nome confirmado ('' se nao confirmado ou desconhecido) */
function votaNaTrilha(tr, qd, d) {
  const v = voto(qd), antes = tr.nome;
  tr.votos.push({ nome: v, dist: qd.dist }); if (tr.votos.length > VOTOS) tr.votos.shift();
  tr.conferir = !!(antes && v !== antes);   // discordou do nome: confere de novo logo, sem esperar 4 s
  const c = contaVotos(tr);
  if (tr.duvida) {
    if (antes && v !== antes) { tr.nome = ''; tr.votos = [{ nome: v, dist: qd.dist }]; tr.duvida = false; }        // era outra pessoa: o nome cai na hora
    else if (tr.votos.slice(-2).every(x => x.nome === antes)) tr.duvida = false;
  }
  const lider = Object.keys(c).sort((a, b) => c[b] - c[a])[0];
  if (c[lider] >= PRECISA) tr.nome = lider;                  // confirmou (ou trocou: 3 de 5 dizem outra coisa)
  else if (tr.nome && (c[tr.nome] || 0) + (VOTOS - tr.votos.length) < 2) tr.nome = '';   // quase ninguem mais concorda
  // reconheceu com certeza mas um pouco diferente (luz, angulo, cabelo): guarda mais essa foto (aprende sozinho, devagar)
  if (tr.nome && v === tr.nome && !tr.duvida && qd.dist > 0.33 && qd.dist < 0.42 && Date.now() - (ultRostoNovo[tr.nome] || 0) > 120000) { ultRostoNovo[tr.nome] = Date.now(); memoria.guardaRosto(tr.nome, [d]); log('rosto de', tr.nome, 'reforçado'); }
  for (const r of visao.cena.rostos) if (r.id === tr.id) { r.nome = tr.nome; r.duvida = tr.duvida; }
  if (tr.nome && tr.nome !== antes) { log('rosto: confirmei', tr.nome, '(' + (c[tr.nome] || 0) + ' de ' + tr.votos.length + ')'); avisa('visao:reconheceu', tr.nome); }
  return tr.nome;
}
async function reconhece(f) {
  const tr = trilhas.get(f.id); if (!tr) return;
  reconhecendo = true; tr.ultRec = Date.now();
  try {
    const d = await descritor(f);
    if (d && trilhas.get(f.id) === tr) votaNaTrilha(tr, memoria.quemTemRostoDist(d), d);
  } catch (e) { } finally { reconhecendo = false; }
}
/** quem e a pessoa na frente agora: nome, '' (nao conheco) ou null (nao vejo rosto). Se a trilha ja tem nome confirmado,
 *  responde na hora; senao reconhece varias vezes seguidas e so da o nome com 3 votos iguais */
export async function quemEAgora() {
  if (!visao.ligada && !simulada()) { await garanteLigada(); await espera(800); }
  if (simulada()) { const f = visao.cena.rostos[0]; return f ? f.nome || '' : null; }
  for (let i = 0; i < 25; i++) {
    const f = visao.cena.rostos[0], tr = f && trilhas.get(f.id);
    if (tr && tr.nome && !tr.duvida) return tr.nome;
    if (tr && faceapi && !reconhecendo) { await reconhece(f); if (tr.nome && !tr.duvida) return tr.nome; if (tr.votos.length >= VOTOS) return ''; }
    else await espera(120);
  }
  return visao.cena.rostos.length ? '' : null;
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
  log('gravar rosto de', nome + ':', amostras.length, 'fotos boas');
  if (amostras.length < 2) throw new Error('não consegui ver o rosto direito; fique de frente para mim, perto');
  memoria.guardaRosto(nome, amostras);
  const f = visao.cena.rostos[0], tr = f && trilhas.get(f.id);   // quem acabou de se apresentar ja fica com o nome
  if (tr) { tr.nome = nome; tr.duvida = false; tr.votos = Array.from({ length: PRECISA }, () => ({ nome, dist: 0 })); f.nome = nome; }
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
  // pessoas: rosto + corpo + pose juntos (quem e, e o que aparece dela)
  const gente = pessoasDaCena(c);
  const QUE = { corpo: 'inteira', tronco: 'da cintura para cima', 'cabeça': 'só o rosto', 'braços': 'só os braços', pernas: 'só as pernas', 'pés': 'só os pés' };
  const desc = gente.map(g => (g.nome || 'uma pessoa que eu não conheço') + (QUE[g.parte] && g.parte !== 'corpo' ? ' (' + QUE[g.parte] + ')' : '') + (g.dist ? ' a uns ' + (g.dist >= 150 ? Math.round(g.dist / 100) + ' metros' : Math.round(g.dist / 10) * 10 + ' cm') : '') + (g.pose && g.pose.bracoLevantado ? ', com o braço levantado' : ''));
  if (desc.length) partes.push(desc.length === 1 ? desc[0] : desc.length + ' pessoas: ' + desc.join('; '));
  const coisas = [...new Set(c.objetos.filter(o => o.rotulo !== 'person').map(o => o.aprendida ? o.nome + ' (que me ensinaram)' : o.nome))];
  if (coisas.length) partes.push(coisas.join(', '));
  if (!partes.length) return 'não vejo ninguém nem nada que eu conheça';
  return 'vejo ' + partes.join('; ');
}
