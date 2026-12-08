// MAPA DA CASA (tudo no celular). Uma camada sempre ligada, por baixo de todos os modos:
//  1) DESVIO: todo comando automatico para frente passa por aqui; perto de algo (sensor ou camera) diminui, para e
//     procura o lado livre. O controle manual nao e filtrado (a placa ja para sozinha perto de obstaculo).
//  2) ONDE ESTA: rumo pelo giroscopio do celular (sem giroscopio, pela odometria da camera) + quanto andou (tempo x
//     velocidade, que ele mede sozinho pelo sensor). Quando reconhece um comodo ensinado pela imagem, se corrige.
//  3) COMODOS: "aqui e o quarto" grava o lugar (gira e guarda como ele e visto de 8 lados) e o caminho desde o ultimo
//     lugar ensinado. "vai para o quarto" acha onde esta, planeja pelos caminhos gravados e vai, desviando.
(() => {
const M = window.mapa = { x: 0, y: 0, ok: false, lugar: '', navegando: false, passeando: false };
const esp = ms => new Promise(r => setTimeout(r, ms));
const lim = (v, a, b) => Math.max(a, Math.min(b, v));
const difAng = (a, b) => ((a - b + 540) % 360) - 180;
const cfg = window.cfg;
if (cfg.navCmS === undefined) cfg.navCmS = 22;          // cm/s com y=40 e velocidade 70% (ajusta sozinho pelo sensor)
if (cfg.navY === undefined) cfg.navY = 30;              // passear/ir: o mais devagar; a placa multiplica pela velocidade do R1/R2
const fVel = () => (cfg.vel || 70) / 70;                 // R1/R2 (salvo na placa) muda a velocidade de verdade
if (cfg.giroSinal === undefined) cfg.giroSinal = 0;     // sinal do giroscopio (descobre sozinho pela camera)

// ------------------------------------------------------------ rumo: giroscopio (eixo da gravidade) ou camera
let tsAnt = 0, rumoG = 0, temGiro = false, gU = [0, 1, 0], corrS = 0, rumoV = 0, fluxoAnt = null;
window.addEventListener('devicemotion', e => {
  const g = e.accelerationIncludingGravity;
  if (g && g.x != null) { const n = Math.hypot(g.x, g.y, g.z); if (n > 6) gU = [gU[0] * 0.9 + g.x / n * 0.1, gU[1] * 0.9 + g.y / n * 0.1, gU[2] * 0.9 + g.z / n * 0.1]; }
  const r = e.rotationRate; if (!r || r.alpha == null) return;
  const ts = e.timeStamp || performance.now(), dt = tsAnt ? Math.min(0.1, (ts - tsAnt) / 1000) : 0.016; tsAnt = ts;   // tempo real entre leituras
  const yaw = r.beta * gU[0] + r.gamma * gU[1] + r.alpha * gU[2];          // giro em volta do eixo vertical (graus/s)
  if (Math.abs(yaw) > 0.4) temGiro = true;
  if (Math.abs(yaw) > 0.3) rumoG += yaw * dt;                               // ignora o ruido parado
  // descobre o sinal: girando, a imagem anda para o lado contrario do giro (camera)
  if (window.visao && Math.abs(visao.fluxo || 0) > 0.004 && Math.abs(yaw) > 8) { corrS += Math.sign(-visao.fluxo) * Math.sign(yaw); if (Math.abs(corrS) > 15) { cfg.giroSinal = Math.sign(corrS); corrS = 0; } }
});
setInterval(() => {   // sem giroscopio: rumo pela odometria da camera (~62 graus de campo de visao)
  if (!window.visao) return;
  const f = visao.fluxoAcc || 0; if (fluxoAnt !== null) rumoV += -(f - fluxoAnt) * 62; fluxoAnt = f;
}, 100);
let offRumo = 0;
// ------------------------------------------------------------ giroscopio do tanque (MPU-6050, opcional: Ajustes)
// Ligado e funcionando, e ele que da o rumo (bem mais preciso que o celular). Desligado ou sem sensor: tudo como antes.
if (cfg.imuUsa === undefined || !cfg.imu129) { cfg.imu129 = true; cfg.imuUsa = true; cfg.giroInv = false; salvaCfg(); }   // 1.29.1: giroscopio ligado por padrao (a placa diz se tem)
M.imu = { estado: 0, t: 0, iy: null, rumo: 0, es: null, incl: 0, pedido: 0 };
M.imuOk = () => !!cfg.imuUsa && M.imu.estado === 3 && Date.now() - M.imu.t < 2000;
M.doTanque = j => {   // chamado a cada leitura do /rs
  if (!j || j.im === undefined) return;                         // placa sem giroscopio (v5): ignora
  const I = M.imu, antes = M.rumo(), eraOk = M.imuOk();
  if (j.im > 0 && !cfg.imuUsa) { cfg.imuUsa = true; salvaCfg(); }   // a placa esta com o giroscopio ligado (calibracao, outro celular): usa (antes o app desligava)
  else if (!j.im && cfg.imuUsa && Date.now() - I.pedido > 5000) { I.pedido = Date.now(); tankGet('/imu?liga=1').catch(() => {}); }   // so liga; desligar e so pela caixinha
  if (j.im === 3) { if (cfg.giroInv) { cfg.giroInv = false; salvaCfg(); } if (I.iy != null) I.rumo += j.iy - I.iy; I.iy = j.iy; } else I.iy = null;   // com o giroscopio a placa sabe o lado de verdade: sem inversao no app
  I.estado = j.im; I.t = Date.now(); I.incl = j.ii || 0; I.postura = j.ip || 0; I.pego = !!j.ih;
  if (j.e !== undefined) { if (j.e === 5) I.dormindo = true; else if (!(j.ie && /^toque/.test(j.ie) && j.is !== I.es)) I.dormindo = false; }
  if (eraOk !== M.imuOk()) { M.acertaRumo(antes); log('mapa: rumo pelo ' + (M.imuOk() ? 'giroscópio do tanque' : 'celular')); }
  if (I.es != null && j.is !== I.es && j.ie) avisoImu(j.ie);
  I.es = j.is;
  mostraImu();
};
M.bateuEm = 0;
const FALA_IMU = {   // falas curtas (ele e calmo: cada uma no maximo a cada 15 s)
  pego: ['Opa! Colo!', 'Oba, colinho!', 'Ei, me pegou!'], emPe: ['Ufa, de pé de novo!'],
  deLadoEsq: ['Ei, estou deitado do lado esquerdo! Me desvira?'], deLadoDir: ['Ei, estou deitado do lado direito! Me desvira?'],
  narizBaixo: ['Estou de nariz para baixo!'], narizCima: ['Estou olhando para o teto!'], cabecaBaixo: ['Socorro, estou de cabeça para baixo!'],
  sacudido: ['Ei! Para de me sacudir, fiquei bravo!', 'Não me sacode! Hunf!'], toque: ['Oi!', 'Oi! Tô aqui!'], toque2: ['Oi, oi!', 'Hihi, oi!'],
  tonto: ['Uau, fiquei tonto!', 'Tudo está girando!'], queda: ['Aaai! Estou caindo!'], tranco: ['Opa! Que susto!'], subida: ['Ufa, que subida!'],
  inclinado: ['Está muito inclinado, parei.'], travou: ['Acho que travei.'], levantado: ['Ei, me põe no chão!']
};
const EMO_IMU = { pego: 'amor', emPe: 'feliz', deLadoEsq: 'assustado', deLadoDir: 'assustado', narizBaixo: 'assustado', narizCima: 'surpresa', cabecaBaixo: 'assustado',
  sacudido: 'bravo', toque: 'feliz', toque2: 'rindo', tonto: 'tonto', queda: 'assustado', tranco: 'assustado', subida: 'cansado', inclinado: 'assustado', travou: 'triste', levantado: 'assustado', bateu: 'assustado' };
const ultFalaImu = {};
M.aoImu = [];   // outros modulos (jogo da estatua) ouvem os eventos
function avisoImu(ev) {
  const agora = Date.now(), diz = t => window.falaX ? falaX(t) : window.balao && balao(t);
  const baba = window.bebe && bebe.babaOn;   // na baba fica quieto (a crianca pode estar dormindo)
  for (const f of M.aoImu) try { f(ev); } catch (e) { }
  if (EMO_IMU[ev] && window.reage) reage(EMO_IMU[ev], ev === 'sacudido' ? 4000 : 2500, false);
  if (ev === 'bateu') { batidaDeVerdade(); return; }
  if (ev === 'pego' || ev === 'levantado' || ev === 'queda' || /^deLado|^nariz|cabeca/.test(ev)) { M.bateuEm = agora; window.pararTudo && ATV_mexendo() && pararTudo(ev, true, { semFala: true }); }
  if (ev === 'inclinado' || ev === 'travou') M.bateuEm = agora;
  if (ev === 'solto') return;
  let frases = FALA_IMU[ev]; if (!frases) return;
  if ((ev === 'toque' || ev === 'toque2') && M.imu.dormindo) frases = ['Ah, acordei! Oi!'];
  if (baba && !/queda|cabeca/.test(ev)) return;
  const espera = /^toque/.test(ev) ? 3000 : 15000;
  if (agora - (ultFalaImu[ev] || 0) < espera) return;
  ultFalaImu[ev] = agora; diz(frases[Math.floor(Math.random() * frases.length)]);
  window.diario && diario('giroscópio: ' + ev);
}
function ATV_mexendo() { return !!(window.atividade && window.atividade.nome) || M.navegando || M.passeando || (window.visao && visao.seguindo); }
// batida de verdade: "ai!", da uma rezinha e marca o lugar no mapa (depois evita passar ali)
function batidaDeVerdade() {
  M.bateuEm = Date.now();
  if (window.falaX) falaX(['Ai!', 'Ai, bati!', 'Ui!'][Math.floor(Math.random() * 3)]);
  const fim = Date.now() + 600, re = () => { if (Date.now() > fim) { tankGet('/j?x=0&y=0').catch(() => {}); return; } tankGet('/j?x=0&y=-35').catch(() => {}); setTimeout(re, 150); };
  setTimeout(re, 250);
  const h = M.rumo() * Math.PI / 180, c = M.casa();
  c.batidas = (c.batidas || []).filter(b => Date.now() - b.t < 30 * 86400000).slice(-60);
  c.batidas.push({ x: Math.round(M.x + 20 * Math.sin(h)), y: Math.round(M.y + 20 * Math.cos(h)), t: Date.now(), lugar: M.lugar || '' });
  M.salva && M.salva();
  log('mapa: bati em algo; marquei no mapa (' + c.batidas.length + ' batidas)');
}
// tem batida marcada logo a frente? (o mapa trata como obstaculo)
M.batidaPerto = () => {
  const c = M.casa(); if (!c.batidas || !c.batidas.length || !M.ok) return false;
  const h = M.rumo() * Math.PI / 180, dx = Math.sin(h), dy = Math.cos(h);
  return c.batidas.some(b => { const ox = b.x - M.x, oy = b.y - M.y, t = ox * dx + oy * dy, perp = Math.abs(ox * dy - oy * dx); return t > 0 && t < 35 && perp < 20; });
};
function mostraImu() {
  try {   // chip na tela: giroscopio online?
    const e0 = M.imu.estado, on = M.imuOk(), c = document.getElementById('cImu');
    if (c) { c.style.display = cfg.imuUsa ? '' : 'none'; c.className = 'chip ' + (on ? 'ok' : e0 === 0 && Date.now() - M.imu.t > 3000 ? 'er' : e0 >= 2 ? '' : 'er'); c.lastElementChild.textContent = on ? 'Giroscópio' : e0 === 2 ? 'Giroscópio aprendendo' : 'Giroscópio fora'; }
  } catch (e) { }
  const el = document.getElementById('imuSt'); if (!el) return;
  const e = M.imu.estado;
  el.textContent = !cfg.imuUsa ? 'Desligado: o tanque usa o celular e a câmera (como antes).'
    : e === 0 ? 'Pedindo para a placa ligar o sensor…' : e === 1 ? 'Ligado, mas a placa não achou o sensor (confira os fios: SDA no D21 e SCL no D22). Funciona sem ele.'
    : e === 2 ? 'Sensor achado. Deixe o tanque parado 3 s no chão e depois gire uma vez para ele aprender o lado.'
    : 'Funcionando: anda reto, gira medido, para se bater ou levantar. Inclinação ' + Math.round(M.imu.incl) + '°.';
}
setInterval(() => { try { mostraImu(); } catch (e) { } }, 2000);
setTimeout(() => {
  const c = document.getElementById('iImu'); if (!c) return;
  c.checked = !!cfg.imuUsa;
  c.onchange = () => { cfg.imuUsa = c.checked; salvaCfg(); M.imu.pedido = Date.now(); tankGet('/imu?liga=' + (c.checked ? 1 : 0)).catch(() => {}); mostraImu(); };
  mostraImu();
}, 0);
M.rumoCru = () => M.imuOk() ? M.imu.rumo : temGiro && cfg.giroSinal ? cfg.giroSinal * rumoG : temGiro ? rumoG : rumoV;
M.rumo = () => ((M.rumoCru() + offRumo) % 360 + 360) % 360;                // 0..360, cresce virando para a direita
M.acertaRumo = h => { offRumo = h - M.rumoCru(); };

// ------------------------------------------------------------ comandos que vao para o tanque (de qualquer modo)
let cmd = { x: 0, y: 0, t: 0, manual: false }; M.sensor = { d: -1, s: 0, t: 0 };
M.aoComando = (caminho, j) => {
  const m = caminho.match(/^\/j\?x=(-?\d+)&y=(-?\d+)/);
  if (m) cmd = { x: +m[1], y: +m[2], t: Date.now(), manual: /&m=1/.test(caminho) };
  if (j && typeof j === 'object' && 'd' in j) { M.sensor = { d: +j.d, s: +j.s, t: Date.now() }; if (M.sensor.s && M.ok && Date.now() - (M.raioEm || 0) > 300) { M.raioEm = Date.now(); window.mapaRaio && mapaRaio(M.sensor.d); } }
};
// obstaculo na frente pela camera: coisa grande embaixo no meio da imagem
function obstaculoCamera() {
  const V = window.visao; if (!V || !V.ligada || Date.now() - (V.ultObjetos || 0) > 1500) return false;
  const l = (V.objetos || []).concat(V.corpos || []);
  return l.some(o => { const cx = o.cx !== undefined ? o.cx : o.x, w = o.w || 0, h = o.h || 0, base = (o.cy !== undefined ? o.cy : o.y) + h / 2;
    if (V.seguindo && !V.segueObj && !V.trava && o.nome === 'person') return false;   // seguindo a pessoa: ela e o alvo
    return base > 0.88 && w > 0.35 && Math.abs(cx - 0.5) < 0.3; });
}
const sensorOk = () => M.sensor.s && M.sensor.d > 0 && Date.now() - M.sensor.t < 1500;
M.distFrente = () => sensorOk() ? M.sensor.d : 400;
M.perto = () => (sensorOk() && M.sensor.d < (cfg.navPerto || 30)) || obstaculoCamera() || Date.now() - M.bateuEm < 2500 || M.batidaPerto();   // giroscopio: bateu/travou = obstaculo; batidas marcadas no mapa
// filtro de desvio: chamado pelo tankGet para todo /j automatico (devolve o caminho ajustado)
M.filtra = caminho => {
  if (cfg.desvio === false || /&m=1/.test(caminho)) return caminho;
  const m = caminho.match(/^\/j\?x=(-?\d+)&y=(-?\d+)(.*)$/); if (!m || +m[2] <= 0) return caminho;
  let y = +m[2];
  if (M.perto()) { y = 0; M.bloqueado = Date.now(); }
  else if (sensorOk() && M.sensor.d < 70) y = Math.round(y * lim((M.sensor.d - 30) / 40, 0.3, 1));   // chegando perto: devagar
  return '/j?x=' + m[1] + '&y=' + y + m[3];
};

// ------------------------------------------------------------ onde esta: integra o que andou
let ultInt = Date.now(), medeV = null;
setInterval(() => {
  const agora = Date.now(), dt = (agora - ultInt) / 1000; ultInt = agora;
  if (agora - cmd.t > 600 || !cmd.y) { medeV = null; return; }               // a placa para sozinha 0,6 s sem comando
  const v = cfg.navCmS * (cmd.y / 40) * fVel(), h = M.rumo() * Math.PI / 180;
  M.x += v * dt * Math.sin(h); M.y += v * dt * Math.cos(h);
  if (cmd.y > 0 && M.trilha) marcaTrilha();
  // mede a velocidade de verdade: andando reto para frente na direcao de uma parede, a distancia diminui
  if (cmd.y > 15 && !cmd.x && sensorOk() && M.sensor.d < 320 && M.sensor.d > 35) {
    if (!medeV) medeV = { t: agora, d: M.sensor.d, h: M.rumo(), y: cmd.y };
    else if (agora - medeV.t > 800) {
      const vel = (medeV.d - M.sensor.d) / ((agora - medeV.t) / 1000);
      if (vel > 3 && vel < 150 && Math.abs(difAng(M.rumo(), medeV.h)) < 4) { const k = (M.nMedidas = (M.nMedidas || 0) + 1) < 4 ? 0.6 : 0.3; cfg.navCmS = Math.round((cfg.navCmS * (1 - k) + vel * 40 / medeV.y / fVel() * k) * 10) / 10; salvaCfg(); }
      medeV = null;
    }
  } else medeV = null;
}, 100);

// ------------------------------------------------------------ lugares e caminhos (guardados no celular)
const CHAVE = 'mapaCasa';
let casa; try { casa = JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch (e) { casa = null; }
if (!casa || !casa.lugares) casa = { lugares: [], caminhos: [] };
const salva = M.salva = () => { try { localStorage.setItem(CHAVE, JSON.stringify(casa)); } catch (e) { log('mapa: não coube na memória'); } };
const q8 = v => { const a = new Int8Array(v.length); for (let i = 0; i < v.length; i++) a[i] = lim(Math.round(v[i] * 400), -127, 127); return btoa(String.fromCharCode(...new Uint8Array(a.buffer))); };
const dq = s => { const b = atob(s), a = new Int8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = (b.charCodeAt(i) << 24) >> 24; const f = new Float32Array(a.length); let n = 0; for (let i = 0; i < a.length; i++) { f[i] = a[i]; n += a[i] * a[i]; } n = Math.sqrt(n) || 1; for (let i = 0; i < a.length; i++) f[i] /= n; return f; };
const cacheV = new Map(); const vetor = vw => { if (!cacheV.has(vw.e)) cacheV.set(vw.e, dq(vw.e)); return cacheV.get(vw.e); };
const nomeOk = n => String(n || '').toLowerCase().replace(/^(o|a|os|as|no|na|pro|pra|para o|para a)\s+/, '').trim();
M.acha = nome => { nome = nomeOk(nome); if (!nome) return null; const ls = casa.lugares.filter(l => !l.auto); return ls.find(l => l.nome === nome) || ls.find(l => l.nome.includes(nome) || nome.includes(l.nome)); };
M.lugares = () => casa.lugares.filter(l => !l.auto && !l.coisa).map(l => l.nome);   // comodos
M.coisas = () => casa.lugares.filter(l => l.coisa).map(l => l.nome);               // coisas ensinadas ("aqui é a árvore de natal")
const COMODO = /^(sala|quarto|cozinha|banheiro|lavabo|varanda|sacada|corredor|escrit[oó]rio|garagem|lavanderia|[aá]rea|quintal|jardim|copa|closet|entrada|porta|hall|su[ií]te|dep[oó]sito|despensa|sal[aã]o|lugar|canto|caminha|casa|cama)\b/;
M.ehComodo = n => COMODO.test(nomeOk(n));
// artigo pelo genero da primeira palavra ("a árvore de natal", "o sofá", "a bola")
M.artigo = n => { const w = String(n || '').toLowerCase().split(' ')[0]; return (/(a|ã|ção|são|dade|gem)$/.test(w) || /^(árvore|arvore|tv|luz|mãe|parede|chave|estante|rede|torre|ponte|cômoda|lâmpada|tomada|pia)$/.test(w)) && !/^(sofá|dia|mapa|problema|planeta|ônibus|pijama|panda|controle)$/.test(w) ? 'a ' : 'o '; };
const art = n => M.artigo(n) + n, noNa = n => (M.artigo(n) === 'a ' ? 'na ' : 'no ') + n;
// comodo com nome mais perto de um ponto (os pontos que ele marca sozinho mapeando nao tem nome)
M.comodoDe = l => { if (!l) return ''; if (!l.auto && !l.coisa) return l.nome; let b = null, bd = 1e9; for (const o of casa.lugares) if (!o.auto && !o.coisa) { const d = Math.hypot(o.x - l.x, o.y - l.y); if (d < bd) { bd = d; b = o; } } return b && bd < 450 ? b.nome : ''; };
M.comodo = () => M.comodoDe(casa.lugares.find(l => l.nome === M.lugar));

// trilha desde o ultimo lugar ensinado (pontos a cada ~30 cm)
M.trilha = null;
function marcaTrilha() { const t = M.trilha, u = t.pts[t.pts.length - 1]; if (!u || Math.hypot(M.x - u[0], M.y - u[1]) > 30) t.pts.push([Math.round(M.x), Math.round(M.y)]); }

let gerNav = 0;
const vivo = g => g === gerNav;
// gira ate o rumo pedido, em passinhos conferidos (aumenta a forca se nao girou)
async function giraPara(alvo, g) {
  if (M.imuOk()) {   // giroscopio: a placa gira medindo (laco fechado, 100 vezes por segundo) e confere; o app so confere no fim
    for (let t = 0; t < 3 && vivo(g); t++) {
      const err = difAng(alvo, M.rumo()); if (Math.abs(err) < 6) return;
      await tankGet('/gira?g=' + Math.round(err)).catch(() => {});
      const fim = Date.now() + Math.abs(err) * 30 + 2500; let ant = M.rumo(), quieto = 0;
      while (Date.now() < fim && vivo(g)) { await esp(250); const r = M.rumo(); if (Math.abs(difAng(r, ant)) < 0.8) { if (++quieto >= 3) break; } else quieto = 0; ant = r; }
    }
    return;
  }
  let semMudar = 0;
  for (let i = 0; i < 60 && vivo(g); i++) {
    const err = difAng(alvo, M.rumo()); if (Math.abs(err) < 7) break;
    const antes = M.rumo(), xLog = Math.sign(err) * Math.min(45, 14 + Math.abs(err) * 0.3) + Math.sign(err) * (cfg.giroForca || 0);
    const fim = Date.now() + (Math.abs(err) > 40 ? 320 : 200);
    while (Date.now() < fim && vivo(g)) { await tankGet('/j?x=' + Math.round(xLog * (cfg.giroInv ? -1 : 1)) + '&y=0').catch(() => {}); await esp(110); }
    await tankGet('/j?x=0&y=0').catch(() => {}); await esp(350);
    const mudou = difAng(M.rumo(), antes);
    if (Math.abs(mudou) < 1.5) { if (++semMudar >= 2) { semMudar = 0; cfg.giroForca = Math.min(45, (cfg.giroForca || 0) + 4); salvaCfg(); } }
    else { semMudar = 0; if (Math.sign(mudou) !== Math.sign(err) && Math.abs(mudou) > 4) { cfg.giroInv = !cfg.giroInv; salvaCfg(); log('mapa: lado do giro trocado; corrigi'); } }
  }
}
// anda para frente um pouco (o filtro de desvio vale aqui); devolve false se encontrou obstaculo
async function anda(ms, y, xLog, g) {
  const fim = Date.now() + ms;
  while (Date.now() < fim && vivo(g)) {
    if (M.perto()) { await tankGet('/j?x=0&y=0').catch(() => {}); return false; }
    await tankGet('/j?x=' + Math.round((xLog || 0) * (cfg.giroInv ? -1 : 1)) + '&y=' + y).catch(() => {});
    await esp(120);
  }
  return true;
}
// desvio: olha para os dois lados (sensor), vai para o mais livre, depois volta ao rumo
async function desvia(g) {
  const h0 = M.rumo(); let melhor = null;
  for (const lado of [-55, 55]) {
    await giraPara((h0 + lado + 360) % 360, g); await esp(400);
    const d = M.distFrente() - (obstaculoCamera() ? 200 : 0);
    if (!melhor || d > melhor.d) melhor = { lado, d };
  }
  if (!vivo(g)) return false;
  if (melhor.d < 40) {                                          // fechado dos dois lados: da re e tenta de novo
    await giraPara(h0, g); const fim = Date.now() + 700;
    while (Date.now() < fim && vivo(g)) { await tankGet('/j?x=0&y=-35').catch(() => {}); await esp(120); }
    return false;
  }
  // contorna: sai de lado ~45 cm, volta ao rumo e passa pelo obstaculo (~70 cm), conferindo o sensor
  const vel = Math.max(5, cfg.navCmS * cfg.navY / 40 * fVel());
  await giraPara((h0 + melhor.lado + 360) % 360, g);
  await anda(Math.max(900, 50 / vel * 1000), cfg.navY, 0, g);
  await giraPara(h0, g);
  if (!M.perto()) await anda(Math.max(1200, 80 / vel * 1000), cfg.navY, 0, g);
  return true;
}

// reconhece onde esta pela imagem (compara com as vistas guardadas de cada lugar)
M.ondeEstou = async function (girar) {
  if (!casa.lugares.length) return null;
  const vistas = [];
  const olha = async () => { const e = await visao.assinatura(); if (e) vistas.push({ e, h: M.rumo() }); };
  await olha();
  if (girar) { const g = gerNav, h0 = M.rumo(); for (let k = 1; k < 4 && vivo(g); k++) { await giraPara((h0 + k * 90) % 360, g); await esp(300); await olha(); } }
  let best = null, segundo = 0;
  for (const l of casa.lugares) {
    let bl = null;
    for (const vw of l.vistas) for (const a of vistas) { const s = visao.parecido(a.e, vetor(vw)); if (!bl || s > bl.s) bl = { s, l, dh: difAng(vw.h, a.h) }; }
    if (!bl) continue;
    if (!best || bl.s > best.s) { segundo = best ? best.s : 0; best = bl; } else if (bl.s > segundo) segundo = bl.s;
  }
  if (!best || best.s < 0.6 || best.s - segundo < 0.03) return null;
  // corrige a posicao e o rumo pelo lugar reconhecido
  M.x = best.l.x; M.y = best.l.y; M.acertaRumo(M.rumo() + best.dh); M.ok = true; M.lugar = best.l.nome;
  return { nome: M.comodoDe(best.l) || 'um lugar sem nome', no: best.l.nome, s: best.s };
};

// "aqui e o quarto": grava o lugar e o caminho desde o ultimo lugar
M.ensina = async function (nome) {
  nome = nomeOk(nome); if (!nome) return 'qual é o nome do lugar?';
  if (!window.visao) return 'sem câmera';
  const g = ++gerNav;
  let l = M.acha(nome); if (l && l.nome !== nome) l = null;
  if (!casa.lugares.length) { M.x = 0; M.y = 0; M.acertaRumo(0); }
  if (!l) {   // tem um ponto marcado sozinho (mapeando) bem aqui? vira este comodo
    const a = casa.lugares.filter(o => o.auto).map(o => ({ o, d: Math.hypot(o.x - M.x, o.y - M.y) })).sort((p, q) => p.d - q.d)[0];
    if (a && a.d < 80) { l = a.o; const velho = l.nome; l.nome = nome; delete l.auto; for (const c of casa.caminhos) { if (c.a === velho) c.a = nome; if (c.b === velho) c.b = nome; } if (M.trilha && M.trilha.de === velho) M.trilha.de = nome; }
  }
  if (!l) { l = { nome, x: Math.round(M.x), y: Math.round(M.y), vistas: [] }; if (!M.ehComodo(nome)) l.coisa = true; casa.lugares.push(l); } else { l.x = Math.round(l.x * 0.5 + M.x * 0.5); l.y = Math.round(l.y * 0.5 + M.y * 0.5); M.x = l.x; M.y = l.y; }
  // caminho desde o lugar anterior
  if (M.trilha && M.trilha.de && M.trilha.de !== nome && M.trilha.pts.length >= 1) {
    const pts = M.trilha.pts.concat([[l.x, l.y]]);
    casa.caminhos = casa.caminhos.filter(c => !((c.a === M.trilha.de && c.b === nome) || (c.a === nome && c.b === M.trilha.de)));
    casa.caminhos.push({ a: M.trilha.de, b: nome, pts });
  }
  // olha em volta: 8 vistas
  const h0 = M.rumo(), novas = [];
  for (let k = 0; k < 8 && vivo(g); k++) {
    if (k) await giraPara((h0 + k * 45) % 360, g);
    await esp(350); const e = await visao.assinatura(); if (e) novas.push({ h: Math.round(M.rumo()), e: q8(e) });
  }
  if (vivo(g)) await giraPara(h0, g);
  l.vistas = novas.concat(l.vistas).slice(0, 16);
  M.trilha = { de: nome, pts: [[l.x, l.y]] }; M.ok = true; M.lugar = nome;
  salva();
  if (l.coisa) return 'aprendi onde fica ' + nome + (M.comodoDe(l) ? ' (' + (/a$/.test(M.comodoDe(l)) ? 'na ' : 'no ') + M.comodoDe(l) + ')' : '') + '. Quando perguntarem, eu levo até lá';
  return 'aprendi: aqui é ' + nome + ' (' + novas.length + ' vistas)' + (casa.caminhos.some(c => c.b === nome || c.a === nome) ? ' e o caminho até aqui' : '');
};

// caminho (lista de pontos) entre dois lugares pelos caminhos gravados (menor distancia)
function planeja(de, para) {
  const dist = {}, ant = {}, fila = [de]; dist[de] = 0;
  const comp = pts => pts.reduce((s, p, i) => i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0, 0);
  while (fila.length) {
    fila.sort((a, b) => dist[a] - dist[b]); const u = fila.shift();
    for (const c of casa.caminhos) {
      const v = c.a === u ? c.b : c.b === u ? c.a : null; if (!v) continue;
      const nd = dist[u] + comp(c.pts);
      if (dist[v] === undefined || nd < dist[v]) { dist[v] = nd; ant[v] = { u, pts: c.a === u ? c.pts : c.pts.slice().reverse() }; fila.push(v); }
    }
  }
  if (dist[para] === undefined) return null;
  let pts = [], v = para; const passa = [];
  while (v !== de) { pts = ant[v].pts.concat(pts); passa.unshift(v); v = ant[v].u; }
  return { pts, passa };
}
// vai ate um ponto (com desvio); devolve false se nao conseguiu
async function vaiAte(px, py, g, ultimo) {
  let tent = 0;
  for (let i = 0; i < 200 && vivo(g); i++) {
    const dx = px - M.x, dy = py - M.y, d = Math.hypot(dx, dy);
    if (d < 25 || (tent && !ultimo && d < 70)) return true;       // o ponto ficou atras/dentro do obstaculo: segue para o proximo
    const alvo = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360, err = difAng(alvo, M.rumo());
    if (Math.abs(err) > 25) { await giraPara(alvo, g); continue; }
    const ok = await anda(Math.min(900, d / Math.max(5, cfg.navCmS * cfg.navY / 40 * fVel()) * 1000), cfg.navY, err * 0.6, g);
    if (!ok) { if (++tent > 5) return false; balao('Desviando… 🚧', 1500); await desvia(g); }
  }
  return false;
}
M.vaiPara = async function (nome) {
  const l = M.acha(nome); if (!l) return 'não conheço ' + nomeOk(nome) + '. Me leve até lá e diga "aqui é ' + nomeOk(nome) + '".';
  if (!window.visao) return 'sem câmera';
  const g = ++gerNav; M.navegando = true;
  try {
    // onde estou? (se nao tiver certeza, olha em volta)
    const noDe = n => casa.lugares.find(o => o.nome === n) || null;
    let aqui = M.ok && M.lugar ? noDe(M.lugar) : null;
    if (!aqui || Date.now() - (M.okEm || 0) > 120000) { const r = await M.ondeEstou(true); aqui = r ? noDe(r.no) : aqui; }
    if (!vivo(g)) return 'parei';
    if (!aqui) return 'não sei onde estou. Me leve até um lugar que eu conheço ou diga "aqui é ..."';
    if (aqui.nome === l.nome) return 'já estou ' + (/^[aeiou]/.test(l.nome) ? 'na ' : 'no ') + l.nome;
    const p = planeja(aqui.nome, l.nome);
    if (!p) return 'não sei o caminho de ' + aqui.nome + ' até ' + l.nome + '. Me leve uma vez de um até o outro, dizendo o nome de cada lugar.';
    log('mapa: indo de', aqui.nome, 'para', l.nome, 'passando por', p.passa.join(' > '), '(' + p.pts.length + ' pontos)');
    M.trilha = null;
    const comp = Math.hypot(p.pts[p.pts.length - 1][0] - p.pts[0][0], p.pts[p.pts.length - 1][1] - p.pts[0][1]);
    for (let i = 0; i < p.pts.length; i++) {
      // ja passou deste ponto (por exemplo, depois de contornar algo)? pula para o seguinte
      while (i < p.pts.length - 1 && Math.hypot(p.pts[i + 1][0] - M.x, p.pts[i + 1][1] - M.y) < Math.hypot(p.pts[i][0] - M.x, p.pts[i][1] - M.y)) i++;
      const pt = p.pts[i];
      if (!await vaiAte(pt[0], pt[1], g, i === p.pts.length - 1)) { if (!vivo(g)) return 'parei'; return 'não consegui chegar: o caminho está fechado'; }
      // a imagem manda: se ja estou vendo o lugar de destino perto do fim do caminho, cheguei
      if (i >= p.pts.length - 3 && i < p.pts.length - 1) { await tankGet('/j?x=0&y=0').catch(() => {}); const rr = await M.ondeEstou(false); if (rr && rr.no === l.nome && rr.s > 0.85) { await anda(1200, cfg.navY, 0, g); break; } }   // ve o destino (talvez da porta): entra mais um pouco
    }
    await tankGet('/j?x=0&y=0').catch(() => {});
    let r = await M.ondeEstou(false);
    // o caminho acabou mas a imagem ainda nao e do destino: a distancia medida errou; continua na mesma direcao aos poucos
    for (let k = 0; k < 8 && vivo(g) && r && r.no !== l.nome; k++) {
      const ult = p.pts[p.pts.length - 1], pen = p.pts[Math.max(0, p.pts.length - 2)];
      const rumoFim = (Math.atan2(ult[0] - pen[0], ult[1] - pen[1]) * 180 / Math.PI + 360) % 360;
      if (Math.abs(difAng(rumoFim, M.rumo())) > 20) await giraPara(rumoFim, g);
      if (!await anda(Math.max(800, Math.min(2000, comp * 0.15 / Math.max(5, cfg.navCmS * cfg.navY / 40 * fVel()) * 1000)), cfg.navY, 0, g)) await desvia(g);
      await tankGet('/j?x=0&y=0').catch(() => {}); await esp(300); r = await M.ondeEstou(false);
    }
    if (!vivo(g)) return 'parei';
    if (r && r.no === l.nome) { M.x = l.x; M.y = l.y; }
    M.lugar = l.nome; M.ok = true; M.okEm = Date.now(); M.trilha = { de: l.nome, pts: [[l.x, l.y]] };
    return 'cheguei ' + (/a$/.test(l.nome) ? 'na ' : 'no ') + l.nome + (r && r.no !== l.nome ? ' (mas parece ' + r.nome + ')' : '');
  } finally { if (vivo(g)) M.navegando = false; tankGet('/j?x=0&y=0').catch(() => {}); }
};
// passear: anda pela casa sem bater (desvia), e vai reconhecendo os lugares
M.passeia = async function (on) {
  const g = ++gerNav;
  if (on === false) { M.passeando = false; tankGet('/j?x=0&y=0').catch(() => {}); return 'parei de passear'; }
  M.passeando = true; const fim = Date.now() + 5 * 60000; let ultOlha = 0;
  (async () => {
    while (vivo(g) && Date.now() < fim) {
      if (!await anda(1500, cfg.navY, 0, g)) { if (!vivo(g)) break; await desvia(g); }
      if (Math.random() < 0.15) await giraPara((M.rumo() + (Math.random() < 0.5 ? -1 : 1) * (40 + Math.random() * 80) + 360) % 360, g);
      if (Date.now() - ultOlha > 8000 && casa.lugares.length) { ultOlha = Date.now(); await tankGet('/j?x=0&y=0').catch(() => {}); const r = await M.ondeEstou(false); if (r && r.nome !== M.lugarDito) { M.lugarDito = r.nome; balao('📍 ' + r.nome, 2500); } }
    }
    if (vivo(g)) { M.passeando = false; tankGet('/j?x=0&y=0').catch(() => {}); }
  })();
  return 'passeando pela casa (desviando das coisas)';
};

function lugaresComObjetos() { const t = M.lugares().map(l => { const o = memoria.objetosDe(l); return o.length ? l + ': ' + o.slice(0, 6).join(', ') : ''; }).filter(Boolean); return t.length ? ' O que vi: ' + t.join('; ') + '.' : ''; }

// ------------------------------------------------------------ MAPEAR sozinho: grade de ocupacao (sensor + giroscopio/rumo + camera)
// Cada leitura do sensor de distancia pinta de "livre" o caminho ate o obstaculo e marca o obstaculo.
// O rumo vem do giroscopio do tanque (ou do celular/camera), a distancia andada do sensor calibrado.
// Explora indo sempre para a "fronteira" mais perto (borda entre o conhecido livre e o desconhecido).
// A cada ~1,2 m guarda um ponto com 8 fotos-assinatura (para se localizar depois) e liga ao anterior.
const CEL = 15, CHG = 'mapaGrade';
let grade = new Map(); try { for (const [k, v] of JSON.parse(localStorage.getItem(CHG) || '[]')) grade.set(k, v); } catch (e) { }
const salvaGrade = () => { try { localStorage.setItem(CHG, JSON.stringify([...grade].filter(([, v]) => Math.abs(v) >= 2))); } catch (e) { } };
const ck = (cx, cy) => cx + ',' + cy, cel = v => Math.round(v / CEL);
function marca(x, y, dv) { const k = ck(cel(x), cel(y)); grade.set(k, Math.max(-8, Math.min(8, (grade.get(k) || 0) + dv))); }
const ocup = (cx, cy) => (grade.get(ck(cx, cy)) || 0) >= 2, livre = (cx, cy) => (grade.get(ck(cx, cy)) || 0) <= -2, conhecida = (cx, cy) => grade.has(ck(cx, cy));
window.mapaRaio = d => {   // uma leitura do sensor na direcao do rumo
  if (!(d > 0)) return;
  const h = M.rumo() * Math.PI / 180, sx = Math.sin(h), sy = Math.cos(h), max = Math.min(d - 8, 220);
  for (let r = 12; r < max; r += CEL * 0.6) marca(M.x + r * sx, M.y + r * sy, -1);
  if (d < 230) marca(M.x + d * sx, M.y + d * sy, 3);
  marca(M.x, M.y, -2);
};
M.aoImu.push(ev => { if (ev === 'bateu' && M.ok) { const h = M.rumo() * Math.PI / 180; marca(M.x + 18 * Math.sin(h), M.y + 18 * Math.cos(h), 5); } });
setInterval(() => { if (M.ok && obstaculoCamera()) { const h = M.rumo() * Math.PI / 180; marca(M.x + 28 * Math.sin(h), M.y + 28 * Math.cos(h), 1); } }, 1000);
M.grade = () => grade;
M.arredores = () => {   // o que tem em volta, pela grade (sensor + giroscopio): substitui o mapa antigo da bussola do celular
  if (!M.ok) return '';
  const nomes = ['frente', 'frente-direita', 'direita', 'atrás-direita', 'atrás', 'atrás-esquerda', 'esquerda', 'frente-esquerda'], l = [];
  for (let k = 0; k < 8; k++) {
    const h = (M.rumo() + k * 45) * Math.PI / 180, sx = Math.sin(h), sy = Math.cos(h); let d = 0, achou = 0, viu = 0;
    for (d = 15; d <= 300; d += CEL / 2) { const cx = cel(M.x + d * sx), cy = cel(M.y + d * sy); if (conhecida(cx, cy)) viu = 1; if (ocup(cx, cy)) { achou = 1; break; } }
    if (viu) l.push(nomes[k] + ': ' + (achou ? (d < 40 ? 'obstáculo a ' : 'algo a ') + Math.round(d) + ' cm' : 'livre'));
  }
  return l.length ? 'Em volta (pelo mapa): ' + l.join('; ') + '.' + (M.comodo() ? ' Estou ' + M.comodo() + '.' : '') : '';
};

async function leSonar() { const j = await tankGet('/rs').catch(() => null); if (j && j.s && j.d > 0) { M.sensor = { d: +j.d, s: 1, t: Date.now() }; return +j.d; } return -1; }
// olha em volta (8 direcoes): sensor na grade e fotos-assinatura para o ponto
async function varre(g) {
  const h0 = M.rumo(), vistas = [];
  for (let k = 0; k < 8 && vivo(g); k++) {
    if (k) await giraPara((h0 + k * 45) % 360, g);
    await esp(300); const d = await leSonar(); if (d > 0) mapaRaio(d);
    const e = await visao.assinatura(); if (e) vistas.push({ h: Math.round(M.rumo()), e: q8(e) });
  }
  if (vivo(g)) await giraPara(h0, g);
  return vistas;
}
let nAuto = 0;
function pontoAuto(vistas) {   // ponto sem nome (ate alguem dizer "aqui e ...")
  const perto = casa.lugares.map(o => ({ o, d: Math.hypot(o.x - M.x, o.y - M.y) })).sort((a, b) => a.d - b.d)[0];
  let l;
  if (perto && perto.d < 100) { l = perto.o; l.vistas = vistas.concat(l.vistas).slice(0, 16); }
  else { nAuto = Math.max(nAuto, ...casa.lugares.filter(o => o.auto).map(o => +o.nome.slice(1) || 0)) + 1; l = { nome: '#' + nAuto, auto: true, x: Math.round(M.x), y: Math.round(M.y), vistas }; casa.lugares.push(l); }
  if (M.trilha && M.trilha.de && M.trilha.de !== l.nome) {
    const pts = M.trilha.pts.concat([[l.x, l.y]]);
    casa.caminhos = casa.caminhos.filter(c => !((c.a === M.trilha.de && c.b === l.nome) || (c.a === l.nome && c.b === M.trilha.de)));
    casa.caminhos.push({ a: M.trilha.de, b: l.nome, pts });
  }
  M.trilha = { de: l.nome, pts: [[l.x, l.y]] }; M.lugar = l.nome; M.ok = true; M.okEm = Date.now();
  return l;
}
// fronteira mais perto alcancavel por celulas livres (com folga de 1 celula para o corpo do tanque)
function fronteira(ruins) {
  const sx = cel(M.x), sy = cel(M.y), ant = new Map([[ck(sx, sy), null]]), fila = [[sx, sy]]; let perto = null;
  const caminhoAte = (x, y) => {   // monta o caminho de volta ate o tanque
    const pts = []; let k = ck(x, y), n = 0;
    while (k) { const [a, b] = k.split(',').map(Number); if (n++ % 4 === 0) pts.unshift([a * CEL, b * CEL]); k = ant.get(k); }
    pts.shift(); if (!pts.length || pts[pts.length - 1][0] !== x * CEL || pts[pts.length - 1][1] !== y * CEL) pts.push([x * CEL, y * CEL]);
    return { k: ck(x, y), pts };
  };
  const folga = (x, y) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (ocup(x + i, y + j)) return false; return true; };
  for (let q = 0; q < fila.length && q < 8000; q++) {
    const [x, y] = fila[q];
    const dd = Math.hypot(x - sx, y - sy);
    const ehFront = livre(x, y) && dd >= 3 && !ruins.has(ck(x, y)) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => !conhecida(x + i, y + j));
    if (ehFront && !perto) perto = [x, y];
    if (ehFront && dd >= 6) return caminhoAte(x, y);   // prefere uma fronteira a ~1 m (rende mais que passinhos)

    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = x + i, ny = y + j, nk = ck(nx, ny);
      if (ant.has(nk) || ocup(nx, ny) || (!livre(nx, ny) && Math.hypot(nx - sx, ny - sy) > 2) || (Math.hypot(nx - sx, ny - sy) > 2 && !folga(nx, ny))) continue;   // perto do tanque deixa sair mesmo encostado
      ant.set(nk, ck(x, y)); fila.push([nx, ny]);
    }
  }
  return perto ? caminhoAte(perto[0], perto[1]) : null;
}
M.mapeando = false;
M.mapeia = async function (minutos) {
  if (!window.visao) return 'sem câmera';
  const g = ++gerNav; M.mapeando = M.navegando = true;
  const ruins = new Set(); let paradas = 0, semSaida = 0; const t0 = Date.now(), lim = (minutos || 10) * 60000;
  try {
    if (!casa.lugares.length) { M.x = 0; M.y = 0; M.acertaRumo(0); M.ok = true; }
    else if (!M.ok || Date.now() - (M.okEm || 0) > 120000) { const r = await M.ondeEstou(true); if (!r) { M.ok = true; log('mapa: não reconheci onde estou; começo um pedaço novo do mapa'); } }
    M.trilha = M.trilha || null;
    while (vivo(g) && Date.now() - t0 < lim && paradas < 60) {
      const vistas = await varre(g); if (!vivo(g)) break;
      pontoAuto(vistas); paradas++; salva(); salvaGrade();
      let f = fronteira(ruins);
      if (!f && semSaida < 2) {   // encostado em algo? da uma rezinha, gira um pouco e olha de novo antes de desistir
        semSaida++; const fim = Date.now() + 700;
        while (Date.now() < fim && vivo(g)) { await tankGet('/j?x=0&y=-35').catch(() => {}); await esp(120); }
        await tankGet('/j?x=0&y=0').catch(() => {}); await giraPara((M.rumo() + 135) % 360, g); continue;
      }
      if (!f) break;
      semSaida = 0;
      log('mapa: indo para a fronteira (' + f.pts.length + ' passos)');
      const caminho = f.pts.slice(0, 8);   // no maximo ~1,2-1,8 m e olha de novo
      let ok = true;
      for (let i = 0; i < caminho.length && vivo(g); i++) { if (!await vaiAte(caminho[i][0], caminho[i][1], g, i === caminho.length - 1)) { ok = false; break; } if (M.trilha) marcaTrilha(); }
      if (!ok) { ruins.add(f.k); const h = M.rumo() * Math.PI / 180; marca(M.x + 25 * Math.sin(h), M.y + 25 * Math.cos(h), 3); }
    }
    if (!vivo(g)) return 'parei de mapear';
    salva(); salvaGrade();
    const livres = [...grade.values()].filter(v => v <= -2).length;
    return 'terminei de mapear: uns ' + Math.round(livres * CEL * CEL / 10000) + ' m² de chão livre, ' + casa.lugares.filter(l => l.auto).length + ' pontos novos. Agora me diga o nome dos cômodos ("aqui é a sala") quando eu estiver neles.';
  } finally { if (vivo(g)) { M.navegando = false; } M.mapeando = false; tankGet('/j?x=0&y=0').catch(() => {}); }
};
// desenho do mapa (Ajustes > Mapa da casa)
M.desenha = cv => {
  if (!cv) return; const c = cv.getContext('2d'), W = cv.width, H = cv.height; c.fillStyle = '#111'; c.fillRect(0, 0, W, H);
  const pts = [...grade.keys()].map(k => k.split(',').map(Number)).concat(casa.lugares.map(l => [cel(l.x), cel(l.y)]), [[cel(M.x), cel(M.y)]]);
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs) - 2, x1 = Math.max(...xs) + 2, y0 = Math.min(...ys) - 2, y1 = Math.max(...ys) + 2;
  const e = Math.min(W / (x1 - x0 + 1), H / (y1 - y0 + 1)), px = x => (x - x0) * e, py = y => H - (y - y0 + 1) * e;
  for (const [k, v] of grade) { const [x, y] = k.split(',').map(Number); if (Math.abs(v) < 2) continue; c.fillStyle = v > 0 ? '#e74c3c' : '#2d4a3e'; c.fillRect(px(x), py(y), Math.ceil(e), Math.ceil(e)); }
  c.strokeStyle = '#f1c40f'; c.lineWidth = 1.5; for (const k of casa.caminhos) { c.beginPath(); k.pts.forEach((p, i) => i ? c.lineTo(px(p[0] / CEL) + e / 2, py(p[1] / CEL) + e / 2) : c.moveTo(px(p[0] / CEL) + e / 2, py(p[1] / CEL) + e / 2)); c.stroke(); }
  const f = Math.max(13, Math.round(W / 34)), fs = Math.round(f * 0.8);   // letras legiveis no celular
  c.font = 'bold ' + f + 'px sans-serif';
  for (const l of casa.lugares.filter(l => !l.coisa)) { const x = px(l.x / CEL) + e / 2, y = py(l.y / CEL) + e / 2; c.fillStyle = l.auto ? '#7f8c8d' : '#3498db'; c.beginPath(); c.arc(x, y, l.auto ? 3 : 6, 0, 7); c.fill(); if (!l.auto) { c.fillStyle = '#fff'; c.fillText(l.nome, x + 8, y + 4); } }
  for (const l of casa.lugares.filter(l => l.coisa)) { const x = px(l.x / CEL) + e / 2, y = py(l.y / CEL) + e / 2; c.fillStyle = '#f39c12'; c.fillText('★ ' + l.nome, x - f / 3, y + f / 3); }
  if (window.memoria && memoria.posicoes) { c.font = fs + 'px sans-serif'; for (const o of memoria.posicoes()) { const x = px(o.x / CEL) + e / 2, y = py(o.y / CEL) + e / 2; c.fillStyle = '#c39bd3'; c.fillText('• ' + o.nome, x - 3, y + 3); } c.font = 'bold ' + f + 'px sans-serif'; }
  for (const b of casa.batidas || []) { c.fillStyle = '#ff7675'; c.fillText('✕', px(b.x / CEL), py(b.y / CEL) + e); }
  const h = M.rumo() * Math.PI / 180, rx = px(M.x / CEL) + e / 2, ry = py(M.y / CEL) + e / 2; c.fillStyle = '#2ecc71'; c.beginPath(); c.arc(rx, ry, 6, 0, 7); c.fill();
  c.strokeStyle = '#2ecc71'; c.lineWidth = 3; c.beginPath(); c.moveTo(rx, ry); c.lineTo(rx + 16 * Math.sin(h), ry - 16 * Math.cos(h)); c.stroke();
  c.fillStyle = '#aaa'; c.font = Math.round(fs * 0.85) + 'px sans-serif'; c.fillText('1 quadradinho = ' + CEL + ' cm   verde-escuro: livre  vermelho: obstáculo  ✕ batida  amarelo: caminhos  ★ coisas  • objetos vistos', 6, H - 6);
};
setTimeout(() => { const b = document.getElementById('mapaVer'), cv = document.getElementById('mapaCv'); if (b && cv) b.onclick = () => { M.desenha(cv); const t = document.getElementById('mapaTxt'); if (t) t.textContent = M.resumo(); }; }, 0);
// "cadê a árvore de natal?": coisa ensinada (ponto exato) > cômodo > objeto que a câmera viu (cômodo onde viu por último)
M.onde = nome => {
  const n = nomeOk(nome); if (!n) return null;
  const l = M.acha(n);
  if (l) { const c = M.comodoDe(l); return { tipo: l.coisa ? 'coisa' : 'comodo', nome: l.nome, ir: l.nome, comodo: c, txt: l.coisa ? (c ? art(l.nome).replace(/^./, x => x.toUpperCase()) + ' fica ' + noNa(c) : 'Sei onde fica ' + art(l.nome)) : 'É um lugar da casa que eu conheço' }; }
  if (window.memoria && memoria.ondeVi) { const v = memoria.ondeVi(n); if (v && v.lugar && M.acha(v.lugar)) return { tipo: 'visto', nome: v.nome, ir: v.lugar, comodo: v.lugar, en: v.en, txt: 'Vi ' + art(v.nome) + ' ' + noNa(v.lugar) + ' ' + v.quando }; }
  return null;
};
M.levaAte = async function (nome) {
  const o = M.onde(nome); if (!o) return 'não sei onde está ' + nomeOk(nome);
  const r = await M.vaiPara(o.ir);
  if (!/^(cheguei|já estou)/.test(r) || o.tipo !== 'visto' || !window.visao) return r;
  // objeto visto: chegando no comodo, olha em volta ate ver e chega perto (seguir objeto por uns segundos)
  const en = o.en || (visao.nomeEn && visao.nomeEn(o.nome)); if (!en) return r;
  const g = gerNav, h0 = M.rumo();
  for (let k = 0; k < 8 && vivo(g); k++) {
    if ((visao.objetos || []).some(x => x.nome === en && x.score > 0.45)) {
      await visao.segue(en); await esp(9000); if (visao.seguindo && visao.segueObj === en) visao.para();
      return r + ' e achei ' + o.nome + '!';
    }
    await giraPara((h0 + (k + 1) * 45) % 360, g); await esp(700);
  }
  return r + ', mas não vi ' + o.nome + ' por aqui agora';
};
// nao sabe onde esta (coisa que a camera conhece): passa pelos comodos olhando em volta ate ver; achando, a memoria guarda
M.procura = async function (en, nome) {
  if (!window.visao || !en) return 'não sei procurar isso';
  const viu = () => (visao.objetos || []).some(x => x.nome === en && x.score > 0.45) && Date.now() - (visao.ultObjetos || 0) < 2000;
  const olha = async g => { const h0 = M.rumo(); for (let k = 0; k < 8 && vivo(g); k++) { await esp(800); if (viu()) return true; await giraPara((h0 + (k + 1) * 45) % 360, g); } return false; };
  let g = ++gerNav;
  if (await olha(g)) return 'achei ' + nome + ' aqui' + (M.comodo() ? ' ' + (/a$/.test(M.comodo()) ? 'na ' : 'no ') + M.comodo() : '');
  for (const l of M.lugares()) {
    if (!vivo(g) || l === M.comodo()) continue;
    const r = await M.vaiPara(l); g = gerNav;
    if (!/^(cheguei|já estou)/.test(r)) continue;
    if (await olha(g)) { if (window.memoria) memoria.viu(nome, l, M.x, M.y, en); return 'achei ' + nome + ' ' + (/a$/.test(l) ? 'na ' : 'no ') + l; }
  }
  return vivo(g) ? 'procurei pela casa e não achei ' + nome : 'parei';
};
M.para = () => { gerNav++; M.navegando = M.passeando = false; };
M.esquece = () => { casa = { lugares: [], caminhos: [] }; grade.clear(); salvaGrade(); cacheV.clear(); M.trilha = null; M.ok = false; M.lugar = ''; salva(); return 'esqueci o mapa da casa'; };
M.resumo = () => M.lugares().length || casa.lugares.length ? 'lugares que eu conheço: ' + (M.lugares().join(', ') || 'nenhum com nome') + (casa.lugares.some(l => l.auto) ? ' (e ' + casa.lugares.filter(l => l.auto).length + ' pontos que mapeei sozinho)' : '') + '. Caminhos: ' + (casa.caminhos.filter(c => c.a[0] !== '#' && c.b[0] !== '#').map(c => c.a + '↔' + c.b).join(', ') || 'pelo mapa') + '.' + (M.comodo() ? ' Acho que estou ' + (/a$/.test(M.comodo()) ? 'na ' : 'no ') + M.comodo() + '.' : '') + (window.memoria ? lugaresComObjetos() : '') : 'ainda não conheço nenhum lugar. Me leve até um cômodo e diga "aqui é a sala".';
M.casa = () => casa;

// sempre ligado: parado e sem nada para fazer, de vez em quando confere onde esta pela imagem
setInterval(async () => {
  if (!casa.lugares.length || M.navegando || M.passeando || !window.visao || !visao.ligada || Date.now() - cmd.t < 3000) return;
  if (Date.now() - (M.okEm || 0) < 20000) return;
  const r = await M.ondeEstou(false); if (r) { M.okEm = Date.now(); if (r.nome !== M.lugarDito) { M.lugarDito = r.nome; log('mapa: estou ' + r.nome + ' (' + r.s.toFixed(2) + ')'); } }
}, 10000);
})();
