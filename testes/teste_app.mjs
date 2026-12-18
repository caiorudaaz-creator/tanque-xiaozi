// Testa o APP no tanque virtual: o app de verdade (assets/www) num Chromium, falando com a placa v6 simulada
// e com um XiaoZhi de mentira (OTA + ativacao + WebSocket + MCP). Uso: node teste_app.mjs
// Precisa: firmware/simulador/tanque_virtual compilado (compila.sh), playwright e ws (npm i).
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { chromium } = require(fs.existsSync('/opt/node-tools/node_modules/playwright') ? '/opt/node-tools/node_modules/playwright' : 'playwright');
const { WebSocketServer } = require('ws');

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const WWW = path.join(AQUI, '../app/src/main/assets/www');
const SIM = path.join(AQUI, '../firmware/simulador/tanque_virtual');
const FOTOS = path.join(AQUI, 'fotos'); fs.mkdirSync(FOTOS, { recursive: true });
const P_SIM = 8191, P_WWW = 8199, P_XZ = 8197;
const espera = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, falhas = 0;
function T(nome, cond, extra = '') { cond ? ok++ : falhas++; console.log((cond ? 'OK    ' : 'FALHA ') + nome + (extra !== '' ? '  [' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) + ']' : '')); }

// ---------------------------------------------------------------- tanque virtual
const prefs = '/tmp/prefs_app.dat'; if (fs.existsSync(prefs)) fs.unlinkSync(prefs);
const sim = spawn(SIM, [], { env: { ...process.env, SIM_PORTA: String(P_SIM), SIM_PREFS: prefs }, stdio: 'ignore' });
const limpa = () => { try { sim.kill(); } catch (e) { } };
process.on('exit', limpa); process.on('uncaughtException', e => { console.log(e); limpa(); process.exit(1); }); process.on('unhandledRejection', e => { console.log(e); limpa(); process.exit(1); });
const S = async c => (await fetch(`http://localhost:${P_SIM}${c}`)).json();
for (let i = 0; i < 50; i++) { try { await S('/estado'); break; } catch (e) { await espera(100); } }
await S('/sim/config?invEsq=1');   // a esteira esquerda foi ligada ao contrario: a calibracao tem que achar
await espera(1500);

// ---------------------------------------------------------------- servidor das paginas
const TIPOS = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json' };
const www = http.createServer((q, r) => {
  const p = path.join(WWW, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!p.startsWith(WWW) || !fs.existsSync(p)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': TIPOS[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r);
}).listen(P_WWW);

// ---------------------------------------------------------------- XiaoZhi de mentira
const xz = { otas: 0, ativacoes: 0, ws: null, recebidos: [], respostas: new Map(), seq: 100 };
const servXz = http.createServer((q, r) => {
  let corpo = ''; q.on('data', d => corpo += d);
  q.on('end', () => {
    const j = o => { r.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); r.end(JSON.stringify(o)); };
    if (q.method === 'OPTIONS') { r.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' }); return r.end(); }
    if (q.url.endsWith('/activate')) { xz.ativacoes++; if (xz.ativacoes < 2) { r.writeHead(202, { 'Access-Control-Allow-Origin': '*' }); return r.end('{}'); } return j({}); }
    xz.otas++;
    if (xz.ativacoes < 2) return j({ activation: { code: '123456', challenge: 'x' } });
    j({ websocket: { url: `ws://localhost:${P_XZ}/ws`, token: 'segredo' } });
  });
}).listen(P_XZ);
const wss = new WebSocketServer({ server: servXz });
wss.on('connection', (w, q) => {
  xz.ws = w; xz.cab = decodeURIComponent((q.url.split('cab=')[1] || ''));
  w.on('message', (m, bin) => {
    if (bin) { xz.audio = (xz.audio || 0) + 1; return; }
    const o = JSON.parse(String(m)); xz.recebidos.push(o);
    if (o.type === 'hello') {
      w.send(JSON.stringify({ type: 'hello', transport: 'websocket', session_id: 'sessao1', audio_params: { format: 'opus', sample_rate: 24000, channels: 1, frame_duration: 60 } }));
      mcp('initialize', { protocolVersion: '2024-11-05', capabilities: { vision: { url: 'http://localhost:1/visao', token: 't' } } });
    }
    // como o servidor de verdade: um pedido do app (listen detect) vira uma resposta falada curta
    if (o.type === 'listen' && o.state === 'detect' && xz.respondeDetect !== false) {
      const q = /"([^"]+)"/.exec(o.text);
      setTimeout(() => {
        w.send(JSON.stringify({ type: 'tts', state: 'start', session_id: 'sessao1' }));
        w.send(JSON.stringify({ type: 'tts', state: 'sentence_start', text: q ? q[1] : 'ok', session_id: 'sessao1' }));
        setTimeout(() => w.send(JSON.stringify({ type: 'tts', state: 'stop', session_id: 'sessao1' })), 250);
      }, 60);
    }
    if (o.type === 'mcp' && xz.respostas.has(o.payload.id)) { xz.respostas.get(o.payload.id)(o.payload); xz.respostas.delete(o.payload.id); }
  });
});
function mcp(method, params) {
  const id = xz.seq++;
  return new Promise(res => { xz.respostas.set(id, res); xz.ws.send(JSON.stringify({ type: 'mcp', payload: { jsonrpc: '2.0', id, method, params } })); });
}
const manda = o => xz.ws.send(JSON.stringify(Object.assign({ session_id: 'sessao1' }, o)));
/** a pessoa fala; a IA chama ferramentas e responde falando por falaMs */
async function conversa(dito, chamadas = [], resposta = 'Tá bom!', falaMs = 1500) {
  manda({ type: 'stt', text: dito });
  await espera(300);
  const res = [];
  for (const [name, args] of chamadas) res.push(await mcp('tools/call', { name, arguments: args }));
  manda({ type: 'tts', state: 'start' });
  manda({ type: 'tts', state: 'sentence_start', text: resposta });
  await espera(falaMs);
  manda({ type: 'tts', state: 'stop' });
  return res;
}
const esperaParar = async (max = 25000) => { const t = Date.now(); await espera(400); while (Date.now() - t < max) { if ((await S('/estado')).mov === 'parado') return true; await espera(200); } return false; };
/** espera uma atividade comecar (ate 6 s) e depois terminar */
const esperaAtividade = async (max = 40000) => {
  for (let i = 0; i < 30 && !await A(() => amiguinho.acoes.atividade.nome); i++) await espera(200);
  const t = Date.now(); while (Date.now() - t < max && await A(() => amiguinho.acoes.atividade.nome)) await espera(300);
};
const dif = (a, b) => ((a - b) % 360 + 540) % 360 - 180;

// ---------------------------------------------------------------- o app
// microfone falso: sala quieta (o bipe padrao do Chromium e "voz" para o porteiro de voz e seguraria as falas do app)
const SILENCIO = '/tmp/silencio_teste.wav';
{ const n = 16000, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round((Math.random() - 0.5) * 20), 44 + i * 2);   // chiado bem baixinho
  fs.writeFileSync(SILENCIO, b); }
const nav = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + SILENCIO, '--autoplay-policy=no-user-gesture-required'] });
const ctx = await nav.newContext({ viewport: { width: 900, height: 420 } });
await ctx.addInitScript(([pSim, pXz]) => {
  if (!localStorage.getItem('ajustes')) localStorage.setItem('ajustes', JSON.stringify({ tanque: 'localhost:' + pSim, ota: 'http://localhost:' + pXz + '/ota/', segueQuemVe: false }));
}, [P_SIM, P_XZ]);
const pag = await ctx.newPage();
const erros = [];
pag.on('pageerror', e => erros.push(String(e)));
pag.on('console', m => { if (process.env.VERBOSO) console.log('   app>', m.text()); });
await pag.goto(`http://localhost:${P_WWW}/index.html`);
const A = (fn, arg) => pag.evaluate(fn, arg);
const foto = nome => pag.screenshot({ path: path.join(FOTOS, nome + '.png') });
pag.waitForSelector = (orig => async (sel, op) => { try { return await orig(sel, op); } catch (e) { console.log('   (tela agora:', (await pag.textContent('#conteudo')).slice(0, 300), ')', erros); await foto('erro'); throw e; } })(pag.waitForSelector.bind(pag));

// a camera falsa do Chromium nao mostra ninguem; a "camera" do teste e o que ele injeta
await A(() => amiguinho.injeta({}, 1e9));

