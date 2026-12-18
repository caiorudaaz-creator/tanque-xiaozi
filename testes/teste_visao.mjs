// Testa a VISAO do app com imagens de verdade: a "camera" do Chromium vira um canvas que mostra fotos
// (testes/imagens, fotos de teste do MediaPipe, licenca Apache 2.0). Os modelos de verdade rodam (sem injetar cena).
// Uso: node teste_visao.mjs
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { chromium } = require(fs.existsSync('/opt/node-tools/node_modules/playwright') ? '/opt/node-tools/node_modules/playwright' : 'playwright');

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const WWW = path.join(AQUI, '../app/src/main/assets/www'), IMGS = path.join(AQUI, 'imagens');
const P = 8299;
const espera = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, falhas = 0;
function T(nome, cond, extra = '') { cond ? ok++ : falhas++; console.log((cond ? 'OK    ' : 'FALHA ') + nome + (extra !== '' ? '  [' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) + ']' : '')); }
const TIPOS = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.jpg': 'image/jpeg' };
const www = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html');
  const base = u.startsWith('/imagens/') ? AQUI : WWW, p = path.join(base, u);
  if (!p.startsWith(base) || !fs.existsSync(p)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': TIPOS[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r);
}).listen(P);

const nav = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader'] });
const ctx = await nav.newContext({ viewport: { width: 900, height: 420 } });
await ctx.addInitScript(() => {
  localStorage.setItem('ajustes', JSON.stringify({ tanque: 'localhost:1', ota: 'http://localhost:1/', segueQuemVe: false, vontades: false }));
  // a camera: um canvas 640x480 que desenha a foto da vez (como a camera do celular, 30 qps)
  const c = document.createElement('canvas'); c.width = 640; c.height = 480;
  const g = c.getContext('2d'); window.__foto = null; window.__cam = c;
  const desenha = () => {
    g.fillStyle = '#777'; g.fillRect(0, 0, 640, 480);
    const im = window.__foto;
    const cz = window.__cruza;
    if (cz) {   // duas pessoas (fotos 300x300) andando uma para cada lado; a B passa na frente da A
      const k = Math.max(0, Math.min(1, (performance.now() - cz.t0) / cz.dur)), xa = 10 + 320 * k, xb = 330 - 320 * k;
      window.__xs = { a: (xa + 150) / 640, b: (xb + 150) / 640 };
      g.drawImage(cz.a, xa, 90, 300, 300); g.drawImage(cz.b, xb, 90, 300, 300);
    } else if (im && im.complete) { const k = Math.min(640 / im.width, 480 / im.height), w = im.width * k, h = im.height * k; g.drawImage(im, (640 - w) / 2, (480 - h) / 2, w, h); }
    g.fillStyle = 'rgba(0,0,0,0.01)'; g.fillRect(Math.random() * 600, 0, 2, 2);   // muda um pixel: quadro novo de verdade
    requestAnimationFrame(desenha);
  };
  desenha();
  // cada pedido ganha um stream novo (a camera do app reabre sozinha se travar e para as trilhas antigas)
  navigator.mediaDevices.getUserMedia = async () => c.captureStream(30);
  const carrega = src => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.src = src; });
  // duas pessoas: paradas (dur = 0 ainda nao comecou: t0 no futuro) ou se cruzando em dur ms
  window.cruza = async (a, b, dur, depoisDe = 0) => { window.__foto = null; window.__cruza = { a: await carrega(a), b: await carrega(b), t0: performance.now() + depoisDe, dur }; };
  window.semCruza = () => { window.__cruza = null; };
  window.mostra = src => new Promise(res => { if (!src) { window.__foto = null; return res(); } const im = new Image(); im.onload = () => { window.__foto = im; res(); }; im.src = src; });
});
const pag = await ctx.newPage();
const erros = [];
pag.on('pageerror', e => { erros.push(String(e)); console.log('   ERRO>', String(e)); });
pag.on('console', m => { if (process.env.VERBOSO) console.log('   app>', m.text()); });
await pag.goto(`http://localhost:${P}/index.html`);
const A = (fn, arg) => pag.evaluate(fn, arg);
const mostra = async (img, ms = 2500) => { await A(s => window.mostra(s), img ? '/imagens/' + img : ''); await espera(ms); };
// espera a camera e os modelos (no PC de teste rodam na CPU, mais devagar que no celular)
for (let i = 0; i < 120 && !(await A(() => window.amiguinhoVisao && amiguinhoVisao.visao.ligada)); i++) await espera(500);
T('câmera liga e carrega os modelos', await A(() => amiguinhoVisao.visao.ligada));
await A(() => { amiguinhoVisao.visao.querCoisa++; amiguinhoVisao.visao.querPose++; });   // como quando ele procura/segue: analisa tudo
await espera(8000);   // pose e reconhecimento de rosto carregam depois

// 1) uma pessoa de corpo inteiro: acha a pessoa, as partes e descreve
await mostra('pose.jpg', 5000);
let g = await A(() => amiguinhoVisao.pessoasDaCena(amiguinhoVisao.visao.cena).map(p => ({ parte: p.parte, x: +p.x.toFixed(2), dist: Math.round(p.dist), pose: !!p.pose })));
T('pessoa inteira: acha uma pessoa', g.length >= 1, g);
T('pessoa inteira: vê o corpo todo pela pose (cabeça, braços, pernas)', g.some(p => p.parte === 'corpo' && p.pose), g);
let poseP = await A(() => { const p = amiguinhoVisao.visao.cena.pose; return p && { bracos: !!p.bracos, pernas: !!p.pernas, pes: !!p.pes, rosto: !!p.rosto }; });
T('pessoa inteira: partes visíveis', poseP && poseP.bracos && poseP.pernas, poseP);
let d = await A(() => amiguinhoVisao.descreve());
T('descreve a pessoa', /pessoa/.test(d), d);

// 2) só as pernas (a pessoa perto, a câmera baixa): segue a parte que aparece
await mostra('pernas.jpg', 5000);
g = await A(() => amiguinhoVisao.pessoasDaCena(amiguinhoVisao.visao.cena).map(p => ({ parte: p.parte, y: +p.y.toFixed(2) })));
T('só as pernas: ainda acha a pessoa pela parte que aparece', g.length >= 1 && g.some(p => /pernas|pés/.test(p.parte)), g);
T('só as pernas: manda a cabeça subir (mira acima da imagem)', g.some(p => p.y < 0.2), g);

// 3) rosto de perto
await mostra('portrait.jpg', 5000);
const rostos = await A(() => amiguinhoVisao.visao.cena.rostos.length);
T('rosto: acha o rosto', rostos >= 1, rostos);

// 4) coisas
await mostra('cats_and_dogs.jpg', 4000);
d = await A(() => amiguinhoVisao.descreve());
T('coisas: vê gato e cachorro', /gato/.test(d) && /cachorro/.test(d), d + ' ' + JSON.stringify(await A(() => [amiguinhoVisao.visao.cena.objetos.map(o => o.nome), Date.now() - amiguinhoVisao.visao.cena.t])));
await mostra('multi_objects.jpg', 4000);
d = await A(() => amiguinhoVisao.descreve());
T('coisas: descreve uma cena com várias coisas', /vejo/.test(d) && !/não vejo/.test(d), d);

// 5) gestos da mão (jokenpô)
await A(() => amiguinhoVisao.carregaGestos && amiguinhoVisao.carregaGestos());
const gesto = async img => { await mostra(img, 1500); let r = []; for (let i = 0; i < 15; i++) { r = await A(() => amiguinhoVisao.gestos()); if (r.length && r[0].gesto) break; await espera(300); } return r.map(x => x.gesto || x.bruto).join(',') || 'nenhuma mão'; };
let gs = await gesto('fist.jpg'); T('jokenpô: punho = pedra', /pedra/.test(gs), gs);
gs = await gesto('victory.jpg'); T('jokenpô: V = tesoura', /tesoura/.test(gs), gs);