// 1) liga, acha a placa, ativa e conecta no XiaoZhi
let codigoVisto = false;
for (let i = 0; i < 60; i++) {
  if (await pag.isVisible('#ativacao') && (await pag.textContent('#codigo')) === '123456') { codigoVisto = true; await foto('1_ativacao'); }
  if (await A(() => amiguinho.voz.estado) === 'ouvindo') break;
  await espera(300);
}
T('mostra o código de ativação', codigoVisto);
T('conecta no XiaoZhi depois de ativar', await A(() => amiguinho.voz.estado) === 'ouvindo', await A(() => amiguinho.voz.estado + ' ' + amiguinho.voz.erro));
T('manda Device-Id, Client-Id e token', /Device-Id/.test(xz.cab) && /Bearer segredo/.test(xz.cab), xz.cab.slice(0, 120));
T('acha a placa do tanque', await A(() => amiguinho.tanque.online));
T('manda audio do microfone enquanto ouve', (await espera(2500), (xz.audio || 0) > 3), xz.audio || 0);
const lista = await mcp('tools/list', {});
const tam = JSON.stringify(lista.result.tools).length;
T('lista de ferramentas cabe no limite (8000 bytes)', tam < 8000, tam + ' bytes, ' + lista.result.tools.length + ' ferramentas');
await foto('2_rosto');

// 2) calibracao pelo assistente do menu (a esteira esquerda esta invertida no tanque virtual)
await pag.click('#abreMenu'); await pag.click('[data-aba=config]'); await foto('3_configurar');
await pag.click('.card b:text-is("Calibrar o tanque")');
await pag.click('button:text-is("Com perguntas (passo a passo)")');
await pag.waitForSelector('text=Qual mexeu?');
for (let volta = 0; volta < 6; volta++) {
  const lado = (await pag.textContent('#conteudo p')).includes('ESQUERDA') ? 'esq' : 'dir';
  await espera(350); const s = await S('/sim/estado');
  const v = Math.abs(s.vE) > Math.abs(s.vD) ? s.vE : s.vD, qual = Math.abs(s.vE) > Math.abs(s.vD) ? 'Esquerda' : 'Direita';
  await pag.click(`text=${qual}, para ${v > 0 ? 'frente' : 'trás'}`);
  await espera(400);
  if (await pag.isVisible('h2:text-is("Giroscópio")')) break;
}
await pag.waitForSelector('h2:text-is("Força mínima")', { timeout: 15000 });
let aj = await S('/ajustes');
T('calibração: achou a esteira esquerda invertida', aj.invEsq === 1, aj.invEsq);
await pag.click('button:text-is("Começar")'); await pag.waitForSelector('h2:text-is("Rosto (cabeça)")', { timeout: 30000 });
aj = await S('/ajustes');
T('calibração: força mínima das duas esteiras', aj.forcaMinEsq > 25 && aj.forcaMinDir > aj.forcaMinEsq, aj.forcaMinEsq + ' / ' + aj.forcaMinDir);
await pag.click('button:text-is("Salvar")'); await pag.waitForSelector('h2:text-is("Sensor de distância")');
await pag.click('button:text-is("Está certo")'); await pag.waitForSelector('h2:text-is("Velocidade")');
await S('/sim/poe?x=200&y=80&h=0'); await espera(500);
await pag.click('button:text-is("Começar")'); await pag.waitForSelector('h2:text-is("Giro")', { timeout: 40000 });
aj = await S('/ajustes');
T('calibração: tabela de velocidade', aj.cms50 > 0 && aj.cms25 <= aj.cms50 && aj.cms50 < aj.cms75 && aj.cms75 < aj.cms100, [aj.cms25, aj.cms50, aj.cms75, aj.cms100].join(' '));
await pag.click('button:text-is("Começar")'); await pag.waitForSelector('h2:text-is("Pronto!")', { timeout: 40000 });
await foto('4_calibrado');
aj = await S('/ajustes');
T('calibração completa (6 partes)', (aj.calibrado & 63) === 63, aj.calibrado);
await pag.click('button:text-is("Fechar")');
// 2b) calibrar sozinho pelo giroscópio: tanque com a esteira direita invertida e os lados trocados, ajustes apagados
{
  const ajAntes = await S('/ajustes');
  await S('/ajustes/padrao'); await S('/sim/config?invEsq=0&invDir=1&troca=1'); await S('/sim/poe?x=200&y=150&h=0'); await espera(800);
  await pag.click('.card b:text-is("Calibrar o tanque")');
  await pag.click('button:text-is("Começar")');
  await pag.waitForSelector('.cal-medida:has-text("Pronto!")', { timeout: 120000 }).catch(() => {});
  const msg = await pag.textContent('.cal-medida');
  T('calibrar sozinho: termina', /Pronto!/.test(msg), msg.slice(0, 160));
  T('calibrar sozinho: confere 90°', /deu (8[2-9]|9[0-8])°/.test(msg), (/deu (-?\d+)°/.exec(msg) || [])[1]);
  await S('/sim/poe?x=200&y=150&h=0'); await espera(800);
  const a = await S('/sim/estado');
  await S('/dirige?f=55&g=0'); await espera(900); await S('/para'); await espera(500);
  const b = await S('/sim/estado');
  const fr = Math.sin(a.h * Math.PI / 180) * (b.x - a.x) + Math.cos(a.h * Math.PI / 180) * (b.y - a.y);
  T('calibrar sozinho: anda para frente', fr > 5, fr.toFixed(0) + ' cm');
  const h0 = (await S('/sim/estado')).h; await S('/gira?graus=90'); await espera(3500);
  const g = dif((await S('/sim/estado')).h, h0);
  T('calibrar sozinho: gira 90° para a direita', Math.abs(g - 90) < 8, g.toFixed(1) + '°');
  const aj2 = await S('/ajustes');
  T('calibrar sozinho: força mínima medida', aj2.forcaMinEsq > 25 && aj2.forcaMinDir > 25, aj2.forcaMinEsq + ' / ' + aj2.forcaMinDir);
  // volta o tanque virtual como estava para o resto dos testes
  await S('/sim/config?invEsq=1&invDir=0&troca=0');
  for (const k of ['invEsq', 'invDir', 'trocaLados', 'forcaMinEsq', 'forcaMinDir', 'cms25', 'cms50', 'cms75', 'cms100', 'ms360', 'calibrado']) await S('/ajuste?k=' + k + '&v=' + ajAntes[k]);
}
await pag.click('button:text-is("Fechar")');
await pag.click('#voltaMenu');
T('menu fecha com voltar', !(await pag.isVisible('#menu')));

// 3) faz primeiro, fala depois: a ferramenta so responde quando o giro acabou, com o "pronto"
await S('/sim/poe?x=200&y=150&h=0'); await espera(400);
let h0 = (await S('/sim/estado')).h;
manda({ type: 'stt', text: 'gira um pouquinho para a direita' }); await espera(200);
const r1 = await mcp('tools/call', { name: 'self.tanque.girar', arguments: { graus: 90 } });
const naResposta = dif((await S('/sim/estado')).h, h0);
T('IA: só responde depois de girar', Math.abs(naResposta - 90) < 6, naResposta.toFixed(1) + '°');
T('IA: resposta é o "pronto"', /Pronto, girei 90 graus para a direita/.test(r1.result.content[0].text), r1.result.content[0].text.slice(0, 70));
manda({ type: 'tts', state: 'start' }); manda({ type: 'tts', state: 'sentence_start', text: 'Pronto, girei 90 graus!' }); await espera(600); manda({ type: 'tts', state: 'stop' }); await espera(800);
// tique no meio de um pedido: o tique cede a vez (antes o /dirige do fim do tique virava "outro movimento" e o giro parava calado)
for (const [nomeT, gr] of [['tremidinha', 91], ['cachorroMolhado', 92], ['impaciente', 93]]) {
  await S('/sim/poe?x=200&y=150&h=0'); await espera(400);
  const h1 = (await S('/sim/estado')).h;
  await pag.evaluate(n => { window.amiguinho.tique(n); }, nomeT); await espera(120);
  const rT = await mcp('tools/call', { name: 'self.tanque.girar', arguments: { graus: gr } });
  const g = dif((await S('/sim/estado')).h, h1), txT = rT.result.content[0].text;
  T('tique ' + nomeT + ' no meio: o giro pedido vai até o fim', Math.abs(g - gr) < 12 && /Pronto/.test(txT), g.toFixed(1) + '° ' + txT.slice(0, 40));
  manda({ type: 'tts', state: 'start' }); manda({ type: 'tts', state: 'stop' }); await espera(1500);
}
// frase direta: corta a IA, gira e o proprio app fala o "pronto" no fim
await S('/sim/poe?x=200&y=150&h=0'); await espera(400);
h0 = (await S('/sim/estado')).h;
let antesD = xz.recebidos.length;
manda({ type: 'stt', text: 'Vira para a esquerda' }); await espera(300);
manda({ type: 'tts', state: 'start' }); manda({ type: 'tts', state: 'sentence_start', text: 'Vou virar para a esquerda!' });
await esperaParar(); manda({ type: 'tts', state: 'stop' }); await espera(600);
const novosD = xz.recebidos.slice(antesD);
const girouD = dif((await S('/sim/estado')).h, h0);
T('frase direta: corta o anúncio da IA', novosD.some(o => o.type === 'abort'), novosD.map(o => o.type).join(','));
T('frase direta: gira 90° para a esquerda', Math.abs(girouD + 90) < 6, girouD.toFixed(1) + '°');
const prontoD = novosD.filter(o => o.type === 'listen' && o.state === 'detect').map(o => o.text).join(' | ');
T('frase direta: fala "pronto" depois de girar', /Pronto, girei 90 graus para a esquerda/.test(prontoD), prontoD.slice(0, 120));
manda({ type: 'tts', state: 'start' }); manda({ type: 'tts', state: 'stop' }); await espera(500);
// "gire trezentos e sessenta graus" e "faz uma dancinha": comecam NA HORA, junto com a fala da IA
for (const [dito, nome] of [['Amiguinho, gire trezentos e sessenta graus.', 'giro 360'], ['Faz uma dancinha!', 'dancinha']]) {
  await S('/sim/poe?x=200&y=150&h=0'); await espera(400);
  const ant = xz.recebidos.length, hA = (await S('/sim/estado')).h;
  manda({ type: 'stt', text: dito }); manda({ type: 'tts', state: 'start' }); manda({ type: 'tts', state: 'sentence_start', text: 'Estou fazendo!' });
  await espera(900);
  const mov = (await S('/estado')).mov;
  T(nome + ': começa na hora (sem esperar a fala)', mov !== 'parado', mov);
  manda({ type: 'tts', state: 'stop' });
  await esperaParar(30000);
  // o "pronto" sai pela fila de voz: pode esperar ate ~1,5 s se o microfone (falso, com bipes) parecer gente falando
  const detects = () => xz.recebidos.slice(ant).filter(o => o.type === 'listen' && o.state === 'detect').map(o => o.text).join(' | ');
  for (let i = 0; i < 20 && !/Pronto, (girei 360 graus|dancei)/.test(detects()); i++) await espera(200);
  const fim = detects();
  T(nome + ': fala o "pronto" no fim', /Pronto, (girei 360 graus|dancei)/.test(fim), fim.slice(0, 100));
  if (nome === 'giro 360') { const v = dif((await S('/sim/estado')).h, hA); T('giro 360: volta completa', Math.abs(v) < 8, v.toFixed(1) + '°'); }
  manda({ type: 'tts', state: 'start' }); manda({ type: 'tts', state: 'stop' }); await espera(500);
}