// 6) ensinar uma coisa e reconhecer depois (memória do app)
await mostra('burger.jpg', 2000);
const nV = await A(() => amiguinhoVisao.aprendeCoisa('meu lanche', 'o lanche do sábado').catch(e => 'erro: ' + e.message));
T('ensinar coisa: aprende mostrando', typeof nV === 'number' && nV >= 3, nV);
await mostra('cats_and_dogs.jpg', 2500);
let q0 = await A(() => amiguinhoVisao.oQueEIsso().then(r => r && { nome: r.nome, sim: +r.sim.toFixed(3) })), q = q0 && q0.nome;
T('ensinar coisa: não confunde com outra imagem', q !== 'meu lanche', q0);
await mostra('burger.jpg', 2500);
q0 = await A(() => amiguinhoVisao.oQueEIsso().then(r => r && { nome: r.nome, sim: +r.sim.toFixed(3) })); q = q0 && q0.nome;
T('ensinar coisa: reconhece de novo', q === 'meu lanche', q0);
T('ensinar coisa: ficou na memória do app', await A(() => !!amiguinhoVisao.memoria.coisa('meu lanche')));

// 7) apresentar uma pessoa e reconhecer depois; outra pessoa não é ela
await mostra('portrait.jpg', 3000);
const nR = await A(() => amiguinhoVisao.aprendeRosto('Pedro').catch(e => 'erro: ' + e.message));
T('rosto: grava o rosto do Pedro no app', typeof nR === 'number' && nR >= 2, nR);
await mostra('pose.jpg', 3000);
let quem = await A(() => amiguinhoVisao.quemEAgora());
T('rosto: outra pessoa não é o Pedro', quem !== 'Pedro', quem);
await mostra('portrait.jpg', 3000);
quem = await A(() => amiguinhoVisao.quemEAgora());
T('rosto: reconhece o Pedro de novo', quem === 'Pedro', quem);
d = await A(() => amiguinhoVisao.descreve());
T('descreve dizendo quem é', /Pedro/.test(d), d);

// 7b) duas pessoas que se cruzam: o nome fica preso a cada uma (trilha + voto), nunca troca
await mostra('pessoa_b.jpg', 3000);
const nB = await A(() => amiguinhoVisao.aprendeRosto('Ana').catch(e => 'erro: ' + e.message));
T('rosto: grava o rosto da Ana', typeof nB === 'number' && nB >= 2, nB);
await A(() => window.cruza('/imagens/pessoa_a.jpg', '/imagens/pessoa_b.jpg', 5000, 9e9));   // paradas: Pedro na esquerda da imagem, Ana na direita
await espera(500);
// confere a imagem do jeito que o app ve (espelhada ou nao)