// 4) "para!" direto (sem esperar a IA)
manda({ type: 'stt', text: 'anda para frente um metro e meio' }); await espera(200);
const andarR = mcp('tools/call', { name: 'self.tanque.andar', arguments: { cm: 150 } });   // responde so no fim
let andando = '';
for (let i = 0; i < 20 && andando !== 'anda'; i++) { await espera(150); andando = (await S('/estado')).mov; }
manda({ type: 'stt', text: 'Para!' }); await espera(500);
T('"para!" para na hora', andando === 'anda' && (await S('/estado')).mov === 'parado', andando);
const andarTxt = (await andarR).result.content[0].text;
// re reta: o app dirige a re pelo giroscopio
{
  await S('/sim/poe?x=200&y=250&h=0'); await espera(500);
  const a0 = await S('/sim/estado');
  manda({ type: 'stt', text: 'anda para trás um metro' }); await espera(300);
  await esperaParar(20000); await espera(600);
  const a1 = await S('/sim/estado');
  T('ré reta: anda ~1 m para trás', a0.y - a1.y > 70 && a0.y - a1.y < 130, (a0.y - a1.y).toFixed(0) + ' cm');
  T('ré reta: sem entortar', Math.abs(dif(a1.h, a0.h)) < 6 && Math.abs(a1.x - a0.x) < 10, `rumo ${dif(a1.h, a0.h).toFixed(1)}°, lado ${(a1.x - a0.x).toFixed(1)} cm`);
  manda({ type: 'tts', state: 'start' }); manda({ type: 'tts', state: 'stop' }); await espera(400);
}
T('andar cancelado não diz "pronto"', !/Pronto/.test(andarTxt), andarTxt.slice(0, 60));

// 5) mapa: marca a arvore, vai embora, "cade a arvore?" e ele volta la
await S('/sim/poe?x=120&y=60&h=0'); await espera(300);
await conversa('anda um pouco', [['self.tanque.andar', { cm: 80 }]], 'Ok', 300); await esperaAtividade();
const sA = await S('/sim/estado');
const arvore = { x: sA.x + Math.sin(sA.h * Math.PI / 180) * 30, y: sA.y + Math.cos(sA.h * Math.PI / 180) * 30 };
manda({ type: 'stt', text: 'A árvore de Natal fica aqui' }); await espera(500);
T('marca a árvore pela frase direta', await A(() => !!amiguinho.memoria.lugar('árvore de natal')));
await conversa('vai passear', [['self.tanque.girar', { graus: 150 }]], 'Ok', 300); await esperaAtividade();
await conversa('', [['self.tanque.andar', { cm: 90 }]], 'Ok', 300); await esperaAtividade();
await conversa('', [['self.tanque.girar', { graus: -70 }]], 'Ok', 300); await esperaAtividade();
await conversa('', [['self.tanque.andar', { cm: 60 }]], 'Ok', 300); await esperaAtividade();
const longe = Math.hypot((await S('/sim/estado')).x - arvore.x, (await S('/sim/estado')).y - arvore.y);
const rIr = await conversa('Cadê a árvore de Natal?', [['self.mapa.ir_ate', { nome: 'árvore de natal' }]], 'Vou lá!', 800);
await esperaAtividade();
const sB = await S('/sim/estado'), perto = Math.hypot(sB.x - arvore.x, sB.y - arvore.y);
T('"cadê a árvore?" vai até ela', perto < 40, `estava a ${longe.toFixed(0)} cm, ficou a ${perto.toFixed(0)} cm`);
T('ir_ate não chama duas vezes (frase direta + IA)', /já estou/.test(rIr[0].result.content[0].text), rIr[0].result.content[0].text.slice(0, 40));

// 6) com uma pessoa no caminho: desvia
await S('/sim/poe?x=200&y=60&h=0'); await espera(300);
await A(() => { const p = amiguinho.tanque.pose, r = p.rumo * Math.PI / 180; amiguinho.memoria.guardaLugar('porta', { x: p.x + Math.sin(r) * 200, y: p.y + Math.cos(r) * 200 }); });   // 2 m na frente
await S('/sim/pessoa?x=200&y=150');
const p0 = { ...(await S('/sim/estado')) };
await conversa('vai até a porta', [['self.mapa.ir_ate', { nome: 'porta' }]], 'Indo', 300);
await esperaAtividade();
const sC = await S('/sim/estado'), alvoC = { x: p0.x, y: p0.y + 200 };
T('desvia de quem está no caminho e chega', Math.hypot(sC.x - alvoC.x, sC.y - alvoC.y) < 45, `ficou a ${Math.hypot(sC.x - alvoC.x, sC.y - alvoC.y).toFixed(0)} cm`);
await S('/sim/pessoa?x=-1');