const espelhada = await A(async () => (await import('/js/visao.js')).espelha(0.2) > 0.5);
const certo = (x, xs) => { const a = espelhada ? 1 - xs.a : xs.a, b = espelhada ? 1 - xs.b : xs.b; return Math.abs(a - b) < 0.25 ? null : Math.abs(x - a) < Math.abs(x - b) ? 'Pedro' : 'Ana'; };
let fotos = [];
for (let i = 0; i < 60; i++) {   // ate 6 s para confirmar os dois nomes
  fotos = await A(() => ({ xs: window.__xs, r: amiguinhoVisao.visao.cena.rostos.map(f => ({ x: f.x, nome: f.nome, id: f.id })) }));
  if (fotos.r.filter(f => f.nome).length >= 2) break;
  await espera(100);
}
T('duas pessoas paradas: confirma os dois nomes', fotos.r.filter(f => f.nome && f.nome === certo(f.x, fotos.xs)).length === 2, fotos.r);
// agora andam e se cruzam em 5 s; anota todo quadro com nome
const reg = await A(async () => {
  window.__cruza.t0 = performance.now();
  const out = []; const fim = performance.now() + 5500;
  while (performance.now() < fim) { out.push({ xs: { ...window.__xs }, r: amiguinhoVisao.visao.cena.rostos.map(f => ({ x: f.x, nome: f.nome, id: f.id })) }); await new Promise(r => setTimeout(r, 50)); }
  return out;
});
let errados = 0, comNome = 0;
for (const q of reg) for (const f of q.r) if (f.nome) { const c = certo(f.x, q.xs); if (c) { comNome++; if (c !== f.nome) errados++; } }
T('duas pessoas se cruzando: nenhum nome trocado', errados === 0, { errados, quadrosComNome: comNome });
fotos = { r: [] };
for (let i = 0; i < 60; i++) {   // depois do cruzamento: os dois de novo com nome, cada um do seu lado novo
  fotos = await A(() => ({ xs: window.__xs, r: amiguinhoVisao.visao.cena.rostos.map(f => ({ x: +f.x.toFixed(2), nome: f.nome })) }));
  if (fotos.r.filter(f => f.nome).length >= 2) break;
  await espera(100);
}
T('depois de se cruzarem: cada nome do lado certo', fotos.r.filter(f => f.nome).length === 2 && fotos.r.every(f => !f.nome || f.nome === certo(f.x, fotos.xs)), fotos.r);
await A(() => window.semCruza());

// 7c) peso na conversa: mede o atraso da linha do JavaScript (onde passam os pacotes de audio) com a visao a toda
const atraso = () => A(async () => {
  let pior = 0, soma = 0, n = 0, ult = performance.now();
  const fim = ult + 4000;
  await new Promise(res => { const tm = setInterval(() => { const t = performance.now(), d = t - ult - 20; ult = t; if (d > pior) pior = d; soma += Math.max(0, d); n++; if (t > fim) { clearInterval(tm); res(); } }, 20); });
  return { pior: Math.round(pior), medio: Math.round(soma / n), fps: amiguinhoVisao.visao.fps };
});
await mostra('pose.jpg', 1500);
const semVoz = await atraso();
await A(async () => (await import('/js/nucleo.js')).avisa('voz:estado', 'ouvindo'));
await espera(1500);
const comVoz = await atraso();
await A(async () => (await import('/js/nucleo.js')).avisa('voz:estado', 'desligado'));
console.log('   (atraso da linha do JS a cada 20 ms, seguindo: sem conversa pior ' + semVoz.pior + ' ms / médio ' + semVoz.medio + ' ms a ' + semVoz.fps + ' qps; ouvindo pior ' + comVoz.pior + ' ms / médio ' + comVoz.medio + ' ms a ' + comVoz.fps + ' qps)');
T('conversando: a visão fica mais leve (menos quadros/s)', comVoz.fps < semVoz.fps || comVoz.fps <= 15, { semVoz, comVoz });
T('conversando: o atraso médio cai', comVoz.medio <= semVoz.medio, { semVoz, comVoz });

// 8) quantos quadros por segundo ele analisa (no PC de teste, CPU e sem GPU: no celular e mais rapido)
const fps = await A(() => [amiguinhoVisao.visao.fps, Math.round(amiguinhoVisao.visao.custo.coisas), Math.round(amiguinhoVisao.visao.custo.pose)]);
console.log('   (neste PC: ' + fps[0] + ' quadros/s analisados; detector de coisas ' + fps[1] + ' ms; pose ' + fps[2] + ' ms)');
T('sem erros de JavaScript', erros.length === 0, erros.slice(0, 3).join(' | '));
console.log(`\n${ok} ok, ${falhas} falha(s)`);
await nav.close(); www.close();
process.exit(falhas ? 1 : 0);