// 7) seguir: a "camera" ve a pessoa do tanque virtual (geometria), o tanque vira e chega perto
let pessoa = { x: 300, y: 120 };
await S('/sim/poe?x=150&y=100&h=0'); await S('/sim/pessoa?x=' + pessoa.x + '&y=' + pessoa.y);
let segue = true, modo = 'pessoa', extraCena = {}, altRosto = 100, oculto = false;
let pessoa2 = null;   // outra pessoa (so na camera), para ver se ele nao troca de alvo
function vista(p, md, s, e, rostos, objetos, poses) {
  const dx = p.x - s.x, dy = p.y - s.y, d = Math.hypot(dx, dy) - 15;
  const ang = dif(Math.atan2(dx, dy) * 180 / Math.PI, s.h);
  if (!(Math.abs(ang) < 32 && d > 10)) return;
  // camera a 20 cm do chao; rosto a 100 cm, corpo de 0 a 110 cm. y na imagem pela inclinacao do rosto (servo)
  const inclina = (e.rosto - 50) / 100 * 60, Y = alt => 0.5 - (Math.atan2(alt - 20, d) * 180 / Math.PI - inclina) / 48;
  const x = 0.5 + ang / 65, yr = Y(md === 'pessoa2' ? 100 : altRosto);
  if (md === 'bola') { const yb = Y(15); if (yb > 0 && yb < 1) objetos.push({ rotulo: 'sports ball', nome: 'bola', score: 0.8, x, y: yb, w: Math.min(1, 25 / d), h: 25 / d }); return; }
  if (md === 'pose') {   // de costas e sem o detector de corpo: so a pose, com as partes que cabem na imagem
    const P = alt => { const y = Y(alt); return y > 0 && y < 1 ? { x, y } : null; };
    const ombros = P(85), quadril = P(55), joelhos = P(30), pes = P(5), lw = 36 / (d * 1.2);
    const pts = [ombros, quadril, joelhos, pes].filter(Boolean);
    if (pts.length) poses.push({ rosto: null, ombros, quadril, joelhos, pes, corpo: ombros && quadril ? { x, y: (ombros.y + quadril.y) / 2 } : null,
      pernas: joelhos || pes, larguraOmbros: ombros ? lw : 0, larguraQuadril: quadril ? lw * 0.8 : 0, canela: joelhos && pes ? pes.y - joelhos.y : 0,
      caixa: { x, y: (Math.min(...pts.map(q => q.y)) + Math.max(...pts.map(q => q.y))) / 2, w: lw, h: Math.max(...pts.map(q => q.y)) - Math.min(...pts.map(q => q.y)) } });
    return;
  }
  if (md !== 'corpo' && yr > 0.05 && yr < 0.95) rostos.push({ x, y: yr, w: Math.min(0.9, 12 / d), h: 12 / d, nome: '' });
  const topo = Math.max(0, Y(110)), base = Math.min(1, Y(0));
  if (base - topo > 0.1) objetos.push({ rotulo: 'person', nome: 'pessoa', score: 0.9, x, y: (topo + base) / 2, w: Math.min(1, 31 / d), h: base - topo });
}
const camera = (async () => {
  while (segue) {
    const s = await S('/sim/estado'), e = await S('/estado');
    const rostos = [], objetos = [], poses = [];
    if (!oculto) vista(pessoa, modo, s, e, rostos, objetos, poses);
    if (pessoa2) vista(pessoa2, 'pessoa2', s, e, rostos, objetos, poses);
    await A(c => amiguinho.injeta(c, 1e9), { rostos, objetos, poses, ...extraCena });
    await espera(120);
  }
})();
await conversa('me segue', [['self.tanque.seguir', { alvo: 'eu' }]], 'Vou te seguir!', 300);
await espera(9000);
let s7 = await S('/sim/estado'), e7 = await S('/estado');
let d7 = Math.hypot(pessoa.x - s7.x, pessoa.y - s7.y) - 15, a7 = dif(Math.atan2(pessoa.x - s7.x, pessoa.y - s7.y) * 180 / Math.PI, s7.h);
T('seguir: vira para a pessoa', Math.abs(a7) < 15, a7.toFixed(0) + '°');
T('seguir: chega na distância certa (60 cm)', Math.abs(d7 - 60) < 25, d7.toFixed(0) + ' cm');
T('seguir: levanta o rosto para ver a pessoa', e7.rosto > 55, 'rosto ' + e7.rosto);
pessoa = { x: 150, y: 220 }; await S('/sim/pessoa?x=150&y=220');
await espera(12000);
s7 = await S('/sim/estado'); d7 = Math.hypot(pessoa.x - s7.x, pessoa.y - s7.y) - 15; a7 = dif(Math.atan2(pessoa.x - s7.x, pessoa.y - s7.y) * 180 / Math.PI, s7.h);
T('seguir: a pessoa mudou de lugar e ele foi atrás', Math.abs(a7) < 20 && d7 < 95, `${a7.toFixed(0)}°, ${d7.toFixed(0)} cm`);
// sai do campo de visao pela direita, andando: ele deve procurar primeiro para a direita
{
  const s0 = await S('/sim/estado'), r = s0.h * Math.PI / 180;
  const pos = ang => { const a = (s0.h + ang) * Math.PI / 180; return { x: s0.x + Math.sin(a) * 90, y: s0.y + Math.cos(a) * 90 }; };
  for (const ang of [5, 15, 25]) { pessoa = pos(ang); await S(`/sim/pessoa?x=${pessoa.x}&y=${pessoa.y}`); await espera(160); }
  pessoa = pos(100); await S(`/sim/pessoa?x=${pessoa.x}&y=${pessoa.y}`);
  await espera(2600);
  const s1 = await S('/sim/estado'), virou = dif(s1.h, s0.h);
  T('seguir: perdeu pela direita e procurou à direita', virou > 20, virou.toFixed(0) + '°');
  await espera(6000);
  const s2 = await S('/sim/estado'), a2 = dif(Math.atan2(pessoa.x - s2.x, pessoa.y - s2.y) * 180 / Math.PI, s2.h);
  T('seguir: achou de novo', Math.abs(a2) < 25, a2.toFixed(0) + '°');
}
await foto('5_seguindo');
manda({ type: 'stt', text: 'chega' }); await espera(500);
T('seguir: para com "chega"', !(await A(() => amiguinho.acoes.atividade.nome)) && (await S('/estado')).mov === 'parado');
// seguir uma coisa: a bola (no lugar da pessoa, baixinha)
modo = 'bola'; pessoa = { x: 280, y: 200 }; await S('/sim/pessoa?x=280&y=200'); await espera(300);
await conversa('segue a bola', [['self.tanque.seguir', { alvo: 'a bola' }]], 'Oba, a bola!', 300);
await espera(10000);
s7 = await S('/sim/estado'); e7 = await S('/estado'); d7 = Math.hypot(pessoa.x - s7.x, pessoa.y - s7.y) - 15; a7 = dif(Math.atan2(pessoa.x - s7.x, pessoa.y - s7.y) * 180 / Math.PI, s7.h);
T('seguir a bola: vira para ela, chega perto e abaixa o rosto', Math.abs(a7) < 20 && d7 < 90 && e7.rosto < 50, `${a7.toFixed(0)}°, ${d7.toFixed(0)} cm, rosto ${e7.rosto}`);
manda({ type: 'stt', text: 'para' }); await espera(500);
// 7b) seguir só pelo corpo (de costas: sem rosto), sem passar do limite de distância
{
  manda({ type: 'stt', text: 'Para!' }); await espera(800);
  modo = 'corpo';
  const s0 = await S('/sim/estado'), r = (s0.h + 10) * Math.PI / 180;
  pessoa = { x: s0.x + Math.sin(r) * 200, y: s0.y + Math.cos(r) * 200 }; await S(`/sim/pessoa?x=${pessoa.x}&y=${pessoa.y}`);
  await espera(500);
  await conversa('me segue', [['self.tanque.seguir', { alvo: 'eu' }]], 'Vou te seguir!', 300);
  let minD = 999;
  for (let i = 0; i < 40; i++) { const s = await S('/sim/estado'); minD = Math.min(minD, Math.hypot(pessoa.x - s.x, pessoa.y - s.y) - 15); await espera(300); }
  const sC = await S('/sim/estado'), dC = Math.hypot(pessoa.x - sC.x, pessoa.y - sC.y) - 15, aC = dif(Math.atan2(pessoa.x - sC.x, pessoa.y - sC.y) * 180 / Math.PI, sC.h);
  T('seguir pelo corpo (sem rosto): chega perto', Math.abs(aC) < 20 && dC < 130, `${aC.toFixed(0)}°, ${dC.toFixed(0)} cm`);
  T('seguir pelo corpo: não passa do limite (60 cm - 15)', minD > 40, 'mais perto: ' + minD.toFixed(0) + ' cm');
  manda({ type: 'stt', text: 'Para!' }); await espera(800);
  modo = 'pessoa';
}
// 7c) simulações da previsão: pessoa andando em volta, sumindo atrás de algo, sentando; bola rolando
{
  const rodaEm = async (cx, cy, raio, ang0, vel, segs, cada) => {   // move o alvo em círculo em volta de (cx, cy), vel em graus/s
    const t0 = Date.now(); let erros = [];
    while (Date.now() - t0 < segs * 1000) {
      const a = (ang0 + vel * (Date.now() - t0) / 1000) * Math.PI / 180;
      pessoa = { x: cx + Math.sin(a) * raio, y: cy + Math.cos(a) * raio }; await S(`/sim/pessoa?x=${pessoa.x}&y=${pessoa.y}`);
      if (cada) await cada(Date.now() - t0);
      const s = await S('/sim/estado'); erros.push(Math.abs(dif(Math.atan2(pessoa.x - s.x, pessoa.y - s.y) * 180 / Math.PI, s.h)));
      await espera(100);
    }
    return erros;
  };
  manda({ type: 'stt', text: 'Para!' }); await espera(800);
  modo = 'pessoa'; altRosto = 100; oculto = false;
  await espera(6000);   // o mesmo pedido logo depois de parar e tratado como repeticao da IA
  let s0 = await S('/sim/estado');
  const h0 = s0.h;
  let a0 = h0;
  pessoa = { x: s0.x + Math.sin(a0 * Math.PI / 180) * 120, y: s0.y + Math.cos(a0 * Math.PI / 180) * 120 }; await S(`/sim/pessoa?x=${pessoa.x}&y=${pessoa.y}`);
  await espera(400);
  await conversa('me segue', [['self.tanque.seguir', { alvo: 'eu' }]], 'Vou te seguir!', 300);
  await espera(2500);
  s0 = await S('/sim/estado');
  // a) anda em volta dele a 30°/s por 8 s
  const ang0 = Math.atan2(pessoa.x - s0.x, pessoa.y - s0.y) * 180 / Math.PI;
  let er = await rodaEm(s0.x, s0.y, 120, ang0, 30, 8);
  const med = er.slice(10).reduce((a, b) => a + b, 0) / Math.max(1, er.length - 10), pior = Math.max(...er.slice(10));
  T('previsão: pessoa andando em volta (30°/s), mantém no meio', med < 15 && pior < 30, `erro médio ${med.toFixed(0)}°, pior ${pior.toFixed(0)}°`);
  // b) some atrás de algo por 1,5 s andando a 35°/s e reaparece: ele continuou virando para onde ela ia
  s0 = await S('/sim/estado');
  const ang1 = Math.atan2(pessoa.x - s0.x, pessoa.y - s0.y) * 180 / Math.PI;
  let errReap = null;
  er = await rodaEm(s0.x, s0.y, 120, ang1, 35, 4.5, async ms => {
    if (ms > 1500 && ms < 3000) oculto = true;
    else if (oculto) { oculto = false; const s = await S('/sim/estado'); errReap = Math.abs(dif(Math.atan2(pessoa.x - s.x, pessoa.y - s.y) * 180 / Math.PI, s.h)); }
  });
  oculto = false;
  T('previsão: sumiu atrás de algo e reapareceu perto de onde ele estava olhando', errReap !== null && errReap < 32, 'ao reaparecer: ' + (errReap ?? -1).toFixed(0) + '° (a câmera vê ±31°)');
  T('previsão: segue de novo depois', er[er.length - 1] < 20, er[er.length - 1].toFixed(0) + '°');
  // c) a pessoa senta (rosto de 100 cm para 45 cm): a cabeça abaixa, sempre dentro de 0..100
  await S(`/sim/pessoa?x=${pessoa.x}&y=${pessoa.y}`);
  await espera(2500);
  const rosto1 = (await S('/estado')).rosto;
  altRosto = 45; await espera(4000);
  const rosto2 = (await S('/estado')).rosto;
  T('previsão: pessoa sentou e a cabeça abaixou (dentro dos limites)', rosto2 < rosto1 - 5 && rosto2 >= 0 && rosto2 <= 100, `cabeça ${rosto1} -> ${rosto2}`);
  altRosto = 100;
  manda({ type: 'stt', text: 'Para!' }); await espera(800);
  // d) bola rolando de lado a 25°/s
  modo = 'bola';
  await espera(6000);
  s0 = await S('/sim/estado');
  pessoa = { x: s0.x + Math.sin(s0.h * Math.PI / 180) * 110, y: s0.y + Math.cos(s0.h * Math.PI / 180) * 110 }; await S(`/sim/pessoa?x=${pessoa.x}&y=${pessoa.y}`);
  await espera(400);
  await conversa('segue a bola', [['self.tanque.seguir', { alvo: 'a bola' }]], 'Oba, a bola!', 300);
  await espera(2000);
  s0 = await S('/sim/estado');
  er = await rodaEm(s0.x, s0.y, 110, Math.atan2(pessoa.x - s0.x, pessoa.y - s0.y) * 180 / Math.PI, -25, 7);
  const medB = er.slice(10).reduce((a, b) => a + b, 0) / Math.max(1, er.length - 10);
  T('previsão: bola rolando de lado, mantém no meio', medB < 15, `erro médio ${medB.toFixed(0)}°`);
  manda({ type: 'stt', text: 'Para!' }); await espera(800);
  modo = 'pessoa';
}
// 7d) partes do corpo, duas pessoas, ver e seguir sozinho
{
  manda({ type: 'stt', text: 'Para!' }); await espera(800); await espera(6000);
  // a) só as pernas aparecem (de perto, a câmera baixa): vira para elas e levanta a cabeça para achar o resto
  modo = 'pose'; oculto = false;
  let s0 = await S('/sim/estado');
  await S('/rosto?pos=30');
  const rP = (s0.h + 20) * Math.PI / 180;
  pessoa = { x: s0.x + Math.sin(rP) * 90, y: s0.y + Math.cos(rP) * 90 }; await S(`/sim/pessoa?x=${pessoa.x}&y=${pessoa.y}`);
  await espera(600);
  const cab0 = (await S('/estado')).rosto;
  await conversa('me segue', [['self.tanque.seguir', { alvo: 'eu' }]], 'Vou te seguir!', 300);
  await espera(5000);
  let sP = await S('/sim/estado'), eP = await S('/estado');
  const aP = dif(Math.atan2(pessoa.x - sP.x, pessoa.y - sP.y) * 180 / Math.PI, sP.h);
  T('partes: vendo só as pernas, vira para a pessoa', Math.abs(aP) < 12, aP.toFixed(0) + '°');
  T('partes: só pernas, levanta a cabeça para achar o resto (dentro dos limites)', eP.rosto > cab0 + 10 && eP.rosto <= 100, `cabeça ${cab0} -> ${eP.rosto}`);
  // b) duas pessoas: segue a primeira e não troca quando aparece outra do lado
  modo = 'pessoa';
  await espera(2500);
  s0 = await S('/sim/estado');
  const r2 = (s0.h + 22) * Math.PI / 180;
  pessoa2 = { x: s0.x + Math.sin(r2) * 110, y: s0.y + Math.cos(r2) * 110 };
  const rA = (s0.h - 15) * Math.PI / 180;
  pessoa = { x: s0.x + Math.sin(rA) * 100, y: s0.y + Math.cos(rA) * 100 }; await S(`/sim/pessoa?x=${pessoa.x}&y=${pessoa.y}`);
  await espera(4000);
  sP = await S('/sim/estado');
  const aA = dif(Math.atan2(pessoa.x - sP.x, pessoa.y - sP.y) * 180 / Math.PI, sP.h);
  T('duas pessoas: continua com a mesma, não troca pela outra', Math.abs(aA) < 12, `alvo a ${aA.toFixed(0)}°`);
  pessoa2 = null;
  manda({ type: 'stt', text: 'Para!' }); await espera(800);
  // c) viu alguém, à toa: olha e segue sozinho
  await espera(6000);   // pedido igual logo depois de parar conta como repeticao
  await A(() => { amiguinho.cfg.segueQuemVe = true; amiguinho.acoes.atividade.parouEm = 0; });
  await espera(3000);
  T('viu alguém: começa a seguir sozinho', (await A(() => amiguinho.acoes.atividade.nome)) === 'seguir', await A(() => amiguinho.acoes.atividade.nome));
  await A(() => { amiguinho.cfg.segueQuemVe = false; });
  manda({ type: 'stt', text: 'Para!' }); await espera(800);
  // d) "eu sou o Pedro" com um rosto na frente: tenta gravar o rosto no próprio app
  { const sF = await S('/sim/estado'); pessoa = { x: sF.x + Math.sin(sF.h * Math.PI / 180) * 120, y: sF.y + Math.cos(sF.h * Math.PI / 180) * 120 }; await S(`/sim/pessoa?x=${pessoa.x}&y=${pessoa.y}`); await S('/rosto?pos=65'); await espera(1500); }
  const aR = xz.recebidos.length;
  manda({ type: 'stt', text: 'eu sou o Pedro' }); await espera(9000);
  const fR = xz.recebidos.slice(aR).filter(o => o.type === 'listen' && o.state === 'detect').map(o => o.text).join(' | ');
  T('apresentação: "eu sou o Pedro" grava o rosto no app', /Pedro/.test(fR), fR.slice(0, 160));
  const aQ = xz.recebidos.length;
  manda({ type: 'stt', text: 'quem sou eu' }); await espera(2500);
  const fQ = xz.recebidos.slice(aQ).filter(o => o.type === 'listen' && o.state === 'detect').map(o => o.text).join(' | ');
  T('"quem sou eu?": reconhece pelo app e conta para a IA', /reconheceu o rosto/.test(fQ), fQ.slice(0, 160));
}
// 8) baba eletronica: fica longe (distancia minima), ensina a falar e toca musiquinha
manda({ type: 'stt', text: 'Para!' }); await espera(800);
{
  modo = 'pessoa';
  const s0 = await S('/sim/estado'), r = s0.h * Math.PI / 180;
  pessoa = { x: s0.x + Math.sin(r) * 80, y: s0.y + Math.cos(r) * 80 }; await S(`/sim/pessoa?x=${pessoa.x}&y=${pessoa.y}`);
  await espera(400);
  await A(() => { amiguinho.acoes.atividade.parouEm = 0; });
  manda({ type: 'stt', text: 'Liga a babá' }); await espera(9000);
  const sB = await S('/sim/estado'), dB = Math.hypot(pessoa.x - sB.x, pessoa.y - sB.y) - 15;
  T('babá: liga pela voz', (await A(() => amiguinho.acoes.atividade.nome)) === 'babá', await A(() => amiguinho.acoes.atividade.nome));
  T('babá: se afasta até a distância mínima (120 cm)', dB > 100, dB.toFixed(0) + ' cm');
  const antesE = xz.recebidos.length;
  manda({ type: 'stt', text: 'Ensina a falar papai' }); await espera(7000);
  const ens = xz.recebidos.slice(antesE).filter(o => o.type === 'listen' && o.state === 'detect').map(o => o.text).join(' | ');
  T('babá: ensina a falar papai', /papai/i.test(ens) && /Lívia/.test(ens), ens.slice(0, 140));
  manda({ type: 'stt', text: 'Toca uma musiquinha' }); await espera(800);
  T('babá: toca musiquinha (sem Spotify)', !!(await A(() => amiguinho.musiquinha())), await A(() => amiguinho.musiquinha()));
  T('babá: continua cuidando enquanto toca', (await A(() => amiguinho.acoes.atividade.nome)) === 'babá', '');
  manda({ type: 'stt', text: 'Para!' }); await espera(800);
  T('babá: "para" encerra', (await A(() => amiguinho.acoes.atividade.nome)) === '' && !(await A(() => amiguinho.musiquinha())), '');
}
// 8b) procurar pessoa rapido: viu a pessoa na frente-direita, virou de costas; "procura alguém" vira direto para onde viu
{
  modo = 'pessoa';
  const s0 = await S('/sim/estado'), r = (s0.h + 25) * Math.PI / 180;
  pessoa = { x: s0.x + Math.sin(r) * 130, y: s0.y + Math.cos(r) * 130 }; await S(`/sim/pessoa?x=${pessoa.x}&y=${pessoa.y}`);
  await espera(1500);
  await conversa('gira 150 graus para a esquerda', [['self.tanque.girar', { graus: -150 }]], 'Lá vou eu!', 300);
  await espera(4500);
  let sP = await S('/sim/estado');
  const longe = Math.abs(dif(Math.atan2(pessoa.x - sP.x, pessoa.y - sP.y) * 180 / Math.PI, sP.h));
  const a0 = xz.recebidos.length, t0 = Date.now();
  manda({ type: 'stt', text: 'procura alguém' }); await espera(600);
  while (Date.now() - t0 < 15000 && (await A(() => amiguinho.acoes.atividade.nome)) === 'procurar') await espera(150);
  const tempo = Date.now() - t0;
  sP = await S('/sim/estado');
  const aP = dif(Math.atan2(pessoa.x - sP.x, pessoa.y - sP.y) * 180 / Math.PI, sP.h);
  const fP = xz.recebidos.slice(a0).filter(o => o.type === 'listen' && o.state === 'detect').map(o => o.text).join(' | ');
  T('procurar pessoa: estava de costas para ela', longe > 100, longe.toFixed(0) + '°');
  T('procurar pessoa: vira direto para onde viu e acha rápido (< 6 s)', Math.abs(aP) < 20 && tempo < 6000, `${aP.toFixed(0)}°, ${(tempo / 1000).toFixed(1)} s`);
  T('procurar pessoa: diz que achou', /ach/i.test(fP), fP.slice(0, 140));
}
// 8c) estátua: a pessoa mexe depois do "Estátua!" e ele pega; jokenpô: vê a mão e diz o que tirou
{
  const falas = a => xz.recebidos.slice(a).filter(o => o.type === 'listen' && o.state === 'detect').map(o => o.text).join(' | ');
  extraCena = { mexidas: [{ x: 0.5, quanto: 0.25 }] };
  let a0 = xz.recebidos.length;
  manda({ type: 'stt', text: 'vamos brincar de estátua' }); await espera(800);
  T('estátua: começa pela voz', (await A(() => amiguinho.acoes.atividade.nome)) === 'estátua', await A(() => amiguinho.acoes.atividade.nome));
  for (let i = 0; i < 40 && !/peguei|Mexeu|mexeu/.test(falas(a0)); i++) await espera(500);
  const fE = falas(a0);
  T('estátua: diz "Estátua!" e pega quem mexeu', /Estátua!/.test(fE) && /peguei|Mexeu|mexeu/i.test(fE), fE.slice(-160));
  const sE = await S('/sim/estado'), aE = dif(Math.atan2(pessoa.x - sE.x, pessoa.y - sE.y) * 180 / Math.PI, sE.h);
  T('estátua: depois da dança volta a olhar para a pessoa', Math.abs(aE) < 25, aE.toFixed(0) + '°');
  manda({ type: 'stt', text: 'Para!' }); await espera(800);
  T('estátua: "para" encerra e para a música', (await A(() => amiguinho.acoes.atividade.nome)) === '' && !(await A(() => amiguinho.musiquinha())), '');
  extraCena = { gestos: [{ gesto: 'pedra', score: 0.9, x: 0.5, y: 0.5 }] };
  a0 = xz.recebidos.length;
  manda({ type: 'stt', text: 'vamos jogar pedra papel e tesoura' }); await espera(800);
  for (let i = 0; i < 30 && !/tirei|tiraram|Empat|ganha de/.test(falas(a0)); i++) await espera(500);
  const fJ = falas(a0);
  T('jokenpô: vê a mão e diz o resultado', /tirei|tiraram|Empat|ganha de/.test(fJ), fJ.slice(-160));
  manda({ type: 'stt', text: 'Para!' }); await espera(800);
  extraCena = {};
}
segue = false; await camera; await S('/sim/pessoa?x=-1'); await A(() => amiguinho.injeta({}, 1e9));

// 8) memoria permanente: guarda, recarrega o app, lembra; copia de seguranca
await conversa('meu nome é Caio e eu gosto de dinossauros', [['self.memoria.lembrar', { fato: 'gosta de dinossauros', pessoa: 'Caio' }]], 'Legal!', 300);
await espera(3500);
await pag.reload(); await espera(1500); await A(() => amiguinho.injeta({}, 1e9)); await espera(1000);
const busca = await mcp('tools/call', { name: 'self.memoria.buscar', arguments: { assunto: 'Caio' } }).catch(() => null);
const lembrou = await A(() => amiguinho.memoria.busca('dinossauros').join(';'));
T('memória continua depois de reiniciar o app', /dinossauros/.test(lembrou), lembrou);
T('lugares do mapa continuam', await A(() => !!amiguinho.memoria.lugar('árvore de natal')));
T('cópia de segurança gravada', await A(() => /dinossauros/.test(localStorage.getItem('_copia') || '')));
for (let i = 0; i < 40 && await A(() => amiguinho.voz.estado) !== 'ouvindo'; i++) await espera(300);

// 9) vontades: pegar no colo -> reclama; nao repete a mesma frase em seguida
const antes = xz.recebidos.length;
await S('/sim/levanta?v=1'); await espera(2500); await S('/sim/levanta?v=0'); await espera(2000);
const falas = xz.recebidos.slice(antes).filter(o => o.type === 'listen' && o.state === 'detect').map(o => o.text);
T('pegar no colo: pede para voltar ao chão', falas.some(t => /coloca no chão|põe no chão/i.test(t)), falas.join(' | ').slice(0, 120));
// toquinho parado: ele reage
{
  await espera(3500);
  const a0 = xz.recebidos.length;
  await S('/sim/toque'); await espera(1800);
  const f2 = xz.recebidos.slice(a0).filter(o => o.type === 'listen' && o.state === 'detect').map(o => o.text);
  T('toquinho parado: ele reage', f2.some(t => /cutucou|estou ouvindo|susto|Toc toc|chamou|Tô aqui|Cutucou/.test(t)), f2.join(' | ').slice(0, 120));
}
// câmera: fotos seguidas são quadros novos (o vídeo fica na página; fora dela o Android congela o quadro)
{
  const r = await A(async () => { const a = await amiguinho.fotoNova(320, 0.6); await new Promise(z => setTimeout(z, 400)); const b = await amiguinho.fotoNova(320, 0.6); return { a: a.length, b: b.length, igual: a === b, naPagina: !!document.querySelector('body > video') }; });
  T('câmera: vídeo fica na página', r.naPagina, '');
  T('câmera: cada foto é um quadro novo', r.a > 1000 && r.b > 1000 && !r.igual, r);
}
// ensinar uma coisa: aprende, reconhece, continua depois de reiniciar (memória)
{
  const a0 = xz.recebidos.length;
  manda({ type: 'stt', text: 'Isso é a minha caneca.' }); await espera(7000);
  manda({ type: 'stt', text: 'O que é isso?' }); await espera(3000);
  const f4 = xz.recebidos.slice(a0).filter(o => o.type === 'listen' && o.state === 'detect').map(o => o.text);
  T('ensinar: aprende "isso é a minha caneca"', f4.some(t => /Aprendi|guardei/.test(t)), f4.join(' | ').slice(0, 160));
  T('ensinar: "o que é isso?" reconhece', f4.some(t => /sua caneca/.test(t) && /Isso é|Eu sei/.test(t)), f4.slice(-1).join('').slice(0, 120));
  T('ensinar: fica na memória', await A(() => !!amiguinho.memoria.coisa('caneca')), '');
}
// "o que você está vendo?": pergunta direto, com foto nova
{
  const a0 = xz.recebidos.length;
  manda({ type: 'stt', text: 'O que você está vendo?' }); await espera(2500);
  const f3 = xz.recebidos.slice(a0).filter(o => o.type === 'listen' && o.state === 'detect').map(o => o.text);
  T('"o que você está vendo" descreve na hora', f3.some(t => /foto nova/.test(t)), f3.join(' | ').slice(0, 160));
}
// tique: mexe e volta para o mesmo rumo
{
  await S('/sim/poe?x=200&y=150&h=30'); await espera(800);
  const h1 = (await S('/estado')).rumo;
  for (const nome of ['olhadinhaEsquerda', 'naoNao', 'espiaDeLado']) await A(n => amiguinho.tique(n), nome);
  await espera(600);
  const h2 = (await S('/estado')).rumo;
  T('tiques voltam para o rumo de antes', Math.abs(dif(h2, h1)) < 5, (h2 - h1).toFixed(1) + '°');
}
manda({ type: 'stt', text: 'Salve na memória que a Lívia gosta de girafas' }); await espera(800);
T('"salve na memória" guarda direto', (await A(() => amiguinho.memoria.busca('girafas').join(' '))).includes('girafas'), 'girafas');
const n1 = await A(() => { amiguinho.voz.diz('Teste de repetição'); amiguinho.voz.diz('Teste de repetição'); return 0; });
await espera(300);
const reps = xz.recebidos.filter(o => o.type === 'listen' && o.state === 'detect' && /Teste de repetição/.test(o.text)).length;
T('não repete a mesma frase', reps === 1, reps);

// 10) menu: fotos para conferir o visual
await pag.click('#abreMenu'); await espera(300); await foto('6_menu');
await pag.click('.card b:text-is("Mapa")'); await espera(800); await foto('7_mapa');
await pag.click('#voltaMenu'); await pag.click('.card b:text-is("Controle")'); await espera(300); await foto('8_controle');
await pag.click('#voltaMenu'); await pag.click('[data-aba=config]'); await pag.click('.card b:text-is("Jeito dele")'); await espera(200); await foto('9_jeito');

// Spotify: com as liberações, manda tocar por trás (sem abrir tela) e confirma depois
{
  const r = await conversa('toca Ivete Sangalo', [['self.musica.tocar', { busca: 'Ivete Sangalo' }]], 'Tá bom!', 300);
  const sp = await A(() => (window.spotifyDoTeste || []).filter(x => x.acao === 'toca').map(x => x.busca));
  T('Spotify: pede para tocar por trás', sp.some(b => /ivete sangalo/i.test(b)), sp.join(','));
  T('Spotify: confirma "coloquei"', /coloquei ivete sangalo/i.test(JSON.stringify(r)), JSON.stringify(r).slice(0, 120));
}
// música: controles funcionam por frase direta (mesmo com música tocando)
{
  manda({ type: 'stt', text: 'Próxima música' }); await espera(600);
  manda({ type: 'stt', text: 'Pausa' }); await espera(600);
  const nAntes = await A(() => (window.spotifyDoTeste || []).filter(x => x.acao === 'toca').length);
  manda({ type: 'stt', text: 'Toca Anitta' }); await espera(800);
  const sp = await A(() => (window.spotifyDoTeste || []).map(x => x.acao + ':' + (x.busca || '')));
  const nDepois = sp.filter(x => x.startsWith('toca:')).length;
  T('música: próxima e pausa', sp.includes('proxima:') && sp.includes('pausa:'), sp.slice(-6).join(','));
  T('música: "toca Anitta" direto', nDepois > nAntes && sp.includes('toca:anitta'), sp.slice(-3).join(','));
}
// encontrar: gira olhando até achar a planta, para e avisa
{
  await A(() => amiguinho.injeta({ rostos: [], objetos: [] }, 1e9));
  const a0 = xz.recebidos.length, h0 = (await S('/estado')).rumo;
  manda({ type: 'stt', text: 'Encontre a planta' }); await espera(3500);
  await A(() => amiguinho.injeta({ rostos: [], objetos: [{ rotulo: 'potted plant', nome: 'planta', score: 0.8, x: 0.5, y: 0.5, w: 0.2, h: 0.3 }] }, 1e9));
  await espera(4000);
  const h1 = (await S('/estado')).rumo;
  const f5 = xz.recebidos.slice(a0).filter(o => o.type === 'listen' && o.state === 'detect').map(o => o.text);
  T('encontrar: gira procurando', Math.abs(dif(h1, h0)) > 20, (h1 - h0).toFixed(0) + '°');
  T('encontrar: para e diz que encontrou', f5.some(t => /encontrei|Achei/i.test(t)), f5.join(' | ').slice(0, 140));
  T('encontrar: parou de girar', (await A(() => amiguinho.acoes.atividade.nome)) === '', '');
  await A(() => amiguinho.injeta({}, 1e9));
}
// sentidos do celular: batida, sacudida, queda, tombo (leituras do acelerometro injetadas)
// com o giroscopio da placa funcionando, o celular (em cima da cabeca que mexe) nao decide nada disso sozinho
{
  await S('/para'); await espera(1500);
  const sm = l => A(l => { const s = amiguinho.sentidos; let t = (s._t || 0); for (const [a, r, n] of l) for (let i = 0; i < n; i++) { t += 16; s.processa(a, r, t); } s._t = t; return { ...s.contagem }; }, l);
  await sm([[[0, 0, 9.81], [0, 0, 0], 130]]);
  const c0 = await sm([[[9.81, 0, 0], [0, 0, 0], 200], [[0, 14, 9.81], [0, 0, 0], 2], [[0, 0, 9.81], [0, 0, 0], 130]]);
  T('com a placa: celular inclinado pela cabeça não vira "caí de lado"', !c0.lado && await A(() => amiguinho.sentidos.virado) === '', c0);
  T('com a placa: tranco só no celular não vira pancada', !c0.pancada, c0);
}
{
  await S('/sim/config?imu=0'); await espera(1500);
  await S('/para'); await espera(1000);
  const amostras = (lista) => A(l => { const s = amiguinho.sentidos; let t = (s._t || 0); for (const [a, r, n] of l) for (let i = 0; i < n; i++) { t += 16; s.processa(a, r, t); } s._t = t; return { ...s.contagem }; }, lista);
  const quieto = (n, g = [0, 0, 9.81]) => [[g, [0, 0, 0], n]];
  const falas = ini => xz.recebidos.slice(ini).filter(o => o.type === 'listen' && o.state === 'detect').map(o => o.text).join(' | ');
  await amostras(quieto(130));
  T('sentidos: aprende o "para cima" parado', await A(() => amiguinho.sentidos.pronto));
  let i0 = xz.recebidos.length;
  let c = await amostras([[[0, 14, 9.81], [0, 0, 0], 2], ...quieto(40)]);
  await espera(2500);
  T('sentidos: pancada parado → reclama', c.pancada === 1 && /doeu|calma|precisava|bate/i.test(falas(i0)), falas(i0).slice(0, 100));
  await amostras(quieto(60));
  i0 = xz.recebidos.length;
  const sac = []; for (let k = 0; k < 12; k++) sac.push([[k % 2 ? 9 : -9, 0, 9.81], [0, 0, 0], 3], [[0, 0, 9.81], [0, 0, 0], 3]);
  c = await amostras([...sac, ...quieto(40)]);
  await espera(2500);
  T('sentidos: sacudida → "para de me sacudir"', c.sacudida >= 1 && /sacud|tonto|chocalho|larga/i.test(falas(i0)), falas(i0).slice(0, 100));
  T('sentidos: sacudida não vira pancada', (c.pancada || 0) === 1, c);
  await amostras(quieto(60));
  i0 = xz.recebidos.length;
  c = await amostras([[[0, 0, 0.5], [0, 0, 0], 12], [[0, 25, 30], [0, 0, 0], 2], ...quieto(40)]);
  await espera(2500);
  T('sentidos: queda → "tô caindo"', c.queda === 1 && /caindo|opa/i.test(falas(i0)), falas(i0).slice(0, 100));
  await amostras(quieto(60));
  i0 = xz.recebidos.length;
  c = await amostras(quieto(200, [9.81, 0, 0]));
  await espera(2500);
  T('sentidos: caído de lado → pede para desvirar', c.lado === 1 && /lado|tombei/i.test(falas(i0)) && await A(() => amiguinho.sentidos.virado) === 'lado', falas(i0).slice(0, 100));
  i0 = xz.recebidos.length;
  await amostras(quieto(200));
  await espera(2500);
  T('sentidos: desvirou → agradece', await A(() => amiguinho.sentidos.virado) === '' && /obrigado|valeu/i.test(falas(i0)), falas(i0).slice(0, 100));
  // andando: tranco forte = bateu (e para)
  await amostras(quieto(320)); await espera(1500);   // parado no chao uns segundos: o "me pegaram" do celular acaba
  T('sentidos: no chão de novo, o celular sai do "colo"', await A(() => !amiguinho.sentidos.pegoCelular));
  await S('/sim/poe?x=200&y=150&h=0'); await espera(300);
  await S('/anda?vel=50&ms=3000'); await espera(500);   // (o /dirige para sozinho em 0,6 s sem comando novo)
  i0 = xz.recebidos.length;
  c = await amostras([[[0, 22, 9.81], [0, 0, 0], 2], ...quieto(30)]);
  await espera(2500);
  T('sentidos: batida andando → "bati"', (c.bateuInvisivel || 0) + (c.bateuFrente || 0) === 1 && /bati|parede|freio|isso/i.test(falas(i0)), falas(i0).slice(0, 100));
  await S('/para'); await espera(300);
  await S('/sim/config?imu=1'); await espera(1000);
}
// voz: uma coisa de cada vez, so a voz do XiaoZhi, nao responde a si mesmo, memoria e correcoes
{
  for (let i = 0; i < 40 && await A(() => amiguinho.voz.estado) !== 'ouvindo'; i++) await espera(200);
  await espera(800);
  // ele esta falando: o que o app quer dizer espera terminar (nao vai por cima)
  manda({ type: 'tts', state: 'start' }); manda({ type: 'tts', state: 'sentence_start', text: 'Estou contando uma história comprida.' });
  await espera(200);
  const a0 = xz.recebidos.length;
  await A(() => amiguinho.voz.diz('Controle conectado. Bora!', { forca: true }));
  await espera(1200);
  const durante = xz.recebidos.slice(a0).filter(o => o.type === 'listen' && o.state === 'detect').length;
  T('fala do app espera ele terminar de falar', durante === 0, durante);
  manda({ type: 'tts', state: 'stop' });
  await espera(1800);
  const depois = xz.recebidos.slice(a0).filter(o => o.type === 'listen' && o.state === 'detect' && /Controle conectado/.test(o.text)).length;
  T('...e fala logo depois', depois === 1, depois);
  // reacao velha nao fica acumulando
  manda({ type: 'tts', state: 'start' }); manda({ type: 'tts', state: 'sentence_start', text: 'Outra fala comprida agora.' });
  await espera(200);
  const a1 = xz.recebidos.length;
  await A(() => amiguinho.voz.reage('alguém te deu uma pancada.', 'Ei! Isso doeu.', { validade: 1000 }));
  await espera(1800); manda({ type: 'tts', state: 'stop' }); await espera(1500);
  const velha = xz.recebidos.slice(a1).filter(o => o.type === 'listen' && o.state === 'detect' && /pancada/.test(o.text)).length;
  T('reação que perdeu a hora é descartada', velha === 0, velha);
  // ouviu a propria voz: nao responde a si mesmo
  await espera(800);
  const a2 = xz.recebidos.length;
  manda({ type: 'tts', state: 'start' }); manda({ type: 'tts', state: 'sentence_start', text: 'Hoje eu aprendi a dançar sozinho na sala.' }); await espera(300); manda({ type: 'tts', state: 'stop' });
  await espera(1200);
  manda({ type: 'stt', text: 'aprendi a dançar sozinho na sala' }); await espera(500);
  T('não responde à própria voz (eco)', xz.recebidos.slice(a2).some(o => o.type === 'abort'), xz.recebidos.slice(a2).map(o => o.type).join(','));
  manda({ type: 'tts', state: 'start' }); manda({ type: 'tts', state: 'stop' }); await espera(1500);
  // a pessoa responde repetindo um pedaco curto do que ele disse: isso NAO e eco
  manda({ type: 'tts', state: 'start' }); manda({ type: 'tts', state: 'sentence_start', text: 'Você gosta de sorvete de chocolate?' }); await espera(300); manda({ type: 'tts', state: 'stop' });
  await espera(1200);
  const a2b = xz.recebidos.length;
  manda({ type: 'stt', text: 'Sorvete de chocolate!' }); await espera(500);
  T('resposta curta da pessoa não é confundida com eco', !xz.recebidos.slice(a2b).some(o => o.type === 'abort'), xz.recebidos.slice(a2b).map(o => o.type).join(','));
  manda({ type: 'tts', state: 'start' }); manda({ type: 'tts', state: 'stop' }); await espera(1500);
  await A(() => amiguinho.acoes.para('teste'));
  // "alucinacao" do reconhecimento no barulho: nao responde
  const a2c = xz.recebidos.length;
  manda({ type: 'stt', text: 'Legendas pela comunidade Amara.org' }); await espera(500);
  T('frase inventada pelo ruído é ignorada', xz.recebidos.slice(a2c).some(o => o.type === 'abort'), xz.recebidos.slice(a2c).map(o => o.type).join(','));
  manda({ type: 'tts', state: 'start' }); manda({ type: 'tts', state: 'stop' }); await espera(1500);
  // correcoes de palavras
  await espera(800);
  await A(() => { amiguinho.cfg.correcoes = { 'xablau': 'girafa' }; });
  const a3 = xz.recebidos.length;
  manda({ type: 'stt', text: 'Você gosta de xablau?' }); await espera(600);
  const corr = xz.recebidos.slice(a3).filter(o => o.type === 'listen' && o.state === 'detect').map(o => o.text);
  T('correção: a IA recebe a palavra certa', corr.some(t => /gosta de girafa/.test(t)), corr.join(' | '));
  await A(() => { amiguinho.cfg.correcoes = {}; });
  manda({ type: 'tts', state: 'start' }); manda({ type: 'tts', state: 'stop' }); await espera(1200);
  // memoria persistente: o diario guarda a conversa e o XiaoZhi recebe o resumo ao conectar
  T('diário guarda a conversa', await A(() => amiguinho.memoria.diario().some(d => /girafa/.test(d.texto))));
  const a4 = xz.recebidos.length;
  xz.ws.close(); await espera(5000);
  for (let i = 0; i < 40 && await A(() => amiguinho.voz.estado) !== 'ouvindo'; i++) await espera(300);
  await espera(1500);
  const mem = xz.recebidos.slice(a4).filter(o => o.type === 'listen' && o.state === 'detect' && /MEMÓRIA/.test(o.text)).map(o => o.text);
  T('ao conectar, conta a memória para o XiaoZhi', mem.length === 1 && /Lívia|girafas|Caio/.test(mem[0]), (mem[0] || '').slice(0, 160));
  // rosto na tela: toque = cutucão, arrastar = carinho
  {
    await espera(1500);
    // eventos direto no rosto (algum painel do menu pode estar por cima na tela do teste)
    const toca = pontos => A(async ps => { const el = document.getElementById('olhos'); for (const [tipo, x, y, ms] of ps) { el.dispatchEvent(new PointerEvent(tipo, { clientX: x, clientY: y, bubbles: true, pointerId: 1 })); if (ms) await new Promise(r => setTimeout(r, ms)); } }, pontos);
    const a5 = xz.recebidos.length;
    await toca([['pointerdown', 300, 200, 80], ['pointerup', 300, 200, 0]]);
    await espera(2500);
    const f5 = xz.recebidos.slice(a5).filter(o => o.type === 'listen' && o.state === 'detect').map(o => o.text).join(' | ');
    T('tocar no rosto = cutucão (ele reage)', /cutucou/.test(f5), f5.slice(0, 120));
    const arrasta = [['pointerdown', 200, 200, 50]]; for (let k = 0; k < 16; k++) arrasta.push(['pointermove', k % 2 ? 400 : 200, 210, 120]);
    await toca(arrasta);
    const emo = await A(() => amiguinho.rosto ? amiguinho.rosto.emocao : document.body.dataset.emocao);
    await toca([['pointerup', 200, 210, 0]]);
    T('arrastar no rosto = carinho (olhos de amor)', emo === 'amor', emo);
    const pessoaComParenteses = await A(() => amiguinho.memoria.diario().filter(d => d.quem === 'pessoa' && d.texto.startsWith('(')).length);
    T('falas do app não entram no diário como fala da pessoa', pessoaComParenteses === 0, pessoaComParenteses);
    const lat = await A(() => amiguinho.voz.latencia());
    console.log('   latência do app (servidor de mentira):', JSON.stringify(lat));
  }
  T('nunca usa a voz genérica do celular', await A(() => (window.falasDoTeste || []).length) === 0, await A(() => (window.falasDoTeste || []).join(' | ')));
}
T('sem erros de JavaScript na página', erros.length === 0, erros.slice(0, 3).join(' | '));
console.log(`\n${ok} ok, ${falhas} falha(s)`);
await nav.close(); sim.kill(); www.close(); servXz.close();
process.exit(falhas ? 1 : 0);
