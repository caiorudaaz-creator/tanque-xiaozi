'use strict';
// Tanque Amiguinho + XiaoZhi
// O celular conversa por voz com o servidor XiaoZhi (protocolo WebSocket do xiaozhi-esp32)
// e se apresenta como um "dispositivo" com ferramentas MCP. Quando a IA chama uma ferramenta
// (andar, virar, mudar o rosto...), o app manda o comando HTTP para o ESP32 do tanque.

const $ = id => document.getElementById(id);
const VERSAO = '1.29.0';
const OTA_PADRAO = 'https://api.tenclass.net/xiaozhi/ota/';

// ---------------------------------------------------------------- ponte com o Android
// No APK existe window.Android (codigo Java). No teste do PC usamos um substituto.
const NV = window.Android || window.__mockAndroid;
const N = window.N = { http: {}, tank: {}, seq: 1 };
N.onHttp = (id, status, body) => { const f = N.http[id]; delete N.http[id]; if (f) f({ status, body }); };
N.onTank = (id, status, body) => { const f = N.tank[id]; delete N.tank[id]; if (f) f({ status, body }); };
N.onWs = (tipo, dado) => ws.evento(tipo, dado);
N.acha = {};
N.onAcha = (id, txt) => { const f = N.acha[id]; delete N.acha[id]; if (f) f(txt); };
N.onVolta = () => { if (window.fechaControle && $('sCtl').classList.contains('vis')) fechaControle(); else if ($('sCfg').classList.contains('vis')) voltaDoAjuste(); else if ($('sModos').classList.contains('vis')) $('sModos').classList.remove('vis'); else if ($('sAt').classList.contains('vis')) cancelaAtivacao(); };

function httpNet(method, url, headers, body) {
  return new Promise(res => { const id = N.seq++; N.http[id] = res; NV.http(id, method, url, JSON.stringify(headers || {}), body || ''); });
}
let paradaAte = 0;
function tankGet(caminho) {
  return new Promise(res => {
    if (Date.now() < paradaAte && /^\/(j\?x=(?!0&y=0)|m\?v=[1-9]|man\?)/.test(caminho)) { res({ status: 200, body: '{}' }); return; }   // parada de emergencia: ignora movimento atrasado
    if (window.mapa) caminho = mapa.filtra(caminho);   // desvio de obstaculos: vale para todo comando automatico para frente
    const manual = /&m=1/.test(caminho);
    caminho = caminho.replace('&m=1', '');   // a velocidade escolhida (R1/R2) e aplicada na propria placa
    const id = N.seq++; N.tank[id] = r => { try { if (window.mapa) { let j = null; try { j = JSON.parse(r.body); } catch (e) { } mapa.aoComando(caminho + (manual ? '&m=1' : ''), j); } } catch (e) { } res(r); };
    if (window.olhaComando) olhaComando(caminho);   // os olhos ja olham para onde o tanque vai virar
    NV.tank(id, 'http://' + cfg.tq + caminho);
  }).then(r => {
    marcaTanque(r.status === 200);
    if (r.status !== 200) throw new Error('tanque nao respondeu (' + r.status + ')');
    try { return JSON.parse(r.body); } catch (e) { return r.body; }
  });
}

// procura o tanque na rede (o firmware v5 responde ao broadcast "TANQUE?" com o IP dele)
let achando = null, ultAcha = 0;
function achaTanque(manual) {
  if (!NV.acha) return Promise.resolve(null);
  if (achando) return achando;
  ultAcha = Date.now();
  achando = new Promise(res => { const id = N.seq++; N.acha[id] = res; NV.acha(id); }).then(txt => {
    achando = null;
    let j = null; try { j = JSON.parse(txt || 'null'); } catch (e) {}
    if (!j || !j.ip) { if (manual) log('não achei o tanque na rede'); return null; }
    if (j.ip !== cfg.tq) { log('tanque achado em', j.ip, '(antes ' + cfg.tq + ')'); cfg.tq = j.ip; salvaCfg(); }
    else if (manual) log('tanque está em', j.ip);
    return j;
  });
  return achando;
}

// ---------------------------------------------------------------- ajustes
const cfg = Object.assign({ vel: 50, tq: '192.168.4.1', ota: OTA_PADRAO, wake: 'Olá', cont: true, distMin: 40, velSegue: 55, camInv: false, camCabeca: true, camLiga: false, boca: false, autoConecta: true, sempreOuve: true,
  olhoCor: '#38BDF8', coresEmo: false, olhoTam: 100, piscaSeg: 4, curiosidade: 80, alcance: 80, seguirRosto: true, filtroRuido: false, bipe: true, curvaInv: false, iaOlhos: true, tanqueCurioso: true, vozNativa: true, eco: false, achaTq: true, objetos: true, pessoas: true, puxaConversa: true, autonomo: true, carenteMin: 10, rotina: true, horaDormir: 21.5, horaAcordar: 7, caminha: true, corCaminha: 'verde', batCaminha: 25, guarda: false, fotoSorriso: true, danca: true, bebeNome: '', bebeMin: 10, bebeDist: 40, bebeVolume: 70, bebeMexe: true, bebeCabeca: true }, JSON.parse(localStorage.getItem('cfg') || '{}'));
if (cfg.ota === 'https://api.tenclass.com/xiaozhi/ota/') cfg.ota = OTA_PADRAO;   // endereco errado das versoes 1.0.x
if (cfg.calmoV !== 1) { cfg.calmoV = 1; cfg.tanqueCurioso = false; cfg.danca = false; }   // calmo por padrao: o tanque so se mexe com motivo ou pedido
if ((cfg.calmoV2 | 0) < 1) { cfg.calmoV2 = 1; cfg.giroInv = false; cfg.puxaConversa = false; }
if ((cfg.calmoV2 | 0) < 2) { cfg.calmoV2 = 2; cfg.camLiga = true; }
if (!cfg.vozLimpa127) { cfg.vozLimpa127 = true; setTimeout(() => { try { NV.vozEsquece && NV.vozEsquece(); } catch (e) { } }, 3000); }   // 1.27: vozes antigas podiam ter outra frase gravada
cfg.camLiga = true;   // 1.27: a camera fica sempre ligada (ve o tempo todo; so comenta as vezes)   // 1.21: camera sempre ligada (analisa tudo no celular)   // 1.20: o giro 'corrigido sozinho' podia ficar invertido (girava sem parar); quieto por padrao
if (!cfg.cab128) { cfg.cab128 = true; cfg.camCabeca = true; cfg.seguirDinamico = true; }   // 1.28: cabeca sempre ativa no seguir (pescoco centraliza o alvo) e seguir dinamico
if (cfg.olhosV !== 2) { cfg.olhosV = 2; cfg.curiosidade = 80; cfg.alcance = 80; cfg.coresEmo = false; cfg.olhoCor = cfg.olhoCor || '#38BDF8'; }
window.cfg = cfg;
function salvaCfg() { localStorage.setItem('cfg', JSON.stringify(cfg)); }
let ids = JSON.parse(NV.ids());   // {mac, uuid} gerados uma vez e guardados no celular

const linhas = [];
window.appLog = (...a) => log(...a);
function log(...a) {
  const t = new Date().toLocaleTimeString('pt-BR');
  const s = t + ' ' + a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ');
  linhas.push(s); if (linhas.length > 120) linhas.shift();
  if ($('sCfg').classList.contains('vis')) { $('log').textContent = linhas.join('\n'); $('log').scrollTop = 1e9; }
  console.log(s);
}

// ---------------------------------------------------------------- legenda e chips
let subTimer = 0;
function legenda(eu, ele) {
  const s = $('sub'); s.innerHTML = '';
  if (eu) { const e = document.createElement('span'); e.className = 'eu'; e.textContent = eu; s.appendChild(e); }
  if (ele) s.appendChild(document.createTextNode(ele));
  clearTimeout(subTimer); subTimer = setTimeout(() => { $('sub').innerHTML = ''; }, 12000);
}
function chip(id, classe, txt) { const c = $(id); c.className = 'chip ' + classe; c.lastElementChild.textContent = txt; }
let tqOk = null;
function marcaTanque(ok) { if (ok !== tqOk) { tqOk = ok; chip('cTq', ok ? 'ok' : 'er', ok ? 'Tanque' : 'Tanque fora'); } }

// ---------------------------------------------------------------- rosto na tela
// as expressoes (olhos quadrados) ficam em olhos.js: EMOCOES e desenhaOlhos()
// emocoes que o XiaoZhi manda na mensagem "llm" -> emocao do rosto
const DE_XIAOZHI = {
  neutral: 'normal', happy: 'feliz', laughing: 'rindo', funny: 'rindo', sad: 'triste', angry: 'bravo',
  crying: 'triste', loving: 'amor', embarrassed: 'assustado', surprised: 'surpresa', shocked: 'surpresa',
  thinking: 'curioso', winking: 'piscadinha', cool: 'piscadinha', relaxed: 'feliz', delicious: 'feliz',
  kissy: 'amor', confident: 'feliz', sleepy: 'sono', silly: 'rindo', confused: 'tonto',
};
const rosto = { emo: 'normal', alvo: EMOCOES.normal.p.slice(), atual: EMOCOES.normal.p.slice(), boca: 0, pisca: 0, proxPisca: 0,
  olhar: 0, alvoOlhar: 0, olharY: 0, alvoOlharY: 0, vOlhar: 0, vOlharY: 0, piscaIni: -1e9, piscaDupla: 0, curiosoAte: 0, ultEspiada: 0, aperta: 0, ate: 0, comendoAte: 0, pulo: 0, toque: null, inclina: 0, inclinaAlvo: 0, proxCuriosa: 0, olhoMaior: 0, olhoMaiorAlvo: 0 };
let emoTanqueEnviada = -2, emoTanqueT = 0;
function mostra(nome) {
  if (!EMOCOES[nome]) nome = 'normal';
  rosto.emo = nome; rosto.alvo = EMOCOES[nome].p.slice();
}
function mandaTanque(nome, forca) {
  const v = EMOCOES[nome].t;
  if (forca || v !== emoTanqueEnviada || Date.now() - emoTanqueT > 8000) {
    if (!forca && Date.now() - emoTanqueT < 1200) return;   // nao entope o ESP32
    emoTanqueEnviada = v; emoTanqueT = Date.now();
    tankGet('/emo?v=' + v).catch(() => {});
  }
}
// reacao passageira: mostra a emocao por "ms" e depois volta ao humor do bichinho
function reage(nome, ms = 2500, tanque = true) {
  if (!EMOCOES[nome]) nome = 'normal';
  mostra(nome); rosto.ate = Date.now() + ms;
  if (tanque) mandaTanque(nome);
}
function mudaEmocao(nome) { reage(nome, 4000); mandaTanque(EMOCOES[nome] ? nome : 'normal', true); }
const cv = $('face'), g = cv.getContext('2d');
function ajustaTela() { const d = Math.min(window.devicePixelRatio || 1, 1.25); /* menos pixels = pagina leve, sobra folego pro som */ cv.width = innerWidth * d; cv.height = innerHeight * d; g.setTransform(d, 0, 0, d, 0, 0); }
addEventListener('resize', ajustaTela); ajustaTela();
function cor(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
function geometria() {
  const W = innerWidth, H = innerHeight, s = Math.min(W * 0.6, H * 1.1);
  return { W, H, s, cx: W / 2, cy: H * 0.48 };
}
// cor dos olhos: azul (ou a escolhida) sempre; se "cores por emocao" estiver ligado, cada emocao tem a sua
function corOlho(emo) {
  if (corIaAte > Date.now()) return corIa;
  if (cfg.coresEmo) return EMOCOES[emo].c;
  if (emo === 'dormindo') return cor(cfg.olhoCor, 0.6);
  return cfg.olhoCor;
}
let ultQuadro = 0;
function desenha(t) {
  if (t - ultQuadro < 30 || (window.bebe && bebe.ativo)) { requestAnimationFrame(desenha); return; }   // ~30 quadros/s: sobra processador para o audio
  ultQuadro = t;
  const { W, H, s, cx } = geometria(), A = rosto.atual, B = rosto.alvo, agora = Date.now();
  if (rosto.ate && agora > rosto.ate) { rosto.ate = 0; mostra(pet.humor()); }
  for (let i = 0; i < A.length; i++) A[i] += (B[i] - A[i]) * 0.18;
  const dorme = rosto.emo === 'dormindo';
  const dt = Math.min(0.06, (t - (desenha.tAnt || t)) / 1000); desenha.tAnt = t;
  // piscar natural: rapido (~180 ms, em seno), em intervalos aleatorios, as vezes piscada dupla
  if (!dorme && t > rosto.proxPisca) {
    rosto.pisca = 1; rosto.proxPisca = t + cfg.piscaSeg * 1000 * (0.55 + Math.random() * 0.65);
    if (Math.random() < 0.18) rosto.piscaDupla = t + 260;
  }
  if (rosto.piscaDupla && t > rosto.piscaDupla) { rosto.piscaDupla = 0; rosto.pisca = 1; }
  if (rosto.pisca) { rosto.pisca = 0; if (t - rosto.piscaIni > 200) rosto.piscaIni = t; }   // quem quiser piscar faz rosto.pisca = 1
  if (tqOlhar.ate > agora && !rosto.toque && !(cfg.seguirRosto && window.visao && visao.alvo)) {   // tanque virando: olhos vao na frente
    rosto.alvoOlhar = tqOlhar.x; rosto.alvoOlharY = tqOlhar.v; rosto.proxCuriosa = t + 1500;
  } else if (tqOlhar.ate && tqOlhar.ate <= agora) { tqOlhar.ate = 0; if (!rosto.toque) { rosto.alvoOlhar = 0; rosto.alvoOlharY = 0; } }
  curiosidade(t, dorme);
  rosto.inclina += (rosto.inclinaAlvo - rosto.inclina) * 0.08;
  rosto.olhoMaior += (rosto.olhoMaiorAlvo - rosto.olhoMaior) * 0.1;
  // olhar com "mola": sai devagar, acelera e para macio (sem pulos). Olhada grande as vezes vem com piscada
  const salto = Math.hypot(rosto.alvoOlhar - (desenha.alvoAnt || 0), rosto.alvoOlharY - (desenha.alvoAntY || 0));
  if (salto > 0.7 && !dorme && Math.random() < 0.4 && t - rosto.piscaIni > 600) rosto.piscaIni = t;
  desenha.alvoAnt = rosto.alvoOlhar; desenha.alvoAntY = rosto.alvoOlharY;
  const w = 10, z = 0.92;                                   // rigidez e amortecimento da mola
  rosto.vOlhar += (w * w * (rosto.alvoOlhar - rosto.olhar) - 2 * z * w * rosto.vOlhar) * dt; rosto.olhar += rosto.vOlhar * dt;
  rosto.vOlharY += (w * w * (rosto.alvoOlharY - rosto.olharY) - 2 * z * w * rosto.vOlharY) * dt; rosto.olharY += rosto.vOlharY * dt;
  rosto.aperta += ((rosto.emo === 'curioso' || estaCurioso(t) ? 1 : 0) - rosto.aperta) * 0.08;   // curioso: aperta um pouquinho os olhos
  rosto.pulo *= 0.9;
  const nivel = audioSaida.nivel();
  rosto.boca += (nivel - rosto.boca) * 0.4;
  const cy = H * 0.48 - Math.abs(Math.sin(t / 90)) * rosto.pulo * s * 0.12 + (dorme ? Math.sin(t / 900) * s * 0.01 : 0)
           + (agora < rosto.comendoAte ? Math.abs(Math.sin(t / 110)) * s * 0.025 : 0);   // mastigando: balanca
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const fp = (t - rosto.piscaIni) / 180, fechado = fp >= 0 && fp < 1 ? Math.sin(Math.PI * fp) : 0;
  desenhaOlhos(g, cx, cy, s, { emo: rosto.emo, P: A, B: EMOCOES[rosto.emo].b, cor: corOlho(rosto.emo), tam: cfg.olhoTam / 100, alcance: cfg.alcance / 100, olhar: rosto.olhar, olharY: rosto.olharY,
    fechado, t, nivel: Math.max(rosto.boca, estado === 'ouvindo' ? Math.min(0.15, micNivel * 0.6) : 0), respira: !dorme, olhoMaior: rosto.olhoMaior, inclina: rosto.inclina, aperta: rosto.aperta, boca: cfg.boca, comendo: agora < rosto.comendoAte });
  // escutando: os olhos ganham um contorno fino
  requestAnimationFrame(desenha);
}
// Olhar: normalmente fica no meio, piscando, com micro-movimentos bem pequenos.
// Curioso (XiaoZhi pensando, viu algo novo, explorando, vigiando, sozinho procurando alguem) olha em volta, inclusive nas diagonais.
function estaCurioso(t) {
  const A = window.autonomia;
  return rosto.emo === 'curioso' || Date.now() < rosto.curiosoAte || !!(A && (A.modo === 'explora' || A.modo === 'vigia' || A.carente));
}
window.ficaCurioso = ms => { rosto.curiosoAte = Math.max(rosto.curiosoAte, Date.now() + (ms || 5000)); rosto.proxCuriosa = 0; };
const DIRECOES = [[1, 0], [-1, 0], [0.8, -0.7], [-0.8, -0.7], [0.75, 0.6], [-0.75, 0.6], [0, -0.85], [0.3, 0.5], [-0.3, 0.5]];
function curiosidade(t, dorme) {
  const seguindoRosto = cfg.seguirRosto && window.visao && visao.alvo;
  const conversando = estado !== 'parado' && Date.now() - ultConversa < 12000;
  const ocupado = rosto.toque || seguindoRosto || dorme || conversando || estado === 'falando' || tqOlhar.ate > Date.now();
  if (ocupado || t < rosto.proxCuriosa) return;
  const c = cfg.curiosidade / 100;                          // 0 = quieto, 1 = muito curioso
  const livre = () => !rosto.toque && !(cfg.seguirRosto && window.visao && visao.alvo) && !(estado !== 'parado' && Date.now() - ultConversa < 12000) && !(tqOlhar.ate > Date.now());
  const vai = (x, y, ms) => setTimeout(() => { if (livre()) { rosto.alvoOlhar = x; rosto.alvoOlharY = y; } }, ms);
  if (!estaCurioso(t) || c <= 0) {
    // parado: centro, as vezes um micro-movimento (como olho de verdade); de vez em quando uma espiada rapida
    rosto.proxCuriosa = t + 2200 + Math.random() * 3500;
    rosto.olhoMaiorAlvo = 0;
    if (Math.random() < 0.4) vai((Math.random() - 0.5) * 0.16, (Math.random() - 0.5) * 0.1, 0); else vai(0, 0, 0);
    if (c > 0 && t - rosto.ultEspiada > (35000 + Math.random() * 40000) * (1.6 - c)) { rosto.ultEspiada = t; ficaCurioso(3500); }
    return;
  }
  // curioso: olha para um lado ou diagonal, segura um pouco, as vezes volta ao meio
  rosto.proxCuriosa = t + (900 + Math.random() * 1500) * (1.5 - c * 0.6);
  const r = Math.random();
  if (r < 0.7) {
    const [x, y] = sorteia(DIRECOES), k = 0.7 + Math.random() * 0.3;
    vai(x * k, y * k, 0);
    rosto.olhoMaiorAlvo = Math.random() < 0.3 ? 0.1 : 0;
    if (Math.random() < 0.2) tanqueEspia();
  } else if (r < 0.85) { vai(0, 0, 0); rosto.olhoMaiorAlvo = 0; }
  else { rosto.pisca = 1; rosto.piscaDupla = t + 260; }   // piscada dupla, pensativo
}
// os olhos acompanham o tanque: quando ele vai virar (comando de joystick, manobra, voz, modos, outro celular), olham para o lado da curva
function olhaComando(c) { try { olhaComandoJa(c); } catch (e) { } }
function olhaComandoJa(c) {
  const lado = cfg.curvaInv ? 1 : -1;                        // direita do robo = esquerda da tela (tela virada pra frente)
  let x = 0, v = 0;
  if (c.startsWith('/j?')) {
    const m = c.match(/[?&]x=(-?\d+)/), n = c.match(/[?&]y=(-?\d+)/);
    const jx = m ? +m[1] / 100 : 0, jy = n ? +n[1] / 100 : 0;
    if (Math.abs(jx) < 0.12 && jy > -0.15) return;           // reto pra frente ou parado: nada muda
    x = Math.max(-1, Math.min(1, lado * jx * 1.5)); v = jy < -0.15 ? 0.45 : 0;
  } else if (c.startsWith('/man?')) {
    const k = +(c.match(/v=(\d+)/) || [])[1];
    if (k === 0) x = -lado * 0.9; else if (k === 1 || k === 2) x = lado * 0.9; else return;
  } else return;
  tqOlhar.x = x; tqOlhar.v = v; tqOlhar.ate = Date.now() + (c.startsWith('/man?') ? 1800 : 600);
}
window.olhaComando = olhaComando;
window.tqOlharBusca = (lado, vert) => {   // seguindo e perdeu o alvo: os olhos procuram para o lado e a altura estimados
  try { tqOlhar.x = (cfg.curvaInv ? 1 : -1) * lado * 0.85; tqOlhar.v = vert > 0 ? -0.6 : vert < 0 ? 0.5 : 0; tqOlhar.ate = Date.now() + 500; } catch (e) { }
};
// olhadinha leve com o pescoco (2 a 5 graus, variando): o tanque nao anda sem comando
let ultEspia = 0, cabRepouso = 50;
function tanqueEspia() {
  if ((window.bebe && bebe.ativo) || !tqOk || !tqUlt || tqUlt.m || tqUlt.p || pet.dormindo || movendo || (window.visao && visao.seguindo) || (window.autonomia && (autonomia.jogo || autonomia.modo)) || dirigindo()) return;
  if ((window.atividade && atividade.nome) || esperandoAcao || (window.mapa && (mapa.navegando || mapa.passeando || mapa.mapeando))) return;   // fazendo (ou para fazer) outra coisa: nao mexe
  if (cfg.olhadinhas === false || Date.now() - ultEspia < 4000) return;
  ultEspia = Date.now();
  if (window.aprende) { if (aprende.evitada('mov:olhadinha')) return; if (aprende.ultimaHa() > 30000) aprende.registra('mov:olhadinha', 'olhadinha com o pescoço'); }   // reprovou (L2/para/seta)? para de fazer
  if (Math.random() < 0.4) { olhadinhaCorpo(); return; }       // as vezes usa as esteiras como pescoco (giro curtinho) e levanta a cabeca
  const graus = 2 + Math.random() * 3, v = Math.round(graus * 1.2) * (Math.random() < 0.5 ? -1 : 1);   // ~1,2 unidade por grau
  tankGet('/cab?v=' + (cabRepouso + v)).catch(() => {});
  setTimeout(() => { if (!(window.visao && visao.seguindo) && !movendo) tankGet('/cab?v=' + cabRepouso).catch(() => {}); }, 1200 + Math.random() * 1500);
}
// esteiras como pescoco: giro curtinho medido (giroscopio, se tiver) e cabeca para cima; depois volta
// a cabeca usa /cab?v=0..100, que a placa ja limita entre "Cabeca · baixo" e "Cabeca · cima" dos Ajustes do tanque
let olhandoCorpo = 0;
async function olhadinhaCorpo() {
  if (window.mapa && mapa.imu && (mapa.imu.pego || mapa.imu.postura)) return;
  const meu = ++olhandoCorpo, lado = Math.random() < 0.5 ? -1 : 1, g = Math.round(8 + Math.random() * 10) * lado;
  const vivo = () => meu === olhandoCorpo && !movendo && !(window.visao && visao.seguindo) && !(window.atividade && atividade.nome && atividade.nome !== 'olhar');
  tankGet('/cab?v=' + Math.min(100, cabRepouso + 12 + Math.round(Math.random() * 10))).catch(() => {});
  await tankGet('/gira?g=' + g).catch(() => {});
  await esperaMs(1500 + Math.random() * 1500);
  if (!vivo()) return;
  await tankGet('/gira?g=' + (-g)).catch(() => {});
  await esperaMs(700);
  if (vivo()) tankGet('/cab?v=' + cabRepouso).catch(() => {});
}
const esperaMs = ms => new Promise(r => setTimeout(r, ms));
// "olha ao redor": vira em passos curtos para um lado e para o outro, olhando com a cabeca para cima
async function olhaAoRedor() {
  if (window.comecaAtividade) comecaAtividade('olhar');
  const meu = ++olhandoCorpo, vivo = () => meu === olhandoCorpo && (!window.atividade || !atividade.nome || atividade.nome === 'olhar');
  const passos = [[-30, 70], [-30, 55], [90, 75], [30, 60], [-60, 50]];   // [graus, cabeca 0-100]: esquerda, mais esquerda, direita..., volta ao meio
  for (const [g, cab] of passos) {
    if (!vivo()) return;
    tankGet('/cab?v=' + cab).catch(() => {});
    await tankGet('/gira?g=' + g).catch(() => {});
    await esperaMs(Math.abs(g) * 25 + 900);                       // gira e para um pouco para olhar
    window.ficaCurioso && ficaCurioso(1500);
  }
  if (vivo()) { tankGet('/cab?v=' + cabRepouso).catch(() => {}); if (window.encerraAtividade && atividade.nome === 'olhar') encerraAtividade('olhou ao redor'); }
}
setInterval(() => { if (Math.random() < 0.35) tanqueEspia(); }, 6000);

// mexidinhas sozinho (modo normal): tremidinha de vez em quando e, as vezes, sacudida de cachorrinho
// (reprovar com seta esquerda, L2 ou "para" faz ele parar de fazer; Ajustes desliga)
let ultMexe = Date.now();
function tanqueMexidinha() {
  if (cfg.mexidinhas === false || (window.bebe && (bebe.ativo || bebe.babaOn)) || !tqOk || !tqUlt || tqUlt.m || tqUlt.p || pet.dormindo || movendo || dirigindo()) return;
  if ((window.visao && visao.seguindo) || (window.autonomia && (autonomia.jogo || autonomia.modo)) || (window.atividade && atividade.nome) || esperandoAcao || (window.mapa && (mapa.navegando || mapa.passeando || mapa.mapeando))) return;
  if (window.mapa && mapa.imu && (mapa.imu.pego || mapa.imu.postura)) return;   // no colo ou deitado: nao
  if (Date.now() - ultMexe < 45000 || Date.now() - ultConversa < 15000) return;
  const sacode = Math.random() < 0.25, chave = sacode ? 'mov:sacudida' : 'mov:tremidinha';
  if (window.aprende && aprende.evitada(chave)) return;
  ultMexe = Date.now();
  if (window.aprende && aprende.ultimaHa() > 30000) aprende.registra(chave, sacode ? 'sacudida de cachorrinho' : 'tremidinha');
  if (sacode) { tankGet('/sacode?n=6&f=70&ms=80').catch(() => {}); reage('rindo', 1500, false); }
  else { const l = Math.random() < 0.5 ? -1 : 1; tankGet('/j?x=' + l * 26 + '&y=0').catch(() => {}); setTimeout(() => tankGet('/j?x=' + (-l * 26) + '&y=0').catch(() => {}), 140); setTimeout(() => tankGet('/j?x=0&y=0').catch(() => {}), 280); }
}
setInterval(() => { if (Math.random() < 0.3) tanqueMexidinha(); }, 10000);
// giro exato em graus (com o giroscopio a placa confere e corrige; sem ele, pelo tempo calibrado)
function giraGraus(g) {
  g = Math.max(-720, Math.min(720, Math.round(g)));
  return tankGet('/gira?g=' + g).then(r => r && r.g !== undefined ? 'girando ' + Math.abs(g) + ' graus para a ' + (g < 0 ? 'esquerda' : 'direita') + (r.imu ? ' (medido pelo giroscópio)' : '') : 'a placa do tanque precisa ser atualizada para girar em graus');
}
const NUM_PT = { um: 1, uma: 1, dois: 2, duas: 2, 'três': 3, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, quinze: 15, vinte: 20, trinta: 30, quarenta: 40, 'quarenta e cinco': 45, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, 'cento e vinte': 120, 'cento e trinta e cinco': 135, 'cento e cinquenta': 150, 'cento e oitenta': 180, duzentos: 200, 'duzentos e setenta': 270, trezentos: 300, 'trezentos e sessenta': 360 };
function grausDaFala(t) {
  if (/meia volta/.test(t)) return 180;
  if (/\b(uma|1) volta( inteira| completa)?\b/.test(t)) return 360;
  const m = t.match(/(\d{1,3})\s*(graus|grau|°)/); if (m) return +m[1];
  const m2 = t.match(/\b(gira|gire|girar|vira|vire|virar|roda|rode)\b\D{0,20}?(\d{1,3})\b/); if (m2) return +m2[2];
  const nomes = Object.keys(NUM_PT).sort((a, b) => b.length - a.length);
  for (const n of nomes) if (new RegExp('\\b' + n + ' (graus|grau)\\b').test(t)) return NUM_PT[n];
  return 0;
}

// ---------------------------------------------------------------- olhos ligados a conversa
// ouvindo: olha para a pessoa, atento; pensando: olha pra cima de lado; falando: emocao do assunto
let ultConversa = 0;
const PALAVRAS = [   // [expressao, palavras/emoji que puxam ela] (procura no que a pessoa disse e no que ele responde)
  ['rindo', /(kkk|haha|hehe|hihi|rsrs|piada|engraçad|divertid|😂|🤣|😆|😹)/i],
  ['feliz', /(legal|oba|eba|que bom|adoro|feliz|alegr|parabéns|incrível|show|maravilh|demais|😀|😃|😄|😁|😊|🙂|🎉|👍)/i],
  ['amor', /(te amo|amo voc|amor|carinho|abraç|beij|fofo|fofinh|querid|❤|💕|😍|🥰|😘)/i],
  ['triste', /(triste|chor|saudade|sozinh|que pena|desculp|perd[ie]|machuc|dodói|😢|😭|😞|☹|🙁)/i],
  ['bravo', /(bravo|raiva|irritad|chato|para com isso|não gostei|😠|😡|🤬)/i],
  ['assustado', /(medo|assust|monstro|fantasma|escuro|socorro|😱|😨|😰)/i],
  ['surpresa', /(uau|nossa|caramba|sério\?|jura\?|não acredito|que incrível|😮|😲|🤯)/i],
  ['sono', /(sono|dormir|cansad|boa noite|bocej|😴|🥱)/i],
  ['piscadinha', /(segredo|brincadeirinha|tô brincando|😉|😜)/i],
  ['tonto', /(tont|girar|rodar|confus|😵)/i],
  ['curioso', /(o que é o que é|charada|adivinh|por que|curios|🤔|\?)/i],
];
function emocaoDoTexto(t) {
  if (!t) return null;
  for (const [e, re] of PALAVRAS) if (re.test(t)) return e;
  return null;
}
function direcaoDoTexto(t) {   // "olha pra esquerda", "lá em cima"...
  if (!t) return null;
  const d = {}; let achou = false;
  if (/esquerd/i.test(t)) { d.x = 0.9; achou = true; }       // esquerda dele = direita da tela vista de frente
  if (/direit/i.test(t)) { d.x = -0.9; achou = true; }
  if (/(em cima|pra cima|para cima|céu|teto|alto)/i.test(t)) { d.y = -0.8; achou = true; }
  if (/(embaixo|pra baixo|para baixo|chão)/i.test(t)) { d.y = 0.8; achou = true; }
  return achou ? d : null;
}
function olhaPara(x, y, ms) {
  if (rosto.toque || (cfg.seguirRosto && window.visao && visao.alvo)) return;
  rosto.alvoOlhar = x; rosto.alvoOlharY = y;
  if (ms) setTimeout(() => { if (!rosto.toque) { rosto.alvoOlhar = 0; rosto.alvoOlharY = estado === 'ouvindo' ? -0.1 : 0; } }, ms);
}
function olhosConversa(fase, a, b) {
  ultConversa = Date.now();
  if (fase === 'ouvindo') {            // atento, olhando pra pessoa
    rosto.inclinaAlvo = 0; rosto.olhoMaiorAlvo = 0;
    olhaPara(0, -0.1);
    if (!rosto.ate && rosto.emo === 'curioso') mostra(pet.humor());
  } else if (fase === 'pensando') {    // ouviu: pensa olhando pra cima, de lado, e ja reage ao que ouviu
    const e = emocaoDoTexto(a), d = direcaoDoTexto(a);
    if (e && e !== 'curioso') reage(e, 2500);
    else reage('curioso', 1500, false);
    if (d) olhaPara(d.x || 0, d.y || 0, 2500); else olhaPara(0.55, -0.6, 1600);
  } else if (fase === 'falando') {     // vai responder: volta a olhar pra pessoa
    rosto.inclinaAlvo = 0; olhaPara(0, -0.05);
  } else if (fase === 'emocao') {      // emocao que o XiaoZhi mandou (mais confiavel)
    const e = DE_XIAOZHI[a] || emocaoDoTexto(b);
    if (e) mudaEmocao(e);
  } else if (fase === 'frase') {       // cada frase da resposta pode mudar a expressao e o olhar
    const e = emocaoDoTexto(a), d = direcaoDoTexto(a);
    if (e && e !== 'curioso') reage(e, 4000);
    if (d) olhaPara(d.x || 0, d.y || 0, 1800);
  }
}

// ---------------------------------------------------------------- sons de bichinho (feitos na hora, sem arquivos)
function som(tipo) {
  if (estado === 'falando') return;
  audioSaida.inicia();
  const ctx = audioSaida.ctx, t0 = ctx.currentTime;
  const bip = (f0, f1, ini, dur, vol = 0.18, forma = 'sine') => {
    const o = ctx.createOscillator(), v = ctx.createGain();
    o.type = forma; o.frequency.setValueAtTime(f0, t0 + ini); o.frequency.exponentialRampToValueAtTime(f1, t0 + ini + dur);
    v.gain.setValueAtTime(0.0001, t0 + ini); v.gain.exponentialRampToValueAtTime(vol, t0 + ini + 0.02); v.gain.exponentialRampToValueAtTime(0.0001, t0 + ini + dur);
    o.connect(v); v.connect(audioSaida.ganho); o.start(t0 + ini); o.stop(t0 + ini + dur + 0.05);
  };
  if (tipo === 'feliz') { bip(600, 900, 0, 0.12); bip(800, 1300, 0.13, 0.16); }
  else if (tipo === 'risada') { for (let i = 0; i < 5; i++) bip(900 - i * 40, 1200 - i * 60, i * 0.09, 0.07, 0.15); }
  else if (tipo === 'triste') { bip(700, 380, 0, 0.5, 0.15, 'triangle'); }
  else if (tipo === 'bravo') { bip(220, 160, 0, 0.25, 0.2, 'sawtooth'); bip(200, 140, 0.28, 0.3, 0.2, 'sawtooth'); }
  else if (tipo === 'susto') { bip(500, 1600, 0, 0.15, 0.2, 'square'); }
  else if (tipo === 'ronrona') { for (let i = 0; i < 6; i++) bip(90, 80, i * 0.11, 0.1, 0.12, 'triangle'); }
  else if (tipo === 'nham') { for (let i = 0; i < 4; i++) bip(300, 180, i * 0.4, 0.12, 0.2, 'square'); }
  else if (tipo === 'bocejo') { bip(500, 250, 0, 0.9, 0.12, 'triangle'); }
  else if (tipo === 'tonto') { for (let i = 0; i < 4; i++) bip(400 + (i % 2) * 300, 700 - (i % 2) * 300, i * 0.15, 0.15, 0.12); }
  else if (tipo === 'oi') { bip(500, 800, 0, 0.1); bip(900, 700, 0.12, 0.12); }
}

// ---------------------------------------------------------------- bichinho virtual: fome, sono e alegria
let balaoT = 0;
function balao(txt, ms = 2200) {
  const b = $('balao'); b.textContent = txt; b.classList.add('vis');
  clearTimeout(balaoT); balaoT = setTimeout(() => b.classList.remove('vis'), ms);
}
const sorteia = a => a[Math.floor(Math.random() * a.length)];
const lim = v => Math.max(0, Math.min(100, v));
const pet = Object.assign({ fome: 80, energia: 80, alegria: 80, t: Date.now(), dormindo: false, ultReclama: 0 }, JSON.parse(localStorage.getItem('pet') || '{}'));
pet.salva = () => localStorage.setItem('pet', JSON.stringify({ fome: pet.fome, energia: pet.energia, alegria: pet.alegria, t: pet.t, dormindo: pet.dormindo }));
// fome = barriga cheia (100 = satisfeito); energia; alegria
pet.passa = () => {
  const min = Math.min(600, (Date.now() - pet.t) / 60000); pet.t = Date.now();
  const tqB = (() => { try { return tqUlt; } catch (e) { return null; } })();
  pet.fome = tqB && tqB.bat > 0 ? lim(tqB.bat) : Math.max(60, lim(pet.fome - min / 2.5));   // 1.27: a fome e a bateria do tanque (sem bateria medida, nao pede comida)
  pet.energia = lim(pet.dormindo ? pet.energia + min * 4 : pet.energia - min / 3);
  pet.alegria = lim(pet.alegria - min / 2);
  if (pet.dormindo && pet.energia >= 100) { pet.acorda(); balao('Dormi bem! ☀️'); }
  pet.salva(); pet.barras();
};
pet.humor = () => {
  if (pet.dormindo) return 'dormindo';
  return 'normal';   // parado o rosto fica SEMPRE no padrao quadrado; fome/sono/alegria so aparecem em reacoes rapidas
};
pet.barras = () => { window.menuAtualiza && menuAtualiza(); };   // fome/sono/alegria nao aparecem na tela (so os olhos)
pet.ganha = (k, v) => { pet[k] = lim(pet[k] + v); pet.salva(); pet.barras(); };
pet.come = () => {
  if (pet.dormindo) { balao('Zzz…'); return 'está dormindo'; }
  if (pet.fome > 95) { reage('normal', 1500); balao('Tô cheio! 😮‍💨'); som('triste'); return 'está de barriga cheia'; }
  rosto.comendoAte = Date.now() + 1800; reage('feliz', 2600); som('nham');
  setTimeout(() => { balao(sorteia(['Delícia! 😋', 'Nham nham!', 'Hmmm, que bom!'])); som('feliz'); }, 1800);
  pet.ganha('fome', 30); pet.ganha('alegria', 5);
  return 'comeu, agora a barriga está ' + Math.round(pet.fome) + '% cheia';
};
pet.dorme = () => {
  if (estado !== 'parado') setTimeout(() => { ws.fecha(); vaiPara('parado'); }, 4000);   // deixa ele dizer boa noite
  pet.dormindo = true; pet.salva(); pet.barras(); som('bocejo'); balao('Boa noite… 😴');
  mostra('dormindo'); rosto.ate = 0; mandaTanque('sono', true);
  return 'foi dormir';
};
pet.acorda = (bravo) => {
  pet.dormindo = false; pet.salva(); pet.barras();
  if (cfg.autoConecta && !usuarioParou && estado === 'parado') setTimeout(() => { if (estado === 'parado') comeca(); }, 1500);
  if (bravo) { reage('bravo', 2200); som('bravo'); balao('Ei! Eu tava dormindo! 😠'); pet.ganha('alegria', -5); }
  else { reage('surpresa', 1200); som('oi'); }
  return 'acordou';
};
pet.brinca = () => {
  if (pet.dormindo) return pet.acorda(true);
  if (pet.energia < 10) { reage('cansado', 2000); balao('Tô cansadinho…'); som('bocejo'); return 'está cansado demais para brincar'; }
  rosto.pulo = 1; reage('rindo', 2200); som('risada'); balao(sorteia(['Uhuu! 🎉', 'Iupiii!', 'De novo! De novo!']));
  pet.ganha('alegria', 12); pet.ganha('energia', -4);
  return 'brincou e ficou feliz';
};
pet.estado = () => {
  const f = pet.fome < 25 ? 'com muita fome' : pet.fome < 50 ? 'com um pouco de fome' : 'de barriga cheia';
  const e = pet.dormindo ? 'dormindo' : pet.energia < 25 ? 'muito cansado' : pet.energia < 50 ? 'um pouco cansado' : 'com energia';
  const a = pet.alegria < 25 ? 'triste e querendo carinho' : pet.alegria < 60 ? 'tranquilo' : 'muito feliz';
  return `Você está ${f}, ${e} e ${a}. (fome ${Math.round(pet.fome)}/100 cheio, energia ${Math.round(pet.energia)}/100, alegria ${Math.round(pet.alegria)}/100)`;
};
// reclama de vez em quando se alguma necessidade estiver baixa
setInterval(() => {
  pet.passa();
  if (estado !== 'parado' || pet.dormindo || Date.now() - pet.ultReclama < 45000 || rosto.ate) return;
  let txt = '';
  if (pet.fome < 25) txt = sorteia(['Tô com fome… 🍎', 'Minha barriga tá roncando!']);
  else if (pet.energia < 25) txt = sorteia(['Que sono… 🥱', 'Quero dormir…']);
  else if (pet.alegria < 25) txt = sorteia(['Brinca comigo? 🥺', 'Me faz um carinho?']);
  if (txt) { pet.ultReclama = Date.now(); balao(txt, 3000); reage(pet.fome < 25 || pet.alegria < 25 ? 'triste' : 'cansado', 1500); som(pet.energia < 25 ? 'bocejo' : 'triste'); }
}, 10000);

// ---------------------------------------------------------------- toques no rosto
const toques = [];
function ondeTocou(x, y) {
  const { s, cx, cy } = geometria();
  for (const lado of [-1, 1]) if (Math.abs(x - (cx + lado * s * 0.25)) < s * 0.19 && Math.abs(y - cy) < s * 0.2) return 'olho';
  if (Math.abs(x - cx) < s * 0.18 && Math.abs(y - (cy + s * 0.27)) < s * 0.1) return 'boca';
  if (y < cy - s * 0.2) return 'cabeca';
  return 'rosto';
}
cv.addEventListener('pointerdown', e => {
  audioSaida.inicia();
  rosto.toque = { x: e.clientX, y: e.clientY, t: Date.now(), anda: 0, ultCarinho: 0 };
  segue(e);
});
function segue(e) {
  const { s, cx } = geometria();
  rosto.alvoOlhar = Math.max(-1, Math.min(1, (e.clientX - cx) / (s * 0.8)));
  rosto.alvoOlharY = Math.max(-1, Math.min(1, (e.clientY - innerHeight * 0.48) / (s * 0.6)));
}
cv.addEventListener('pointermove', e => {
  const q = rosto.toque; if (!q) return;
  q.anda += Math.hypot(e.clientX - (q.px || q.x), e.clientY - (q.py || q.y)); q.px = e.clientX; q.py = e.clientY;
  segue(e);
  if (q.anda > 120 && Date.now() - q.ultCarinho > 700 && !pet.dormindo) {   // fazendo carinho (arrastando o dedo)
    q.ultCarinho = Date.now(); q.anda = 60;
    reage('amor', 2200); som('ronrona'); pet.ganha('alegria', 3);
    if (Math.random() < 0.5) balao(sorteia(['Hihihi 🥰', 'Que gostoso!', 'Mais carinho!', '♥ ♥ ♥', 'Rrrrrr…']));
  }
});
const soltou = e => {
  const q = rosto.toque; rosto.toque = null; if (!q) return;
  setTimeout(() => { if (!rosto.toque) { rosto.alvoOlhar = 0; rosto.alvoOlharY = 0; } }, 1200);
  if (q.anda > 40 || e.type === 'pointercancel') return;
  const dur = Date.now() - q.t;
  if (pet.dormindo) { pet.acorda(true); return; }
  if (dur > 700) { reage('amor', 3000); som('feliz'); balao(sorteia(['Abraço! 🤗', 'Eu gosto de você!'])); pet.ganha('alegria', 8); return; }
  const agora = Date.now(); toques.push(agora); while (toques.length && agora - toques[0] > 2500) toques.shift();
  const onde = ondeTocou(q.x, q.y);
  if (onde === 'olho') { reage('assustado', 1300); som('susto'); balao(sorteia(['Ai, meu olho! 😣', 'Ui!'])); }
  else if (onde === 'boca') { if (pet.fome < 60) { balao('Tem comida? 🍎'); reage('surpresa', 1500); som('oi'); } else { reage('rindo', 1200); som('risada'); } }
  else if (onde === 'cabeca') { reage('feliz', 1800); som('feliz'); balao(sorteia(['Hehe!', 'Cafuné! 😊'])); pet.ganha('alegria', 2); }
  else { reage('rindo', 1300); som('risada'); pet.ganha('alegria', 2); if (Math.random() < 0.3) balao(sorteia(['Cosquinha! 😆', 'Hihihi!'])); }
};
cv.addEventListener('pointerup', soltou); cv.addEventListener('pointercancel', soltou);
// sacudiu o celular: fica tonto
let ultSacode = 0;
addEventListener('devicemotion', e => {
  const a = e.accelerationIncludingGravity; if (!a) return;
  const m = Math.hypot(a.x || 0, a.y || 0, a.z || 0);
  if (m > 32 && Date.now() - ultSacode > 4000) { ultSacode = Date.now(); if (pet.dormindo) pet.acorda(true); else { reage('tonto', 3000); som('tonto'); balao('Para de me sacudir! 😵'); } }
});

// ---------------------------------------------------------------- audio de saida (voz do XiaoZhi)
const audioSaida = {
  ctx: null, dec: null, sr: 24000, prox: 0, ts: 0, an: null, buf: null, fontes: new Set(), pendentes: 0,
  inicia() {
    if (!this.ctx) {
      try { this.ctx = new AudioContext({ latencyHint: 'playback' }); } catch (e) { this.ctx = new AudioContext(); }
      this.ganho = this.ctx.createGain(); this.an = this.ctx.createAnalyser(); this.an.fftSize = 512;
      this.ganho.connect(this.an); this.an.connect(this.ctx.destination);
      this.buf = new Float32Array(512);
    }
    this.ctx.resume();
  },
  nativa: false, est: { tocando: false, nivel: 0 }, estT: 0,
  config(sr) {
    this.sr = sr || 24000;
    // voz tocada pelo proprio Android (nao engasga quando a pagina esta ocupada)
    try { this.nativa = !!(NV.vozConfig && NV.vozConfig(this.sr, !!cfg.vozNativa) === 'ok'); } catch (e) { this.nativa = false; }
    log('voz', this.nativa ? 'nativa' : 'pela pagina', this.sr + ' Hz');
    if (!this.nativa) this.config2();
  },
  config2() {
    if (this.dec) try { this.dec.close(); } catch (e) {}
    this.dec = new AudioDecoder({
      output: ad => this.toca(ad),
      error: e => log('erro no decodificador', String(e)),
    });
    this.dec.configure({ codec: 'opus', sampleRate: this.sr, numberOfChannels: 1 });
  },
  estado() {
    const t = performance.now();
    if (t - this.estT > 60) {
      this.estT = t;
      try { this.est = JSON.parse(NV.vozEstado()); } catch (e) {}
      if (this.est.erro && this.est.erro !== this.erroVisto) {
        this.erroVisto = this.est.erro; log('erro na voz nativa, voltando para a voz pela página:', this.est.erro);
        try { NV.vozConfig(this.sr, false); } catch (e) {}
        this.nativa = false; this.config2(); return { tocando: false, nivel: 0 };
      }
    }
    return this.est;
  },
  quadro(bytes) {
    if (!this.dec || this.dec.state !== 'configured') this.config2();
    this.pendentes++;
    this.dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: this.ts, data: bytes }));
    this.ts += 60000;
  },
  toca(ad) {
    this.pendentes = Math.max(0, this.pendentes - 1);
    const n = ad.numberOfFrames, pcm = new Float32Array(n);
    ad.copyTo(pcm, { planeIndex: 0, format: 'f32-planar' });
    const sr = ad.sampleRate; ad.close();
    const b = this.ctx.createBuffer(1, n, sr); b.copyToChannel(pcm, 0);
    const f = this.ctx.createBufferSource(); f.buffer = b; f.connect(this.ganho);
    const agora = this.ctx.currentTime;
    if (this.prox < agora + 0.03) this.prox = agora + 0.3;    // comeco de frase (ou atraso da rede): junta 0,3 s antes de tocar, para nao engasgar
    f.start(this.prox); this.prox += b.duration;
    this.fontes.add(f); f.onended = () => { this.fontes.delete(f); if (!this.fontes.size) aoTerminarFala(); };
  },
  para() {
    if (this.nativa) { try { NV.vozPara(); } catch (e) {} this.est = { tocando: false, nivel: 0 }; }
    for (const f of this.fontes) try { f.onended = null; f.stop(); } catch (e) {}
    this.fontes.clear(); this.prox = 0;
    if (this.dec) try { this.dec.reset(); this.dec.configure({ codec: 'opus', sampleRate: this.sr, numberOfChannels: 1 }); } catch (e) {}
  },
  tocando() { if (this.nativa) return !!this.estado().tocando; return this.fontes.size > 0 || this.pendentes > 0; },
  nivel() {
    if (this.nativa) return +this.estado().nivel || 0;
    if (!this.an || !this.fontes.size) return 0;
    this.an.getFloatTimeDomainData(this.buf); let m = 0;
    for (let i = 0; i < this.buf.length; i++) m = Math.max(m, Math.abs(this.buf[i]));
    return m;
  },
};

// ---------------------------------------------------------------- microfone -> Opus 16 kHz, quadros de 60 ms
let micNivel = 0;
const mic = {
  ctx: null, enc: null, ts: 0, envia: false,
  async inicia() {
    if (this.ctx) return;
    const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: !!cfg.eco, noiseSuppression: !!cfg.filtroRuido, autoGainControl: true, channelCount: 1 } });
    // sem cancelamento de eco o Android nao entra no 'modo ligacao' (som abafado e cortando)
    if (cfg.eco) try { NV.altoFalante && NV.altoFalante(); } catch (e) {}
    let ctx;
    try { ctx = new AudioContext({ sampleRate: 16000 }); } catch (e) { ctx = new AudioContext(); }
    await ctx.audioWorklet.addModule('mic-worklet.js');
    const src = ctx.createMediaStreamSource(st);
    const no = new AudioWorkletNode(ctx, 'mic16k');
    const mudo = ctx.createGain(); mudo.gain.value = 0;
    src.connect(no); no.connect(mudo); mudo.connect(ctx.destination);
    this.enc = new AudioEncoder({
      output: ch => {
        if (!this.envia || Date.now() < vozLocalAte) return;   // tocando fala guardada: nao manda o proprio som
        const b = new Uint8Array(ch.byteLength); ch.copyTo(b);
        ws.bin(b);
      },
      error: e => log('erro no codificador', String(e)),
    });
    this.enc.configure({ codec: 'opus', sampleRate: 16000, numberOfChannels: 1, bitrate: 32000, opus: { frameDuration: 60000, complexity: 8 } });
    no.port.onmessage = ev => {
      const pcm = ev.data;
      let m = 0; for (let i = 0; i < pcm.length; i += 8) m = Math.max(m, Math.abs(pcm[i]));
      micNivel = micNivel * 0.6 + m * 0.4;
      window.aoQuadroMic && aoQuadroMic(m);
      if (!this.envia) return;
      const ad = new AudioData({ format: 'f32', sampleRate: 16000, numberOfFrames: 960, numberOfChannels: 1, timestamp: this.ts, data: pcm });
      this.ts += 60000;
      this.enc.encode(ad); ad.close();
    };
    this.ctx = ctx; this.st = st;
    log('microfone pronto (' + ctx.sampleRate + ' Hz)');
  },
};

// ---------------------------------------------------------------- conexao com o XiaoZhi
let estado = 'parado';   // parado | conectando | ouvindo | falando
let sessao = '', wsUrl = '', wsToken = '', helloTimer = 0, ativando = false;
// a conexao (endereco + token) fica guardada no celular, presa ao ID do dispositivo: abre direto sem pedir de novo
function guardaConexao() { try { NV.guarda && NV.guarda('conexao', JSON.stringify({ mac: ids.mac, ota: cfg.ota, url: wsUrl, token: wsToken })); } catch (e) {} }
try {
  const c = JSON.parse((NV.guardado && NV.guardado('conexao')) || '{}');
  if (c.mac === ids.mac && c.ota === cfg.ota && c.url) { wsUrl = c.url; wsToken = c.token || ''; }
} catch (e) {}
function msg(o) { if (sessao && o.session_id === undefined) o.session_id = sessao; ws.texto(JSON.stringify(o)); }

const ws = {
  aberto: false,
  abre(url, headers) { NV.wsOpen(url, JSON.stringify(headers)); },
  fecha() { this.aberto = false; NV.wsClose(); },
  texto(s) { if (this.aberto) NV.wsText(s); },
  bin(b) {
    if (!this.aberto) return;
    let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    NV.wsBin(btoa(s));
  },
  evento(tipo, dado) {
    if (tipo === 'open') { this.aberto = true; aoAbrir(); }
    else if (tipo === 'text') aoTexto(dado);
    else if (tipo === 'bin') {
      if (estado === 'ouvindo' && !audioSaida.tocando()) return;   // como no firmware: descarta audio enquanto ouve
      const s = atob(dado), b = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
      audioSaida.quadro(b);
    }
    else if (tipo === 'close' || tipo === 'error') {
      const era = this.aberto; this.aberto = false;
      log('conexao fechada:', tipo, dado || '');
      if (tipo === 'error' && /401|403/.test(dado || '')) { chip('cXz', 'er', 'XiaoZhi: precisa ativar'); }
      else chip('cXz', era ? '' : 'er', era ? 'XiaoZhi' : 'XiaoZhi: erro');
      if (tipo === 'error' && !era) legenda('', 'Não consegui falar com o XiaoZhi. Vou tentar de novo sozinho.');
      if (/401|403/.test(dado || '')) { wsUrl = ''; guardaConexao(); }          // credencial velha: pede de novo no OTA
      vaiPara('parado');
      agendaReconexao();
    }
  },
};

function vaiPara(e) {
  estado = e;
  if (e === 'ouvindo') olhosConversa('ouvindo');
  const mi = $('micInd');   // pequeno microfone azul: aceso ouvindo, apagadinho parado (toque para conversar)
  mi.classList.toggle('on', e === 'ouvindo'); mi.classList.toggle('parado', e === 'parado');
  // espera o bipe acabar para nao mandar o bipe junto com a fala
  clearTimeout(vaiPara.t);
  if (e === 'ouvindo' && cfg.bipe) { mic.envia = false; vaiPara.t = setTimeout(() => { if (estado === 'ouvindo') mic.envia = true; }, 220); }
  else mic.envia = e === 'ouvindo';
  if (e === 'parado') { audioSaida.para(); if (rosto.ate) rosto.ate = 1; }
}

async function configuraServidor(forca) {
  if (!forca && wsUrl) return true;
  chip('cXz', 'wa', 'XiaoZhi…');
  const headers = {
    'Device-Id': ids.mac, 'Client-Id': ids.uuid, 'Activation-Version': '1',
    'User-Agent': 'bread-compact-wifi/' + VERSAO, 'Accept-Language': 'pt-BR', 'Content-Type': 'application/json',
  };
  const corpo = {
    version: 2, language: 'pt-BR', flash_size: 4194304, minimum_free_heap_size: '100000',
    mac_address: ids.mac, uuid: ids.uuid, chip_model_name: 'esp32',
    chip_info: { model: 1, cores: 2, revision: 3, features: 50 },
    application: { name: 'xiaozhi', version: VERSAO, compile_time: 'Dec 06 2026T00:00:00Z', idf_version: 'v5.4', elf_sha256: '0'.repeat(64) },
    partition_table: [], ota: { label: 'ota_0' },
    board: { type: 'bread-compact-wifi', name: 'tanque-amiguinho-celular', mac: ids.mac },
    protocol: { features: { mcp: true } },
  };
  const r = await httpNet('POST', cfg.ota, headers, JSON.stringify(corpo));
  if (r.status !== 200) {
    log('OTA falhou', r.status, r.body.slice(0, 600));
    log('redes:', NV.rede());
    chip('cXz', 'er', r.status ? 'XiaoZhi: erro ' + r.status : 'XiaoZhi: sem internet?');
    legenda('', r.status ? 'O servidor do XiaoZhi recusou (' + r.status + '). Veja o registro na engrenagem ⚙.'
                         : 'Não consegui chegar no servidor do XiaoZhi. Veja o registro na engrenagem ⚙ (redes e erro).');
    return false;
  }
  let j; try { j = JSON.parse(r.body); } catch (e) { log('OTA resposta estranha', r.body.slice(0, 300)); return false; }
  log('OTA ok', Object.keys(j));
  if (j.activation && j.activation.code) {
    const ok = await ativa(j.activation, headers);
    if (!ok) return false;
    return configuraServidor(true);
  }
  if (!j.websocket || !j.websocket.url) {
    log('servidor sem websocket', JSON.stringify(j).slice(0, 300));
    legenda('', 'Esse servidor não ofereceu conexão WebSocket. Veja os Ajustes.');
    chip('cXz', 'er', 'XiaoZhi: sem WebSocket'); return false;
  }
  wsUrl = j.websocket.url; wsToken = j.websocket.token || '';
  guardaConexao();
  chip('cXz', '', 'XiaoZhi');
  return true;
}

async function ativa(at, headers) {
  ativando = true;
  $('codigo').textContent = at.code; $('atMsg').textContent = 'Esperando você digitar o código…';
  $('sAt').classList.add('vis');
  chip('cXz', 'wa', 'XiaoZhi: ativar');
  const url = cfg.ota + (cfg.ota.endsWith('/') ? '' : '/') + 'activate';
  for (let i = 0; i < 120 && ativando; i++) {
    const r = await httpNet('POST', url, headers, at.challenge ? JSON.stringify({}) : '{}');
    if (r.status === 200) { $('atMsg').textContent = 'Ativado!'; setTimeout(() => $('sAt').classList.remove('vis'), 800); ativando = false; return true; }
    if (r.status !== 202) {
      // servidor sem /activate: pergunta de novo no OTA se ainda pede codigo
      log('activate', r.status, r.body.slice(0, 200));
      await espera(5000);
      const o = await httpNet('POST', cfg.ota, headers, '{}');
      try { const j = JSON.parse(o.body); if (o.status === 200 && !j.activation) { $('sAt').classList.remove('vis'); ativando = false; return true; } } catch (e) {}
    } else await espera(3000);
  }
  $('sAt').classList.remove('vis'); ativando = false;
  return false;
}
function cancelaAtivacao() { ativando = false; $('sAt').classList.remove('vis'); vaiPara('parado'); }
const espera = ms => new Promise(r => setTimeout(r, ms));

// conexao automatica: o app liga no XiaoZhi sozinho (com ou sem o tanque) e reconecta quando cai
let usuarioParou = false, tentativas = 0, reconT = 0;
function agendaReconexao() {
  clearTimeout(reconT);
  if (!cfg.sempreOuve || usuarioParou || ativando || pet.dormindo) return;
  const ms = Math.min(60000, 2000 * Math.pow(2, tentativas)); tentativas++;
  log('reconectando em ' + Math.round(ms / 1000) + ' s');
  reconT = setTimeout(() => { if (estado === 'parado' && !usuarioParou && !pet.dormindo) comeca(); }, ms);
}
// bipe curtinho: "pode falar"
function bipeOuvir() {
  try {
    audioSaida.inicia(); const c = audioSaida.ctx, t0 = c.currentTime, o = c.createOscillator(), v = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(880, t0); o.frequency.setValueAtTime(1320, t0 + 0.07);
    v.gain.setValueAtTime(0.0001, t0); v.gain.exponentialRampToValueAtTime(0.08, t0 + 0.02); v.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
    o.connect(v); v.connect(c.destination); o.start(t0); o.stop(t0 + 0.2);
  } catch (e) {}
}
async function comeca() {
  clearTimeout(reconT);
  vaiPara('conectando');
  try {
    if (!window.AudioEncoder || !window.AudioDecoder) throw new Error('Este celular não tem o codificador de áudio. Atualize o "Android System WebView" e o Chrome na Play Store.');
    audioSaida.inicia();
    await mic.inicia();
    if (!await configuraServidor(false)) { vaiPara('parado'); agendaReconexao(); return; }
    const h = { 'Protocol-Version': '1', 'Device-Id': ids.mac, 'Client-Id': ids.uuid };
    if (wsToken) h.Authorization = wsToken.includes(' ') ? wsToken : 'Bearer ' + wsToken;
    log('conectando', wsUrl);
    ws.abre(wsUrl, h);
    clearTimeout(helloTimer);
    helloTimer = setTimeout(() => { if (estado === 'conectando') { log('sem resposta do servidor'); legenda('', 'O XiaoZhi não respondeu. Tentando de novo…'); ws.fecha(); vaiPara('parado'); agendaReconexao(); } }, 12000);
  } catch (e) {
    log('erro', String(e)); legenda('', String(e.message || e)); vaiPara('parado'); agendaReconexao();
  }
}
function aoAbrir() {
  ws.texto(JSON.stringify({ type: 'hello', version: 1, features: { mcp: true }, transport: 'websocket',
    audio_params: { format: 'opus', sample_rate: 16000, channels: 1, frame_duration: 60 } }));
}
function comecaOuvir() {
  msg({ type: 'listen', state: 'start', mode: cfg.cont ? 'auto' : 'manual' });
  if (cfg.bipe) bipeOuvir();
  vaiPara('ouvindo');
}
function aoTerminarFala() {
  if (estado !== 'falando' || !falaAcabou) return;
  if (cfg.cont) comecaOuvir(); else { vaiPara('parado'); ws.fecha(); }
}
let falaAcabou = false;
// com a voz nativa nao ha 'onended': confere de tempos em tempos se a fala acabou
setInterval(() => { if (audioSaida.nativa && estado === 'falando' && falaAcabou && !audioSaida.tocando()) aoTerminarFala(); }, 120);

function aoTexto(s) {
  let m; try { m = JSON.parse(s); } catch (e) { return; }
  switch (m.type) {
    case 'hello':
      clearTimeout(helloTimer);
      sessao = m.session_id || '';
      audioSaida.config((m.audio_params && m.audio_params.sample_rate) || 24000);
      log('conectado, sessão', sessao); tentativas = 0;
      chip('cXz', 'ok', 'XiaoZhi');
      if (cfg.wake) msg({ type: 'listen', state: 'detect', text: cfg.wake });
      comecaOuvir();
      break;
    case 'stt': if (String(m.text || '').startsWith('(')) break;   // pedido do proprio app, nao e fala de ninguem
      { const qm = quemEstaAqui(); if (qm && window.visao) visao.anotaFala(qm, m.text); if (window.memoria) memoria.ouviu(m.text, qm || ''); }
      comandoVoz(m.text);
      window.aoOuvirFala && aoOuvirFala(m.text); legenda(m.text, ''); pet.ganha('alegria', 2); olhosConversa('pensando', m.text); break;
    case 'llm': olhosConversa('emocao', m.emotion, m.text); break;
    case 'tts':
      if (m.state === 'start') { falaAcabou = false; vaiPara('falando'); olhosConversa('falando'); }
      else if (m.state === 'sentence_start' && m.text && (anotaFalada(m.text), olhosConversa('frase', m.text) !== 0)) legenda($('sub').querySelector('.eu') ? $('sub').querySelector('.eu').textContent : '', m.text);
      else if (m.state === 'stop') { falaAcabou = true; if (!audioSaida.tocando()) aoTerminarFala(); vozTerminou(); }
      break;
    case 'mcp': mcp(m.payload); break;
    case 'alert': legenda('', (m.status || '') + ' ' + (m.message || '')); if (m.emotion) mudaEmocao(DE_XIAOZHI[m.emotion] || 'normal'); break;
    case 'system': log('sistema', m.command); break;
    default: log('mensagem', s.slice(0, 200));
  }
}

// ---------------------------------------------------------------- ferramentas MCP (o que a IA pode fazer com o tanque)
const MODOS = { manual: 0, explorar: 1, siga: 2, vai_volta: 3, radar: 4, fuja: 5, brincar: 6 };
const MANOBRAS = { meia_volta_esquerda: 0, meia_volta_direita: 1, volta_360: 2, zigue_zague: 3, dancinha: 4 };
const objeto = (props, req) => ({ type: 'object', properties: props, required: req || [] });
const FERRAMENTAS = [
  { name: 'self.tanque.andar',
    description: 'Anda com seu corpo por uns segundos. esquerda/direita giram (graus = giro exato). velocidade %.',
    inputSchema: objeto({ direcao: { type: 'string', enum: ['frente', 'tras', 'esquerda', 'direita'] }, segundos: { type: 'number', minimum: 0.3, maximum: 5 }, velocidade: { type: 'integer', minimum: 20, maximum: 100 }, graus: { type: 'integer' } }, ['direcao']),
    run: a => andar(a) },
  { name: 'self.tanque.parar',
    description: 'Para o tanque na hora: para de andar e sai de qualquer modo automático.',
    inputSchema: objeto({}), run: () => parar() },
  { name: 'self.tanque.modo',
    description: 'Modo automático: brincar, siga (a mão pelo sensor), fuja, explorar, radar, vai_volta; manual desliga.',
    inputSchema: objeto({ modo: { type: 'string', enum: Object.keys(MODOS) } }, ['modo']),
    run: a => modo(a.modo) },
  { name: 'self.tanque.manobra',
    description: 'Faz uma manobra pronta: meia_volta_esquerda, meia_volta_direita, volta_360, zigue_zague ou dancinha (para dançar).',
    inputSchema: objeto({ manobra: { type: 'string', enum: Object.keys(MANOBRAS) } }, ['manobra']),
    run: a => manobra(a.manobra) },
  { name: 'self.tanque.expressao',
    description: 'Muda a expressão do rosto por uns segundos.',
    inputSchema: objeto({ expressao: { type: 'string', enum: Object.keys(EMOCOES) } }, ['expressao']),
    run: a => { mudaEmocao(a.expressao); emoTanqueT = 0; return 'ok'; } },
  { name: 'self.tanque.olhar',
    description: 'Cabeça: vertical 0-100 (0 baixo); horizontal 0-100 (0 esquerda; nos extremos o corpo vira); centralizar.',
    inputSchema: objeto({ horizontal: { type: 'integer', minimum: 0, maximum: 100 }, vertical: { type: 'integer', minimum: 0, maximum: 100 }, centralizar: { type: 'boolean' } }),
    run: a => olhar(a) },
  { name: 'self.tanque.lanterna',
    description: 'Liga ou desliga a lanterna (luz branca na matriz de LEDs).',
    inputSchema: objeto({ ligar: { type: 'boolean' } }, ['ligar']),
    run: a => lanterna(a.ligar) },
  { name: 'self.tanque.jokenpo',
    description: 'Jokenpô com a mão na frente do sensor do tanque (conta 3, 2, 1).',
    inputSchema: objeto({}), run: () => jokenpo() },
  { name: 'self.tanque.estado',
    description: 'Distância, bateria, modo, PARAR e sua calibração (velocidades, giro, limites).',
    inputSchema: objeto({}), run: () => estadoTanque() },
  { name: 'self.olhos.controlar',
    description: 'Seus olhos na tela, combinando com o que fala. Campos opcionais.',
    inputSchema: objeto({
      olhar: { type: 'string', enum: ['frente', 'esquerda', 'direita', 'cima', 'baixo', 'revirar', 'pessoa'] },
      expressao: { type: 'string', enum: Object.keys(EMOCOES) },
      piscar: { type: 'integer', minimum: 0, maximum: 3 },
      piscadinha: { type: 'boolean' },
      inclinar: { type: 'string', enum: ['nao', 'esquerda', 'direita'] },
      cor: { type: 'string', enum: ['azul', 'azul_escuro', 'ciano', 'verde', 'roxo', 'rosa', 'branco', 'vermelho', 'amarelo', 'padrao'] },
      segundos: { type: 'number', minimum: 0.5, maximum: 20 },
    }),
    run: a => { if (!cfg.iaOlhos) throw new Error('O controle dos olhos pelo XiaoZhi está desligado nos Ajustes do app.'); return olhosIA(a); } },
  { name: 'self.bichinho.como_estou',
    description: 'Seu estado de bichinho (fome, sono, alegria) e o diário de hoje. Use para dizer como se sente ou contar o dia.',
    inputSchema: objeto({}), run: () => { const d = window.autonomia ? autonomia.leDiario() : []; return pet.estado() + (d.length ? ' Diário de hoje: ' + d.slice(-25).join('; ') : ' Hoje ainda não aconteceu nada de especial.') + ' Agora são ' + new Date().toTimeString().slice(0, 5) + '.'; } },
  { name: 'self.bichinho.cuidar',
    description: 'Bichinho (você): comer, dormir, acordar, brincar ou ir_pra_caminha (vai até a caminha e dorme).',
    inputSchema: objeto({ acao: { type: 'string', enum: ['comer', 'dormir', 'acordar', 'brincar', 'ir_pra_caminha'] } }, ['acao']),
    run: a => ({ comer: pet.come, dormir: pet.dorme, acordar: () => pet.acorda(false), brincar: pet.brinca, ir_pra_caminha: () => autonomia.vaiPraCaminha(true) }[a.acao] || (() => { throw new Error('ação inválida'); }))() },
  { name: 'self.camera.o_que_vejo',
    description: 'Resumo da câmera sem foto: rostos, nomes, coisas, cor do meio. Para detalhes (o que está escrito) use self.camera.take_photo.',
    inputSchema: objeto({}),
    run: async () => { if (!window.visao) return 'câmera indisponível'; if (!visao.ligada) { await visao.liga(); atualizaBotoesCam(); await espera(1500); } return visao.descreve(); } },
  { name: 'self.camera.take_photo',
    description: 'Sua câmera: quando pedirem para ver algo ("o que é isso?", "de que cor é?"), tira uma foto e explica. question: a pergunta.',
    inputSchema: objeto({ question: { type: 'string' } }, ['question']),
    run: (a, ctx) => tiraFoto(a.question, ctx) },
  { name: 'self.pessoas.memoria',
    description: 'Pessoas: aprender+nome grava o rosto ("eu sou a Ana"); lembrar+nome+fato; saber+nome; esquecer; listar.',
    inputSchema: objeto({ acao: { type: 'string', enum: ['aprender', 'lembrar', 'saber', 'esquecer', 'listar'] }, nome: { type: 'string' }, fato: { type: 'string' } }, ['acao']),
    run: a => memoriaPessoas(a) },
  { name: 'self.recados',
    description: 'Recados/lembretes. gravar: texto, para (entrega ao ver o rosto), hora (HH:MM), de. listar. apagar.',
    inputSchema: objeto({ acao: { type: 'string', enum: ['gravar', 'listar', 'apagar'] }, texto: { type: 'string' }, para: { type: 'string' }, hora: { type: 'string' }, de: { type: 'string' } }, ['acao']),
    run: a => ferramentaRecado(a) },
  { name: 'self.tanque.seguir_pessoa',
    description: 'Seguir. Sem objeto: a pessoa. objeto="este": o que mostram na câmera. Ou o nome (bola, gato...).',
    inputSchema: objeto({ ligar: { type: 'boolean' }, objeto: { type: 'string' } }, ['ligar']),
    run: async a => {
      if (!window.visao) throw new Error('câmera indisponível');
      if (a.ligar && a.objeto && /^(este|esse|essa|esta|isso|isto|objeto|esse objeto|este objeto|o que .*mostr.*)$/i.test(String(a.objeto).trim())) { const r = await visao.segueEste(); atualizaBotoesCam(); return r; }
      if (a.ligar && a.objeto && !/pessoa|rosto|mim|eu/i.test(a.objeto)) {
        const en = visao.nomeEn(a.objeto);
        if (!en) return 'não sei reconhecer "' + a.objeto + '". Coisas que eu sei: ' + Object.values(visao.PT).slice(0, 40).join(', ');
        await visao.segue(en); atualizaBotoesCam(); return 'seguindo: ' + visao.PT[en] + '; ' + visao.descreve();
      }
      if (a.ligar) { await visao.segue(); atualizaBotoesCam(); return 'seguindo a pessoa; ' + visao.descreve(); }
      visao.para(); atualizaBotoesCam(); return 'parei de seguir';
    } },
  { name: 'self.audio_speaker.set_volume',
    description: 'Volume da voz e da música (0 a 100).',
    inputSchema: objeto({ volume: { type: 'integer', minimum: 0, maximum: 100 } }, ['volume']),
    run: a => { NV.volume(Math.max(0, Math.min(100, a.volume | 0))); return 'ok'; } },
];

const MCP_NOVO = '2026-07-28', MCP_ANTIGO = '2024-11-05';
let visaoIA = null;   // {url, token} do servidor de visao do XiaoZhi (vem no initialize ou em cada chamada)

// foto para a IA: manda a imagem da camera e a pergunta para o servidor de visao do XiaoZhi
async function tiraFoto(pergunta, ctx) {
  if (!window.visao) throw new Error('câmera indisponível');
  if (!visao.ligada) { await visao.liga(); atualizaBotoesCam(); await espera(1200); }
  const v = (ctx && ctx.vision && ctx.vision.url) ? ctx.vision : visaoIA;
  reage('curioso', 2500); olhaPara(0, 0, 2000); som('oi');
  const jpg = await visao.fotoNova(640, 0.8);   // sempre um quadro novo (nunca uma foto velha)
  if (!jpg) throw new Error('a câmera não está mandando imagem agora');
  if (!v || !v.url || !NV.httpFoto) {
    log('sem servidor de visão: respondendo com o que reconheço no celular');
    return visao.descreve() + ' (descrição feita pelo celular, sem foto)';
  }
  const h = { 'Device-Id': ids.mac, 'Client-Id': ids.uuid };
  if (v.token) h.Authorization = 'Bearer ' + v.token;
  const r = await new Promise(res => { const id = N.seq++; N.http[id] = res; NV.httpFoto(id, v.url, JSON.stringify(h), String(pergunta || 'O que é isso?'), jpg); });
  log('foto para a IA:', r.status, String(r.body).slice(0, 160));
  if (r.status !== 200) { const loc = visao.descreve(); return 'não consegui mandar a foto (' + r.status + '). Pelo celular: ' + loc; }
  return r.body;
}

function memoriaPessoas(a) {
  if (!window.visao) throw new Error('câmera indisponível');
  const nome = String(a.nome || '').trim();
  if (a.acao === 'listar') { const l = visao.conhecidos(); return l.length ? 'conheço: ' + l.join(', ') : 'ainda não conheço ninguém pelo rosto'; }
  if (a.acao === 'esquecer') return visao.esquece(nome) ? 'esqueci o rosto de ' + nome : 'eu não conhecia ' + nome;
  if (!nome) throw new Error('falta o nome');
  if (a.acao === 'lembrar') return visao.lembra(nome, a.fato) ? 'guardei: ' + nome + ' — ' + a.fato : 'não conheço ' + nome + ' pelo rosto ainda (use aprender primeiro)';
  if (a.acao === 'saber') return sabeDe(nome) || 'não sei nada de ' + nome + ' ainda';
  reage('curioso', 3500); balao('Deixa eu gravar seu rosto, ' + nome + '! 📸');
  return visao.aprende(nome).then(n => { window.diario && diario('conheceu ' + nome); reage('feliz', 2500); balao('Prazer, ' + nome + '! 😄'); ultPessoa[nome.toLowerCase()] = Date.now(); return 'aprendi o rosto de ' + nome + ' (' + n + ' fotos). Agora eu reconheço ' + nome + '.'; });
}
const INFO = { name: 'tanque-amiguinho', version: VERSAO };
function responde(id, result, error) {
  const p = { jsonrpc: '2.0', id };
  if (error) p.error = error; else p.result = result;
  msg({ type: 'mcp', payload: p });
}
async function mcp(p) {
  if (!p || p.jsonrpc !== '2.0') return;
  const id = p.id, metodo = p.method, prm = p.params || {};
  if (id === undefined || id === null) return;               // notificacoes nao tem resposta
  const meta = prm._meta && prm._meta['io.modelcontextprotocol/protocolVersion'];
  const novo = !!meta;
  if (novo && meta !== MCP_NOVO) return responde(id, null, { code: -32022, message: 'Unsupported protocol version', data: { supported: [MCP_NOVO, MCP_ANTIGO], requested: meta } });
  const extra = r => novo ? Object.assign({ resultType: 'complete' }, r, { _meta: { 'io.modelcontextprotocol/serverInfo': INFO } }) : r;
  if (metodo === 'initialize') {
    const v = prm.capabilities && prm.capabilities.vision;
    if (v && v.url) { visaoIA = { url: v.url, token: v.token || '' }; log('servidor de visão do XiaoZhi disponível'); }
  }
  if (metodo === 'initialize') return responde(id, { protocolVersion: MCP_ANTIGO, capabilities: { tools: {} }, serverInfo: INFO });
  if (metodo === 'server/discover') {
    if (!novo) return responde(id, null, { code: -32602, message: 'Missing protocol metadata' });
    return responde(id, extra({ supportedVersions: [MCP_NOVO, MCP_ANTIGO], capabilities: { tools: {}, extensions: { 'me.xiaozhi/vision': {} } }, ttlMs: 60000, cacheScope: 'private' }));
  }
  if (metodo === 'tools/list') {
    const tools = FERRAMENTAS.filter(f => cfg.iaOlhos || f.name !== 'self.olhos.controlar').map(f => ({ name: f.name, description: f.description, inputSchema: f.inputSchema }));
    log('lista de ferramentas: ' + JSON.stringify(tools).length + ' bytes (limite ~8000)');
    return responde(id, extra(novo ? { tools, ttlMs: 60000, cacheScope: 'private' } : { tools }));
  }
  if (metodo === 'tools/call') {
    const f = FERRAMENTAS.find(x => x.name === prm.name);
    if (!f) return responde(id, null, { code: -32602, message: 'Unknown tool: ' + prm.name });
    log('ferramenta', prm.name, prm.arguments || {});
    const nm = prm.name, ar = prm.arguments || {};
    const kv = nm === 'self.casa.aparelho' && ar.acao !== 'listar' && ar.acao !== 'estado' ? 'casa' : nm === 'self.app' ? 'app:' + ar.acao : nm === 'self.tanque.parar' ? 'parar' : nm === 'self.musica' ? 'musica:' + ar.acao : /^self\.tanque\.(andar|modo|manobra|seguir_pessoa)$/.test(nm) ? 'tanque' : '';
    if (kv && ultCmdVoz.k === kv && Date.now() - ultCmdVoz.t < 8000 && ar.ligar !== false) return responde(id, extra({ content: [{ type: 'text', text: 'já estou fazendo isso (entendi pelo comando de voz)' }], isError: false }));
    // seguindo, quem manda nas esteiras e no pescoco e a camera (local); a IA so conversa
    if (window.visao && visao.seguindo && /^self\.tanque\.(andar|modo|manobra|olhar|mapa)$/.test(nm))
      return responde(id, extra({ content: [{ type: 'text', text: 'estou seguindo sozinho pela câmera; não mexa no tanque agora (se pedirem para parar, use self.tanque.parar)' }], isError: false }));
    // anti-repeticao: a IA as vezes chama a mesma funcao varias vezes seguidas (ficava "preso" na camera ou na brincadeira)
    const agF = Date.now(), chF = nm + JSON.stringify(ar);
    chamadasF = chamadasF.filter(c => agF - c.t < 30000);
    if (!/^self\.(tanque\.(parar|estado)|audio_speaker)/.test(nm) && !(nm === 'self.app' && /parar/.test(ar.acao || ''))) {
      const igual = chamadasF.filter(c => c.k === chF).pop(), mesmas = chamadasF.filter(c => c.n === nm).length;
      const nao = t => { log('ferramenta repetida (ignorada):', nm); return responde(id, extra({ content: [{ type: 'text', text: t }], isError: false })); };
      if (igual && agF - igual.t < 20000) return nao('Você acabou de fazer isso' + (igual.r ? ' (resultado: ' + String(igual.r).slice(0, 300) + ')' : '') + '. Não repita; continue a conversa.');
      if (mesmas >= 2) return nao('Essa função já foi usada ' + mesmas + ' vezes agora. Não chame de novo; responda com o que já sabe.');
    }
    const regF = { k: chF, n: nm, t: agF, r: '' }; chamadasF.push(regF);
    const MEXE = { 'self.tanque.andar': 'ia', 'self.tanque.modo': 'ia', 'self.tanque.manobra': 'ia', 'self.tanque.seguir_pessoa': 'seguir', 'self.tanque.mapa': 'ia', 'self.tanque.parar': 'parar' };
    if (MEXE[nm] === 'parar') pararTudo('XiaoZhi', true, { semFala: true });
    else if (MEXE[nm] && !(nm === 'self.tanque.mapa' && ar.acao !== 'ir_livre')) { comecaAtividade('ia:' + nm.slice(5)); assumeMovimento(MEXE[nm]); }
    // acoes que mexem o corpo ou comecam uma brincadeira: a IA fala primeiro o que vai fazer e a acao so comeca quando a fala termina
    const DEPOIS = /^self\.tanque\.(andar|manobra|modo)$/.test(nm) || (nm === 'self.tanque.seguir_pessoa' && ar.ligar) || (nm === 'self.tanque.mapa' && /^(ir|passear|mapear|ir_livre)$/.test(ar.acao || ''))
      || (nm === 'self.app' && ar.ligar !== false && /^(ppt|estatua|esconde|pega|musica|danca|palmas|vigia|explorar|tabuada|perguntas)$/.test(ar.acao || '')) || (nm === 'self.musica' && ar.acao === 'dancar');
    if (DEPOIS && cfg.falaAntes !== false) {
      const meu = ++gerFala, caps0 = prm._meta && prm._meta['io.modelcontextprotocol/clientCapabilities'];
      regF.r = 'combinado';
      responde(id, extra({ content: [{ type: 'text', text: 'Combinado. Diga agora, numa frase curta, o que você vai fazer; eu começo assim que você terminar de falar.' }], isError: false }));
      esperandoAcao++; await quandoCalar(10000, 4000); esperandoAcao--;
      if (meu !== gerFala) { log('ferramenta cancelada antes de começar:', nm); return; }
      try { const r = await f.run(ar, { vision: caps0 && caps0.extensions && caps0.extensions['me.xiaozhi/vision'] }); log('ferramenta depois da fala:', nm, String(r).slice(0, 120)); } catch (e) { log('ferramenta falhou', String(e.message || e)); }
      return;
    }
    try {
      const caps = prm._meta && prm._meta['io.modelcontextprotocol/clientCapabilities'];
      const r = await f.run(prm.arguments || {}, { vision: caps && caps.extensions && caps.extensions['me.xiaozhi/vision'] });
      regF.r = typeof r === 'string' ? r : JSON.stringify(r);
      return responde(id, extra({ content: [{ type: 'text', text: typeof r === 'string' ? r : JSON.stringify(r) }], isError: false }));
    } catch (e) {
      log('ferramenta falhou', String(e.message || e));
      if (novo) return responde(id, extra({ content: [{ type: 'text', text: String(e.message || e) }], isError: true }));
      return responde(id, null, { code: -32603, message: String(e.message || e) });
    }
  }
  if (metodo === 'ping') return responde(id, {});
  responde(id, null, { code: -32601, message: 'Method not found: ' + metodo });
}

// a IA mexendo nos olhos
const COR_IA = { azul: '#38BDF8', azul_escuro: '#2563EB', ciano: '#22D3EE', verde: '#34D399', roxo: '#A78BFA', rosa: '#F472B6', branco: '#F8FAFC', vermelho: '#F87171', amarelo: '#FBBF24' };
let corIaAte = 0, corIa = '';
function olhosIA(a) {
  const ms = Math.round((+a.segundos || 3) * 1000), feito = [];
  ultConversa = Date.now();
  if (a.expressao && EMOCOES[a.expressao]) { reage(a.expressao, ms); feito.push('expressão ' + a.expressao); }
  if (a.piscadinha) { reage('piscadinha', 900); feito.push('piscadinha'); }
  for (let i = 0; i < (a.piscar | 0); i++) setTimeout(() => { rosto.pisca = 1; }, i * 280);
  if (a.piscar) feito.push('piscou ' + a.piscar + 'x');
  if (a.inclinar && a.inclinar !== 'nao') { rosto.inclinaAlvo = a.inclinar === 'esquerda' ? -0.15 : 0.15; setTimeout(() => { rosto.inclinaAlvo = 0; }, ms); feito.push('inclinou'); }
  if (a.olhar) {
    const D = { frente: [0, 0], esquerda: [0.9, 0], direita: [-0.9, 0], cima: [0, -0.9], baixo: [0, 0.9],
      cima_esquerda: [0.8, -0.8], cima_direita: [-0.8, -0.8], baixo_esquerda: [0.8, 0.8], baixo_direita: [-0.8, 0.8] };
    if (a.olhar === 'revirar') {
      [[0.8, 0], [0.6, -0.8], [0, -0.95], [-0.6, -0.8], [-0.8, 0], [0, 0]].forEach((p, i) => setTimeout(() => { rosto.alvoOlhar = p[0]; rosto.alvoOlharY = p[1]; }, i * 170));
    } else if (a.olhar === 'pessoa') {
      if (window.visao && visao.alvo) aoVerRostos(visao); else olhaPara(0, -0.1);
    } else if (D[a.olhar]) olhaPara(D[a.olhar][0], D[a.olhar][1], ms);
    rosto.proxCuriosa = performance.now() + ms;
    feito.push('olhou ' + a.olhar);
  }
  if (a.cor) {
    if (a.cor === 'padrao') { corIaAte = 0; } else if (COR_IA[a.cor]) { corIa = COR_IA[a.cor]; corIaAte = Date.now() + ms; }
    feito.push('cor ' + a.cor);
  }
  return feito.length ? 'olhos: ' + feito.join(', ') : 'nada mudou';
}

// ---------------------------------------------------------------- comandos do tanque (rotas HTTP do firmware v4)
let movendo = 0, gerMov = 0, vivoTimer = 0;   // movendo = quantos estao usando o tanque agora; gerMov = geracao (comando novo cancela o anterior)
function confere(j) {
  if (j && j.p === 1) throw new Error('O botão PARAR do app de controle está ligado. Peça para soltar o PARAR primeiro.');
  return j;
}
async function andar(a) {
  if (a.graus && (a.direcao === 'esquerda' || a.direcao === 'direita')) return giraGraus((a.direcao === 'esquerda' ? -1 : 1) * Math.abs(+a.graus));
  const seg = Math.max(0.3, Math.min(5, +a.segundos || 1));
  const v = Math.max(20, Math.min(100, a.velocidade | 0 || 60));
  const xy = { frente: [0, v], tras: [0, -v], esquerda: [-v, 0], direita: [v, 0] }[a.direcao];
  if (!xy) throw new Error('direção inválida');
  const meu = ++gerMov; paraVivo(); if (window.visao) visao.para();
  confere(await tankGet('/j?x=' + xy[0] + '&y=' + xy[1]));
  const fim = Date.now() + seg * 1000;
  while (Date.now() < fim && gerMov === meu) {   // o firmware para sozinho se ficar 0,6 s sem comando
    await espera(150);
    if (gerMov !== meu) break;
    await tankGet('/j?x=' + xy[0] + '&y=' + xy[1]).catch(() => {});
  }
  await tankGet('/j?x=0&y=0').catch(() => {});
  const j = await tankGet('/st').catch(() => null);
  return 'andei ' + a.direcao + ' por ' + seg + ' s' + (j && j.s && j.d > 0 ? '; obstáculo a ' + Math.round(j.d) + ' cm' : '');
}
async function parar() {
  gerMov++; paraVivo(); if (window.visao) visao.para();
  await tankGet('/voz?c=para');
  await tankGet('/j?x=0&y=0');
  return 'parei';
}
// Nos modos automaticos o firmware exige sinal do celular a cada 1,5 s (homem-morto).
function mantemVivo() {
  paraVivo();
  vivoTimer = setInterval(async () => {
    try { const j = await tankGet('/st'); if (!j || j.m === 0) paraVivo(); } catch (e) {}
  }, 600);
}
function paraVivo() { clearInterval(vivoTimer); vivoTimer = 0; }
async function modo(nome) {
  const v = MODOS[nome]; if (v === undefined) throw new Error('modo inválido');
  gerMov++; if (window.visao) visao.para();
  const j = confere(await tankGet('/m?v=' + v));
  if (v) mantemVivo(); else paraVivo();
  if (j.a) return 'o tanque avisou: ' + j.a;
  return v ? 'modo ' + nome + ' ligado' : 'modo automático desligado';
}
async function manobra(nome) {
  const v = MANOBRAS[nome]; if (v === undefined) throw new Error('manobra inválida');
  gerMov++; if (window.visao) visao.para();
  const graus = { volta_360: 360, meia_volta_direita: 180, meia_volta_esquerda: -180 }[nome];
  if (graus && window.mapa && mapa.imuOk && mapa.imuOk()) return giraGraus(graus);   // com o giroscopio: giro medido e conferido
  confere(await tankGet('/man?v=' + v));
  mantemVivo();
  return 'fazendo ' + nome.replace(/_/g, ' ');
}
async function olhar(a) {
  if (a.centralizar) { await tankGet('/cen'); return 'cabeça no meio'; }
  if (a.horizontal !== undefined) {               // o tanque nao tem servo de lado: os olhos olham e o corpo vira um pouco
    const h = (Math.max(0, Math.min(100, a.horizontal | 0)) - 50) / 50;   // -1 esquerda .. +1 direita (do robo)
    olhaPara(-h * (cfg.curvaInv ? -1 : 1), 0, 2500);
    if (Math.abs(h) > 0.5 && !movendo) {
      for (let i = 0; i < Math.round(Math.abs(h) * 3); i++) { await tankGet('/j?x=' + Math.sign(h) * 45 + '&y=0'); await espera(120); }
      await tankGet('/j?x=0&y=0');
    }
  }
  if (a.vertical !== undefined) await tankGet('/cab?v=' + Math.max(0, Math.min(100, a.vertical | 0)));
  return 'ok';
}
async function lanterna(ligar) {
  const j = await tankGet('/st');
  const acesa = j.lm === 2;
  if (!!ligar !== acesa) await tankGet('/voz?c=lanterna');
  return ligar ? 'lanterna ligada' : 'lanterna desligada';
}
async function jokenpo() {
  const j = confere(await tankGet('/st'));
  if (j.jk) return 'já tem um jokenpô acontecendo';
  await tankGet('/jk?v=0');
  return 'jokenpô começou: o tanque conta 3, 2, 1 e mostra a jogada dele na matriz. Diga "pedra, papel, tesoura!" junto.';
}
async function estadoTanque() {
  const j = await tankGet('/st');
  const nomeModo = Object.keys(MODOS).find(k => MODOS[k] === j.m) || (j.m === 7 ? 'manobra' : String(j.m));
  return [
    j.s ? 'obstáculo à frente a ' + Math.round(j.d) + ' cm' : 'sensor de distância sem leitura',
    j.bp >= 0 ? 'bateria ' + j.bp + '%' + (j.bb2 === 2 ? ' (muito fraca!)' : j.bb2 === 1 ? ' (fraca)' : '') : '',
    'modo ' + nomeModo,
    j.p ? 'botão PARAR ligado' : '',
    window.calibra ? calibra.resumo() : '',
  ].filter(Boolean).join('; ');
}

// ---------------------------------------------------------------- botoes
function micToca() {   // o unico botao de conversa: o microfone pequeno (ou o X do controle de PS3)
  audioSaida.inicia();
  if (estado === 'parado') { usuarioParou = false; tentativas = 0; if (pet.dormindo) pet.acorda(false); comeca(); }
  else if (estado === 'falando') { msg({ type: 'abort', reason: 'wake_word_detected' }); audioSaida.para(); comecaOuvir(); }
  else if (estado === 'ouvindo') {
    if (!cfg.cont) { msg({ type: 'listen', state: 'stop' }); mic.envia = false; }
    else { usuarioParou = true; clearTimeout(reconT); msg({ type: 'abort' }); ws.fecha(); vaiPara('parado'); balao('Parei de ouvir. Toque no microfone para voltar.'); }
  }
}
$('micInd').onclick = micToca;
// acoes usadas pelo menu da engrenagem, pela voz e pelo controle de PS3 (uma funcao para cada coisa)
function paraTanque() { if (window.visao) visao.para(); atualizaBotoesCam(); return parar().catch(e => String(e.message || e)); }
async function cameraLiga(on) {
  if (!window.visao) { balao('Câmera carregando…'); return 'câmera carregando'; }
  if (on === undefined) on = !visao.ligada;
  if (!on) { visao.desliga(); cfg.camLiga = false; balao('Câmera desligada'); }
  else { balao('Ligando os olhos… 👀'); if (await visao.liga()) cfg.camLiga = true; else balao('Não consegui ligar a câmera'); }
  salvaCfg(); atualizaBotoesCam(); return on ? 'câmera ligada' : 'câmera desligada';
}
async function segueLiga(on) {
  if (!window.visao) return 'câmera indisponível';
  if (on === undefined) on = !visao.seguindo;
  if (!on) { visao.para(); balao('Parei de seguir'); }
  else { try { await visao.segue(); balao('Vou te seguir! 🎯'); reage('feliz', 1500); som('feliz'); } catch (e) { balao(String(e.message || e)); } }
  atualizaBotoesCam(); return on ? 'seguindo' : 'parei de seguir';
}
function atualizaBotoesCam() { window.menuAtualiza && menuAtualiza(); }
window.atualizaBotoesCam = atualizaBotoesCam;
// o que fazer quando a camera ve (ou deixa de ver) rostos
let ultOi = 0, ultPerto = 0;
function aoVerRostos(v) {
  const a = v.alvo, agora = Date.now();
  if (a && !rosto.toque && cfg.seguirRosto) {
    // olhos olham para a pessoa (a tela esta virada para ela: direita do robo = esquerda da tela)
    rosto.alvoOlhar = Math.max(-1, Math.min(1, -(a.x - 0.5) * 2.2));
    rosto.alvoOlharY = Math.max(-1, Math.min(1, (a.y - 0.45) * 1.8));
    if (!pet.dormindo && agora - ultOi > 20000 && v.chegou) { ultOi = agora; reage('feliz', 2000); som('oi'); balao(sorteia(['Oi! 👋', 'Te achei! 😄', 'Olá, amigo!'])); }
    if (!pet.dormindo && a.w > 0.5 && agora - ultPerto > 8000) { ultPerto = agora; reage('surpresa', 1500); balao('Tá muito perto! 😳'); }
  }
  v.chegou = !a;
}
// ---- puxar conversa sozinho: manda um aviso para a IA como se fosse uma fala, so quando ele esta ocioso
let ultPuxa = 0;
// ---------------------------------------------------------------- falas com a voz do XiaoZhi
// Toda fala do app sai com a voz escolhida no XiaoZhi: a primeira vez o XiaoZhi fala e o celular guarda o audio;
// das proximas vezes toca na hora, sem precisar do servidor. Sem a voz do XiaoZhi, so aparece o balao.
let vozLocalAte = 0;
const filaVoz = []; let vozPedindo = null, vozPedidoEm = 0;
// o que o proprio robo falou (para nao obedecer a propria voz quando o microfone ouve ele mesmo)
const faladas = [];
const normFala = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
function anotaFalada(t) { const n = normFala(t); if (n) { faladas.push({ n, em: Date.now() }); while (faladas.length > 12) faladas.shift(); } }
function ecoDeMim(t) {
  const n = normFala(t); if (n.length < 3) return false;
  const palavras = n.split(' ').length;   // palavra solta ('dança', 'para') so e eco se o robo disse exatamente isso
  return faladas.some(f => { const ha = Date.now() - f.em; return (palavras < 2 ? ha < 4000 && f.n === n : ha < 15000 && (f.n.includes(n) || (n.length > 8 && n.includes(f.n)))); });
}
window.ecoDeMim = ecoDeMim;
function falaX(texto, o = {}) {
  texto = String(texto || '').trim(); if (!texto) return false;
  anotaFalada(texto);
  if (o.balao !== false) balao(texto, o.ms || 2600);
  if (NV.vozTem && NV.vozTem(texto)) {
    const ms = NV.vozToca(texto);
    if (ms > 0) { vozLocalAte = Date.now() + ms; olhosConversa && olhosConversa('falando'); return true; }
  }
  if (!ws.aberto || !NV.vozPede) return false;
  if (o.soGuardada) return false;
  if (filaVoz.length < 6 && !filaVoz.includes(texto) && vozPedindo !== texto) filaVoz.push(texto);
  proximaVoz();
  return true;
}
function proximaVoz() {
  if (vozPedindo && Date.now() - vozPedidoEm < 15000) return;
  vozPedindo = null;
  const t = filaVoz.shift(); if (!t || !ws.aberto) return;
  vozPedindo = t; vozPedidoEm = Date.now();
  NV.vozPede(t);
  msg({ type: 'listen', state: 'detect', text: '(Fale exatamente esta frase, sem mudar nem acrescentar nada: "' + t + '")' });
}
// ---- FALA ANTES, FAZ DEPOIS: anuncia (voz guardada toca na hora) e so comeca a acao quando a fala termina.
// "para" (voz, L2, tela, colo) cancela o que estava esperando a fala acabar.
let gerFala = 0, esperandoAcao = 0;
const ultFrase = {};
function variada(k, lista) {   // sorteia sem repetir a ultima vez
  const l = lista.filter(x => x !== ultFrase[k]), f = sorteia(l.length ? l : lista); ultFrase[k] = f; return f;
}
function falando() { return estado === 'falando' || Date.now() < vozLocalAte || !!(vozPedindo && Date.now() - vozPedidoEm < 8000) || audioSaida.tocando(); }
function quandoCalar(max, comeco) {   // espera a fala comecar (ate 'comeco' ms) e acabar (ate 'max' ms)
  return new Promise(res => {
    const ini = Date.now(); let ouviu = falando();
    const t = setInterval(() => {
      const f = falando(), ag = Date.now() - ini; if (f) ouviu = true;
      if ((ouviu && !f) || (!ouviu && ag > comeco) || ag > max) { clearInterval(t); setTimeout(res, 150); }
    }, 100);
  });
}
async function falaEFaz(frase, acao, o = {}) {
  const meu = ++gerFala; esperandoAcao++;
  try { await falaEFaz2(meu, frase, acao, o); } finally { esperandoAcao--; }
}
async function falaEFaz2(meu, frase, acao, o) {
  if (o.olhar) olhaPara(o.olhar, -0.2, 3000);
  let guardada = false;
  if (frase) {
    guardada = !!(NV.vozTem && NV.vozTem(frase));
    if (falaX(frase, { balao: o.balao !== false })) await quandoCalar(o.max || 7000, guardada ? 500 : 3500);
    else { balao(frase, 2500); await espera(700); }   // sem voz (desconectado): mostra a frase e ja faz
  }
  if (meu !== gerFala) { log('ação cancelada antes de começar:', frase); return; }
  try { acao && acao(); } catch (e) { log('ação falhou:', String(e.message || e)); }
}
window.falaEFaz = falaEFaz; window.variada = variada; window.quandoCalar = quandoCalar;
// o XiaoZhi tambem ouviu a frase: quando o app ja cuidou do comando, a resposta dele e cortada (senao fala duas vezes e fora de hora)
function calaRespostaIA() { if (cfg.localCala === false || !ws.aberto) return; try { msg({ type: 'abort', reason: 'wake_word_detected' }); } catch (e) { } }
function vozTerminou() { if (vozPedindo) { vozPedindo = null; setTimeout(proximaVoz, 400); } }
window.falaX = falaX;
window.FRASES_JOGOS = window.FRASES_JOGOS || [];
$('vozPrepara').onclick = () => {
  if (!ws.aberto) { $('vozSt').textContent = 'Converse com o amiguinho primeiro (precisa estar ligado no XiaoZhi).'; return; }
  const l = [].concat(window.bebe && bebe.frases ? bebe.frases() : [], window.FRASES_JOGOS).filter(t => !NV.vozTem(t));
  if (!l.length) { $('vozSt').textContent = 'Todas as falas já estão guardadas ✅'; return; }
  let i = 0;
  const vai = () => {
    if (i >= l.length) { $('vozSt').textContent = 'Pronto! ' + l.length + ' falas guardadas ✅'; return; }
    if (!vozPedindo && !filaVoz.length) { filaVoz.push(l[i++]); proximaVoz(); }
    $('vozSt').textContent = 'Guardando falas: ' + i + ' de ' + l.length + '…';
    setTimeout(vai, 800);
  };
  vai();
};
$('vozLimpa').onclick = () => { const n = NV.vozEsquece ? NV.vozEsquece() : 0; $('vozSt').textContent = n + ' falas esquecidas.'; };
// ---------------------------------------------------------------- um so dono do movimento
// Cada comando novo (voz, IA, menu, controle) cancela o que estava mexendo o tanque antes. Nada se mexe sozinho.
function assumeMovimento(fonte) {
  clearInterval(andandoT); gerMov++; paraVivo();
  if (window.aprende) aprende.paraDanca();
  if (fonte !== 'seguir' && window.visao && visao.seguindo) visao.para();
  const A = window.autonomia;
  if (A) { if (A.modo && A.modo !== fonte) A.paraModo(); if (A.jogo && fonte !== 'jogo') A.joga('parar'); }
  if (fonte !== 'baba' && window.bebe && bebe.babaOn) bebe.baba(false);
  atualizaBotoesCam();
}
window.assumeMovimento = assumeMovimento;
// ---- UMA ATIVIDADE POR VEZ: comecar uma encerra a anterior (timers, lacos, movimento, musica); parar encerra tudo
const ATV = window.atividade = { nome: '', desde: 0, llm: false };
function encerraAtividade(motivo) {
  if (window.aprende) aprende.paraDanca();
  const A = window.autonomia;
  if (A) { if (A.jogo) A.joga('parar'); if (A.modo && A.paraModo) A.paraModo(); if (A.paraMusica) A.paraMusica(); }
  if (window.bebe && bebe.babaOn) bebe.baba(false);
  if (window.visao && visao.seguindo) visao.para();
  if (window.mapa) mapa.para();
  if (window.estatua) estatua.para();
  if (window.musica) musica.paraDanca();   // a musica continua tocando
  olhandoCorpo++;
  clearInterval(andandoT); gerMov++; paraVivo();
  const p = document.getElementById('pptTela'); if (p) p.style.display = 'none';
  if (ATV.nome) log('atividade encerrada:', ATV.nome, motivo || '');
  ATV.nome = ''; ATV.llm = false;
  try { atualizaBotoesCam(); } catch (e) { }
}
function comecaAtividade(nome, llm) {
  if (ATV.nome) encerraAtividade('começou ' + nome);
  ATV.nome = nome; ATV.desde = Date.now(); ATV.llm = !!llm;
  log('atividade:', nome);
}
window.encerraAtividade = encerraAtividade; window.comecaAtividade = comecaAtividade;
function calaJa() {   // corta a fala na hora (XiaoZhi, voz guardada e fila)
  filaVoz.length = 0; vozLocalAte = 0;
  try { if (estado === 'falando') msg({ type: 'abort', reason: 'wake_word_detected' }); } catch (e) { }
  try { audioSaida.para(); } catch (e) { }
  try { NV.vozPara && NV.vozPara(); } catch (e) { }
}
// parada de emergencia (L2 do controle, "para", ferramenta parar): corta tudo na hora
// o: { semFala: nao corta a fala (a propria IA pediu), bebe: tambem sai do modo bebe (L2) }
function pararTudo(motivo, semNota, o = {}) {
  gerFala++;   // o que estava esperando a fala acabar nao comeca mais
  if (window.aprende) { aprende.paraDanca(); if (!semNota) aprende.nota(-1, 'parar ' + (motivo || '')); }   // parar no meio da danca = reprovou
  const eraIA = ATV.llm;
  encerraAtividade('parada: ' + (motivo || ''));
  if (window.autonomia && autonomia.jogo) autonomia.joga('parar');
  if (o.bebe && window.bebe && bebe.ativo) bebe.sai();
  if (!o.semFala) calaJa();
  if (eraIA && !o.semFala) setTimeout(() => { try { msg({ type: 'listen', state: 'detect', text: '(Mandaram parar. Encerre a atividade de agora: não faça mais perguntas nem continue a brincadeira. Diga só: Tá bom, parei!)' }); } catch (e) { } }, 300);
  assumeMovimento('parar');
  paradaAte = Date.now() + 1500;
  for (const u of ['/j?x=0&y=0', '/m?v=0', '/voz?c=para']) { const id = N.seq++; N.tank[id] = () => {}; NV.tank(id, 'http://' + cfg.tq + u); }
  log('PARADA:', motivo || '');
}
window.pararTudo = pararTudo;
// ---------------------------------------------------------------- comandos de voz para andar (respondem na hora, sem esperar a IA)
let andandoT = 0;
function anda(x, y, ms) {   // segura o joystick por um tempo (a placa para sozinha se parar de receber)
  assumeMovimento('voz'); const fim = Date.now() + ms;
  // o amiguinho escolhe a velocidade: com espaco livre vai como pediram; perto de coisas vai mais devagar (a placa tambem freia sozinha)
  const d = tqUlt && tqUlt.s && tqUlt.d > 0 ? tqUlt.d : 400;
  if (y > 0) y = Math.round(y * (d < 60 ? 0.45 : d < 120 ? 0.7 : 1));
  const vai = () => { if (Date.now() > fim) { clearInterval(andandoT); tankGet('/j?x=0&y=0').catch(() => {}); return; } tankGet('/j?x=' + x + '&y=' + y).catch(() => {}); };
  vai(); andandoT = setInterval(vai, 150);
}
window.FRASES_JOGOS = (window.FRASES_JOGOS || []).concat(['Não preciso! O giroscópio já mede meus giros.', 'Vou dar uma volta inteira!', 'Vou dar meia volta!']);
// "cadê a árvore de natal?": diz onde está e vai até lá (coisa ensinada, cômodo ou objeto que viu); não sabe: procura ou pede para ensinar
function onde(n, soIr) {
  const art = x => (window.mapa ? mapa.artigo(x) : 'o ') + x;
  const pessoa = window.vontades && Object.keys(vontades.ondeVi || {}).find(p => p.toLowerCase() === n.toLowerCase());
  if (pessoa) { const v = vontades.ondeVi[pessoa]; const txt = v.comodo ? 'Vi ' + pessoa + ' ' + (/a$/.test(v.comodo) ? 'na ' : 'no ') + v.comodo + '.' : 'Não sei onde ' + pessoa + ' está.'; if (v.comodo && window.mapa && mapa.acha(v.comodo)) { assumeMovimento('mapa'); falaEFaz(txt + ' Vamos lá ver!', () => mapa.vaiPara(v.comodo).then(r => balao(r, 5000))); } else falaX(txt); return; }
  const o = window.mapa && mapa.onde(n);
  if (o) { assumeMovimento('mapa'); falaEFaz((soIr ? '' : o.txt + '. ') + 'Vou te levar até lá!', () => mapa.levaAte(n).then(r => { log(r); balao(r, 5000); if (/^cheguei/.test(r)) falaX(/achei/.test(r) ? 'Achei! Está aqui!' : 'Chegamos!', { balao: false }); })); return; }
  const en = window.visao && visao.nomeEn && visao.nomeEn(n);
  if (en && en !== 'person' && window.mapa && mapa.lugares().length) { assumeMovimento('mapa'); falaEFaz('Ainda não vi ' + art(n) + '. Vou procurar pela casa!', () => mapa.procura(en, n).then(r => { log(r); balao(r, 5000); falaX(/^achei/.test(r) ? 'Achei ' + art(n) + '!' : 'Não achei ' + art(n) + '.', { balao: false }); })); return; }
  const mem = window.memoria ? memoria.busca(n) : '';
  if (mem && !/^não achei/.test(mem)) { balao('🧠 ' + mem, 6000); if (!puxaConversa('(Perguntaram onde está ' + n + '. Na sua memória: ' + mem + '. Responda curto.)', 'pedido')) falaX(mem.split(' | ')[0]); return; }
  falaX('Ainda não sei onde fica ' + art(n) + '. Me leva até lá e fala: ' + art(n) + ' fica aqui. Aí eu guardo!');
}
// "segue a bola", "vai atrás do gato": acha a coisa (classes que a camera conhece) dita depois do verbo
function objetoDaFala(t) {
  if (!window.visao || !visao.nomeEn) return null;
  const m = String(t).toLowerCase().match(/\b(segue|siga|seguir|persegue|persiga|vai atr[aá]s|v[aá] atr[aá]s|corre atr[aá]s|acompanha)\b\s+(?:d[oa]s?\s+|[oa]s?\s+|uma?\s+|minha\s+|meu\s+)?([a-zà-ú\- ]{3,30}?)[\s,.!?]*$/);
  if (!m || /^(eu|mim|me|ele|ela|voc[eê]|isso|isto|esse|este|essa|esta|objeto|brinquedo|a[ií])\b/.test(m[2])) return null;
  const en = visao.nomeEn(m[2]);
  return en && en !== 'person' ? en : null;
}
function oNome(en) { const p = (visao.PT && visao.PT[en]) || en; return (/[aã]$|^(televisão|tv)$/.test(p.split(' ')[0]) && !/^(sofá|ônibus)$/.test(p) ? 'a ' : 'o ') + p; }
function doNome(en) { return 'd' + oNome(en); }
function noNome(en) { return 'n' + oNome(en); }
const FALAS = {   // varias formas de anunciar a mesma coisa (nao repete a ultima)
  seguir: ['Tá bom! Vou seguir isso!', 'Deixa comigo, vou atrás disso!', 'Vou seguir, olha só!'],
  segueVoce: ['Vou atrás de você!', 'Pode ir que eu vou junto!', 'Tô te seguindo!'],
  vem: ['Tô indo!', 'Já vou!', 'Indo aí!'],
  sacode: ['Olha eu me sacudindo!', 'Lá vai a sacudida!', 'Sacode, sacode!'],
  olhar: ['Deixa eu dar uma olhada!', 'Vou olhar em volta!', 'Hum, deixa eu ver o que tem aqui!'],
  estatua: ['Vamos brincar de estátua!', 'Oba, estátua! Prepara!'],
  devagar: ['Vou bem devagarinho!', 'Andando devagar!', 'Devagar e sempre!'],
  rapido: ['Segura que eu vou rápido!', 'Andando rápido!', 'Lá vou eu, rapidinho!'],
  giro: ['Uhuu, vou girar!', 'Lá vou eu girando!', 'Vou dar uma volta!'],
  mapear: ['Vou mapear a casa sozinho! Pode deixar eu andar.', 'Vou explorar e fazer o mapa da casa!'],
  passear: ['Vou passear!', 'Vou dar uma voltinha pela casa!'],
  re: ['Vou voltar um pouquinho!', 'Dando ré!', 'Voltando!'],
  frente: ['Vou pra frente!', 'Andando!', 'Lá vou eu!'],
  direita: ['Vou virar pra direita!', 'Virando pra direita!'],
  esquerda: ['Vou virar pra esquerda!', 'Virando pra esquerda!'],
  danca: ['Vou dançar, olha só!', 'Bora dançar!', 'Olha minha dancinha!'],
  indo: ['Tô indo!', 'Vamos lá!', 'Já vou pra lá!'],
};
window.FRASES_JOGOS = (window.FRASES_JOGOS || []).concat(...Object.values(FALAS));
const fala = k => variada(k, FALAS[k]);
const temImu = () => !!(window.mapa && mapa.imuOk && mapa.imuOk());
const MUSICA = '(m[uú]sica|can[cç][aã]o|musiquinha|som)';
const CMD_MUSICA = [
  [new RegExp('\\b(pausa|pause|pausar|para|pare|desliga|tira)( a| o)? ' + MUSICA + '\\b'), () => musica.pausa(), 'musica:pausar'],
  [new RegExp('\\b(pr[oó]xima|pula|pular|passa|troca)( a| o)? ' + MUSICA + '\\b|\\b(pr[oó]xima|pula essa|passa essa)$'), () => musica.proxima(), 'musica:proxima'],
  [new RegExp('\\b' + MUSICA + ' anterior\\b|\\bvolta (a|o) ' + MUSICA + '\\b'), () => musica.anterior(), 'musica:anterior'],
  [new RegExp('\\b(continua|despausa|solta)( a| o)? ' + MUSICA + '\\b'), () => musica.continua(), 'musica:continuar'],
  [/\b(aumenta|sobe|mais alto)\b.*\b(volume|som|m[uú]sica)\b|\b(volume|som) mais alto\b/, () => musica.volume(true), 'musica:mais_alto'],
  [/\b(abaixa|diminui|baixa|mais baixo)\b.*\b(volume|som|m[uú]sica)\b|\b(volume|som) mais baixo\b/, () => musica.volume(false), 'musica:mais_baixo'],
  [new RegExp('\\b(toca|toque|tocar|coloca|coloque|bota|bote|p[oõ]e|ponha)\\b( pra mim| para mim| a| uma| o| um)? ' + MUSICA + '\\b(.*)$|\\b(toca|toque|tocar|coloca|bota|p[oõ]e)\\b (.{2,40}) no spotify\\b'), t => { const m = t.match(new RegExp('\\b(toca|toque|tocar|coloca|coloque|bota|bote|p[oõ]e|ponha)\\b( pra mim| para mim| a| uma| o| um)? ' + MUSICA + '\\b(.*)$')), b = m ? m[4].replace(/^\s*(d[aeo]s?|de|chamada|que se chama)\s+/, '').trim() : (t.match(/\b(toca|toque|tocar|coloca|bota|p[oõ]e)\b (.{2,40}) no spotify\b/) || [])[2]; musica.toca(b); }, 'musica:tocar'],
];
const CMD_VOZ = [
  ...CMD_MUSICA.map(([re, f, k]) => [re, t => { if (window.musica) f(t); }, k]),
  [/^\s*(para|pare)[\s,.!]*$|\b(pare|chega|stop|para tudo|para agora|para com isso|fica parad[oa]|parado)\b|^\s*(para|pare)\b(?!\s+(a\s+|o\s+)?(frente|tr[aá]s|direita|esquerda|o lado|c[aá]|l[aá]|mim|voc[eê]|que))/, () => { pararTudo('voz'); falaX('Parei!', { balao: false }); }, 'parar'],
  [/\b(segue|siga|seguir|persegue)\b.*\b(esse|este|essa|esta|isso|isto|objeto|brinquedo)\b/, () => { if (!window.visao) return; assumeMovimento('seguir'); reage('curioso', 1500, false); falaEFaz(fala('seguir'), () => visao.segueEste().then(r => { atualizaBotoesCam(); log(r); })); }, 'tanque'],
  [{ test: t => !!objetoDaFala(t) }, t => { const en = objetoDaFala(t); assumeMovimento('seguir'); reage('curioso', 1500, false); falaEFaz(variada('segObj', ['Vou atrás ' + doNome(en) + '!', 'Deixa comigo, vou seguir ' + oNome(en) + '!', 'Tô de olho ' + noNome(en) + '!']), () => visao.segue(en).then(() => { atualizaBotoesCam(); log('seguindo ' + en); }).catch(e => balao(String(e.message || e)))); }, 'tanque'],
  [/^\s*(segue|siga|seguir|segue a[ií]|pode seguir|come[cç]a a seguir)[\s,.!]*$/, () => { if (!window.visao) return; assumeMovimento('seguir'); const gente = visao.rostos.length || (Date.now() - (visao.ultObjetos || 0) < 2000 && (visao.corpos || []).length); reage('curioso', 1500, false); falaEFaz(fala(gente ? 'segueVoce' : 'seguir'), () => (gente ? visao.segue() : visao.segueEste()).then(() => atualizaBotoesCam())); }, 'tanque'],
  [/\b(me segue|me siga|segue eu|siga-me|me acompanha)\b/, () => { if (!window.visao) return; assumeMovimento('seguir'); reage('feliz', 1500, false); falaEFaz(fala('segueVoce'), () => visao.segue().then(atualizaBotoesCam)); }, 'tanque'],
  [/\bvem (aqui|cá|ca)(?=$|[\s,.!?])|\bvenha\b/, () => { assumeMovimento('seguir'); falaEFaz(fala('vem'), () => { if (window.visao) { visao.segue().then(() => setTimeout(() => visao.seguindo && !visao.segueObj && visao.para(), 15000)); atualizaBotoesCam && atualizaBotoesCam(); } else anda(0, 50, 1500); }); }, 'tanque'],
  [/\b(sacode|sacuda|sacudir|se sacode|chacoalha|sacudidinha|sacudida)\b/, () => { assumeMovimento('voz'); reage('rindo', 2000, false); falaEFaz(fala('sacode'), () => tankGet('/sacode?n=10&f=80&ms=85').catch(() => {})); }, 'tanque'],
  [/\b(gira|gire|girar|vira|vire|virar|roda|rode)\b.*(\d{1,3}|[a-zçê ]+ (graus|grau)\b|meia volta|uma volta)|\b(d[aá]|dar|faz|fa[cç]a) (uma |meia )volta\b/, t => { assumeMovimento('voz'); const g = grausDaFala(t) || 90, esq = /esquerda/.test(t); falaEFaz(g >= 300 ? 'Vou dar uma volta inteira!' : g === 180 ? 'Vou dar meia volta!' : 'Vou girar ' + g + ' graus!', () => giraGraus(esq ? -g : g).then(r => log(r)), { olhar: esq ? -1 : 1 }); }, 'tanque'],
  [/\b(olha|olhe|olhar|d[aá] uma olhada) (ao redor|em volta|à volta|a volta|pros lados|para os lados|tudo)\b/, () => falaEFaz(fala('olhar'), () => olhaAoRedor()), 'app:olhar'],
  [/\b(est[aá]tua)\b/, () => { if (window.estatua) falaEFaz(fala('estatua'), () => estatua.joga().then(r => log(r))); }, 'app:estatua'],
  [/\b(anda|ande|andar|vai|v[aá]|vamos)\b.*\b(bem devagar|devagarinho|devagar|lento|r[aá]pido|depressa|correndo)\b/, t => { const dev = /devagar|lento/.test(t), v = /bem devagar|devagarinho/.test(t) ? 25 : dev ? 35 : 85; tankGet('/vel?v=' + v).then(r => { if (r && r.vel) mudaVelocidade(null, r.vel); }).catch(() => {}); falaEFaz(fala(dev ? 'devagar' : 'rapido'), () => anda(0, 100, 2500)); }, 'tanque'],
  [/\bvelocidade normal\b/, () => { tankGet('/vel?v=55').then(r => { if (r && r.vel) mudaVelocidade(null, r.vel); }).catch(() => {}); }, 'vel'],
  [/\b(gira|girar|roda|rodar|dá uma volta|da uma volta)\b/, () => { assumeMovimento('voz'); falaEFaz(fala('giro'), () => giraGraus(360)); }, 'tanque'],
  [/^\s*(?:e )?(?:cad[eê]|onde (?:est[aá]|t[aá]|fica|ficou|deixei|botei|coloquei|eu deixei|eu botei|guardei)) (?!voc[eê]|vc|tu|estamos|eu\b)(?:o |a |os |as |meu |minha )?([\wà-úç ]{2,30}?)[\s?!.]*$/, t => onde(t.match(/^\s*(?:e )?(?:cad[eê]|onde (?:est[aá]|t[aá]|fica|ficou|deixei|botei|coloquei|eu deixei|eu botei|guardei)) (?:o |a |os |as |meu |minha )?([\wà-úç ]{2,30}?)[\s?!.]*$/)[1].trim()), 'app:mapa'],
  [/^\s*(?:o |a )?([\wà-úç ]{2,30}?) (?:fica|est[aá]|t[aá]) aqui[\s!.]*$/, t => { if (!window.mapa) return; const n = t.match(/^\s*(?:o |a )?([\wà-úç ]{2,30}?) (?:fica|est[aá]|t[aá]) aqui/)[1].trim(); if (/^(eu|voc[eê]|ele|ela|isso|tudo|ningu[eé]m)$/.test(n)) return; falaX('Tá bom! Vou guardar onde fica.', { balao: false }); mapa.ensina(n).then(r => { log(r); balao('📍 ' + r, 4000); }); }, 'app:mapa'],
  [/\baqui (é|e|fica) (o |a |os |as )?([\wà-úç ]{2,25})$/, t => { if (!window.mapa) return; const n = t.match(/\baqui (é|e|fica) (o |a |os |as )?([\wà-úç ]{2,25})$/)[3].trim(); falaX('Tá bom! Deixa eu olhar em volta.', { balao: false }); mapa.ensina(n).then(r => { log(r); balao('📍 ' + r, 4000); }); }, 'app:mapa'],
  [/\b(vai|volta|vamos|leva|ir|anda) (para|pra|pro|até|ate)( o| a| os| as)? (?!frente|tr[aá]s|direita|esquerda|l[aá]\b|c[aá]\b)([\wà-úç ]{2,25})$/, t => { if (!window.mapa) return; const n = t.match(/\b(vai|volta|vamos|leva|ir|anda) (para|pra|pro|até|ate)( o| a| os| as)? ([\wà-úç ]{2,25})$/)[4].trim(); if (!mapa.acha(n)) { if (mapa.onde(n)) return onde(n, true); falaX('Eu ainda não conheço esse lugar.', { balao: false }); balao(mapa.resumo(), 6000); return; } falaEFaz(fala('indo'), () => mapa.vaiPara(n).then(r => { log(r); balao(r, 5000); if (/^cheguei/.test(r)) falaX('Cheguei!', { balao: false }); })); }, 'app:mapa'],
  [/\bonde (você está|voce esta|tu está|tu ta|estamos|você tá|vc ta)\b|\bque lugar é esse\b/, () => { if (!window.mapa) return; mapa.ondeEstou(true).then(r => { const t = r ? 'Estou ' + (/a$/.test(r.nome) ? 'na ' : 'no ') + r.nome + '!' : 'Não sei onde estou.'; balao(t, 4000); falaX(t, { balao: false }); }); }, 'app:mapa'],
  [/\b(passear|passeia|vai passear|explora|explorar)\b/, () => { if (window.mapa) falaEFaz(fala('passear'), () => mapa.passeia(true)); }, 'tanque'],
  [/\besquece o mapa\b/, () => { if (window.mapa) balao(mapa.esquece(), 3000); }, 'app:mapa'],
  [/\b(mapeia|mapear|mapeie|mapeando|faz o mapa|fazer o mapa|faça o mapa)\b/, () => { if (!window.mapa) return; falaEFaz(fala('mapear'), () => mapa.mapeia().then(r => { log(r); balao('🗺️ ' + r, 8000); if (/^terminei/.test(r)) falaX('Terminei de mapear!', { balao: false }); })); }, 'app:mapa'],
  [/\b(volta|voltar|pra trás|para trás|ré|re)(?=$|[\s,.!?])/, () => falaEFaz(fala('re'), () => anda(0, -45, 1300)), 'tanque'],
  [/\b(vai pra frente|para frente|pra frente|anda)\b/, () => falaEFaz(fala('frente'), () => anda(0, 100, 1500)), 'tanque'],
  [/\b(vira|virar) (pra|para a|para) direita\b/, () => falaEFaz(fala('direita'), () => temImu() ? giraGraus(90) : anda(55, 0, 700), { olhar: 1 }), 'tanque'],
  [/\b(vira|virar) (pra|para a|para) esquerda\b/, () => falaEFaz(fala('esquerda'), () => temImu() ? giraGraus(-90) : anda(-55, 0, 700), { olhar: -1 }), 'tanque'],
  [/\b(dança|dancinha|dancar|dançar)\b/, t => { if (window.musica && musica.tocando) { falaEFaz(fala('danca'), () => musica.danca()); return; } if (window.aprende) falaEFaz(fala('danca'), () => aprende.danca(/\b(nova|diferente|outra)\b/.test(t))); }, 'app:danca'],
  [/\b(calibra|calibrar|aprende a virar|aprenda a virar|treina o giro)\b/, () => { if (temImu()) { falaX('Não preciso! O giroscópio já mede meus giros.', { balao: true }); return; } if (!window.visao) return; falaX('Vou aprender a virar. Um minutinho!', { balao: false }); visao.calibraGiro().then(r => { log(r); balao(r, 6000); falaX(/aprendi/.test(r) ? 'Pronto! Aprendi a virar!' : 'Não consegui virar.', { balao: false }); }); }, 'tanque'],
  [/\b(mais r[aá]pido|acelera|corre mais)\b/, () => mudaVelocidade(+10), 'vel'],
  [/\b(mais devagar|devagar|desacelera)\b/, () => mudaVelocidade(-10), 'vel'],
  [/\b(n[ãa]o (gostei|curti|achei legal|foi legal|faz (mais )?isso)|feio|chato|ruim|horr[ií]vel)\b/, () => { if (window.aprende) { aprende.paraDanca(); aprende.nota(-1, 'voz'); } }, 'nota'],
  [/\b(muito bem|gostei|adorei|amei|curti|isso a[ií]|legal|perfeito|mandou bem)(?=$|[\s,.!?])/, () => { if (window.aprende) aprende.nota(+1, 'voz'); }, 'nota'],
  [/\b(modo beb[eê]|brinca com (a|o) (neném|nenem|bebê|bebe))(?=$|[\s,.!?])/, () => { menuFaz('bebe', undefined, true); }, 'app:bebe'],
  [/\b(bab[aá] eletr[oô]nica|modo bab[aá]|cuida d[oa] beb[eê])(?=$|[\s,.!?])/, () => { menuFaz('baba', true, true); }, 'app:baba'],
  [/^\s*(liga|ligar|acende|acender|desliga|desligar|apaga|apagar) (a |o |as |os )?(.{2,40})$/, t => { const m = t.match(/^\s*(liga|ligar|acende|acender|desliga|desligar|apaga|apagar) (a |o |as |os )?(.{2,40})$/), on = /^(liga|acend)/.test(m[1]); tuya.liga(m[3], on).then(r => { balao('💡 ' + r, /^Qual/.test(r) ? 8000 : 3000); falaX(/^Qual/.test(r) ? r : /^n[aã]o achei/.test(r) ? 'Não achei esse aparelho.' : on ? 'Liguei!' : 'Desliguei!', { balao: false }); }).catch(e => balao(String(e.message || e), 5000)); }, 'casa'],
  [/\batualiza (os )?(aparelhos|dispositivos)\b/, () => { if (!window.tuya || !tuya.configurado()) { balao('Configure em Ajustes > Casa inteligente', 4000); return; } tuya.atualiza().then(l => { balao('💡 ' + tuya.lista(), 6000); falaX('Pronto! Atualizei os aparelhos.', { balao: false }); }); }, 'app:casa'],
];
window.FRASES_JOGOS = (window.FRASES_JOGOS || []).concat(['Deixa eu dar uma olhada!', 'Olha eu me sacudindo!', 'Andando devagar!', 'Andando rápido!', 'Vou mapear a casa sozinho! Pode deixar eu andar.', 'Terminei de mapear!', 'Pronto! Atualizei os aparelhos.', 'Liguei!', 'Desliguei!', 'Tá bom! Deixa eu olhar em volta.', 'Eu ainda não conheço esse lugar.', 'Cheguei!', 'Não sei onde estou.', 'Vou passear!', 'Vou aprender a virar. Um minutinho!', 'Pronto! Aprendi a virar!', 'Não consegui virar.', 'Tá bom! Vou seguir isso!', 'Vou atrás de você!', 'Parei!', 'Tô indo!', 'Uhuu, girando!', 'Voltando!', 'Andando!', 'Virando pra direita!', 'Virando pra esquerda!']);
let ultCmdVoz = { k: '', t: 0 }, chamadasF = [];   // o XiaoZhi tambem ouve a frase e pode pedir a mesma coisa pela ferramenta: nao repete
function comandoVoz(txt) {
  const t = String(txt || '').toLowerCase();
  if (!t || t.length > 60 || (window.bebe && bebe.ativo)) return false;    // frases longas sao conversa, nao comando
  if (ecoDeMim(t)) { log('ignorei (era a minha própria voz):', t); return false; }                  // o microfone ouviu o proprio robo
  if (window.musica && musica.tocando && !/^\s*(para|pare|chega|pausa|pr[oó]xima|continua|aumenta|abaixa|diminui|dan[cç]a)\b|m[uú]sica|volume/.test(t)) return false;   // com musica: a letra nao vira comando
  if (window.musica && musica.perguntando && musica.responde(t)) { log('resposta da música:', t); return true; }   // "quer que eu dance?"
  if (window.tuya && tuya.pendente) {   // estava perguntando "qual aparelho?"
    const r = tuya.resolve(t);
    if (r) { ultCmdVoz = { k: 'casa', t: Date.now() }; r.then(x => { balao('💡 ' + x, 3000); falaX(/^liguei/.test(x) ? 'Liguei!' : /^desliguei/.test(x) ? 'Desliguei!' : x, { balao: false }); }).catch(e => balao(String(e.message || e), 5000)); return true; }
  }
  for (const [re, f, k] of CMD_VOZ) if (re.test(t)) {
    if (k === 'casa' && !(window.tuya && tuya.configurado() && tuya.acha(t.replace(re, '$3')))) { if (window.tuya && tuya.configurado()) tuya.atualiza(); continue; }   // nao achou: talvez o nome mudou (atualiza para a IA achar)
    log('comando de voz:', t); ultCmdVoz = { k, t: Date.now() };
    if (k === 'nota' && t.split(/\s+/).length > 3) continue;   // "legal", "não gostei" so valem como nota em frase curta (no meio da conversa nao)
    if (k !== 'nota' && k !== 'parar') calaRespostaIA();
    if (k === 'tanque' || k === 'app:danca' || (k === 'app:mapa' && !/onde|esquece/.test(t))) comecaAtividade(k);
    f(t); return true;
  }
  return false;
}
// ---------------------------------------------------------------- recados e lembretes
function recados() { try { return JSON.parse(localStorage.getItem('recados') || '[]'); } catch (e) { return []; } }
function guardaRecados(l) { localStorage.setItem('recados', JSON.stringify(l)); }
function ferramentaRecado(a) {
  const l = recados();
  if (a.acao === 'listar') return l.length ? l.map(r => (r.para ? 'para ' + r.para : 'lembrete') + (r.hora ? ' às ' + r.hora : '') + ': ' + r.texto).join('; ') : 'nenhum recado guardado';
  if (a.acao === 'apagar') { guardaRecados([]); return 'apaguei todos os recados'; }
  const texto = String(a.texto || '').trim(); if (!texto) throw new Error('falta o texto do recado');
  const hora = /^\d{1,2}:\d{2}$/.test(a.hora || '') ? a.hora : '';
  l.push({ para: String(a.para || '').trim(), texto, hora, de: String(a.de || '').trim(), q: Date.now() });
  guardaRecados(l.slice(-30));
  return 'recado guardado' + (a.para ? ' para ' + a.para + ' (entrego quando reconhecer o rosto)' : '') + (hora ? ' para as ' + hora : '');
}
function entregaRecados(nome) {   // quando reconhece a pessoa
  const l = recados(), meus = l.filter(r => r.para && !r.hora && r.para.toLowerCase() === nome.toLowerCase());
  if (!meus.length) return '';
  guardaRecados(l.filter(r => !meus.includes(r)));
  return ' Você tem recado para entregar a ' + nome + ': ' + meus.map(r => (r.de ? r.de + ' disse: ' : '') + '"' + r.texto + '"').join('; ') + '. Entregue o recado.';
}
setInterval(() => {   // lembretes com hora marcada
  const d = new Date(), hm = d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
  const l = recados(), agora = l.filter(r => r.hora && (r.hora === hm || r.hora === '0' + hm));
  if (!agora.length) return;
  guardaRecados(l.filter(r => !agora.includes(r)));
  for (const r of agora) {
    reage('surpresa', 2500); som('oi');
    if (!puxaConversa('(É hora do lembrete' + (r.para ? ' para ' + r.para : '') + ': "' + r.texto + '". Avise agora, numa frase curta e animada.)', 'pedido')) falaX('Lembrete: ' + r.texto);
  }
}, 30000);
function puxaConversa(texto, forca) {   // forca 'pedido' = resultado de algo que pediram (vale mesmo no modo quieto)
  if ((!cfg.puxaConversa && forca !== 'pedido') || pet.dormindo) return false;
  if (window.musica && musica.tocando && forca !== 'pedido') return false;   // tocando musica: nao fala por cima
  if (!ws.aberto || estado !== 'ouvindo') return false;           // so quando esta esperando alguem falar
  if (window.autonomia && autonomia.jogo && !/brincadeira terminou/.test(texto)) return false;   // no meio da brincadeira, nao
  if (Date.now() - ultPuxa < (forca ? 15000 : 45000)) return false;
  if (Date.now() - ultConversa < 8000) return false;               // alguem acabou de falar: nao atrapalha
  ultPuxa = Date.now();
  if (/c[aâ]mera|vendo|na sua frente|apareceu|aparecer/.test(texto)) texto = texto.replace(/\)$/, ' Isso é só deste momento: depois, para saber o que vê, use self.camera.o_que_vejo.)');   // a IA nao fala depois de coisa velha como se ainda estivesse ali
  log('puxando conversa:', texto);
  msg({ type: 'listen', state: 'detect', text: texto });
  return true;
}
window.puxaConversa = puxaConversa;
// ---- coisas que a camera reconhece
const ultObjeto = {}; let ultComentaVisao = 0;
const LEGAIS = ['sports ball', 'cat', 'dog', 'teddy bear', 'cup', 'bottle', 'banana', 'apple', 'orange', 'cell phone', 'book', 'bird', 'cake', 'donut', 'pizza', 'scissors', 'toothbrush', 'umbrella', 'backpack', 'kite', 'remote', 'clock', 'carrot', 'sandwich', 'wine glass', 'bowl', 'spoon'];
const EMOJI = { 'sports ball': '⚽', cat: '🐱', dog: '🐶', 'teddy bear': '🧸', cup: '🥤', bottle: '🍼', banana: '🍌', apple: '🍎', orange: '🍊', 'cell phone': '📱', book: '📚', bird: '🐦', cake: '🎂', donut: '🍩', pizza: '🍕', umbrella: '☂️', clock: '⏰', carrot: '🥕' };
function aoVerObjetos(v) {
  if (!cfg.objetos || pet.dormindo || v.seguindo) return;
  const agora = Date.now();
  const o = v.objetos.filter(o => LEGAIS.includes(o.nome) && o.score > 0.55).sort((a, b) => b.w * b.h - a.w * a.h)[0];
  if (!o) return;
  const k = o.nome;
  o.visto = (ultObjeto[k] && agora - ultObjeto[k].fim < 4000) ? ultObjeto[k].desde : agora;
  const antes = ultObjeto[k];
  ultObjeto[k] = { desde: o.visto, fim: agora, avisou: antes ? antes.avisou : 0, curioso: antes && agora - antes.fim < 4000 ? antes.curioso : 0 };
  if (agora - o.visto < 2500) return;                                 // tem que ficar um pouco na frente
  if (!ultObjeto[k].curioso) { ultObjeto[k].curioso = 1; window.ficaCurioso && ficaCurioso(4000); }   // coisa nova na frente: fica curioso e olha em volta
  if (agora - ultObjeto[k].avisou < 10 * 60000) return;                // ja comentou disso faz pouco
  ultObjeto[k].avisou = agora;
  olhaPara(-(o.x - 0.5) * 2.2, (o.y - 0.45) * 1.8, 2000);             // ve e olha (como gente), mas so as vezes comenta
  if (agora - ultComentaVisao < 3 * 60000 || Math.random() < 0.5) return;
  ultComentaVisao = agora;
  ultConversa = Math.max(ultConversa, 0);
  reage(['cat', 'dog', 'teddy bear', 'bird'].includes(k) ? 'amor' : 'surpresa', 1800);
  olhaPara(-(o.x - 0.5) * 2.2, (o.y - 0.45) * 1.8, 2500);
  balao((EMOJI[k] || '👀') + ' ' + o.pt[0].toUpperCase() + o.pt.slice(1) + '!'); window.diario && diario('viu um(a) ' + o.pt);
  puxaConversa('(Você está vendo um(a) ' + o.pt + ' na sua frente pela câmera. Comente isso com a criança, curioso e divertido, numa frase curta.)');
}
// ---- pessoas reconhecidas
const ultPessoa = {};
let desconhecidoDesde = 0, ultPerguntaNome = 0;
function quandoFoi(t) {
  if (!t) return '';
  const d = Math.round((Date.now() - t) / 86400000), h = Math.round((Date.now() - t) / 3600000);
  return d >= 2 ? 'há ' + d + ' dias' : d === 1 ? 'ontem' : h >= 1 ? 'há ' + h + ' horas' : 'há pouco';
}
function sabeDe(nome) {   // resumo do que o amiguinho lembra da pessoa
  const i = window.visao && visao.info(nome); if (!i) return '';
  let t = '';
  if (i.fatos.length) t += 'Você sabe de ' + i.nome + ': ' + i.fatos.map(f => f.t).join('; ') + '. ';
  if (i.falas.length) t += 'Da última conversa (' + quandoFoi(i.falas[i.falas.length - 1].q) + '), ' + i.nome + ' disse: "' + i.falas.slice(-3).map(f => f.t).join('", "') + '". ';
  if (i.visitas) t += 'Já viu ' + i.nome + ' ' + i.visitas + (i.visitas === 1 ? ' vez.' : ' vezes.');
  return t.trim();
}
function quemEstaAqui() {   // nome da pessoa reconhecida nos ultimos segundos (para anotar o que ela fala)
  if (!window.visao || Date.now() - (visao.ultPessoas || 0) > 6000) return '';
  const l = (visao.pessoas || []).filter(p => p.nome);
  return l.length === 1 ? l[0].nome : '';
}
function aoReconhecer(v) {
  if (!cfg.pessoas || pet.dormindo) return;
  const agora = Date.now();
  for (const p of v.pessoas) {
    if (!p.nome) continue;
    const k = p.nome.toLowerCase(), ult = ultPessoa[k] || 0;
    ultPessoa[k] = agora;
    if (agora - ult > 10 * 60000) {                                     // nao via essa pessoa faz 10 min: cumprimenta
      const antes = visao.visita(p.nome), sabe = sabeDe(p.nome) + entregaRecados(p.nome);
      reage('feliz', 2500); som('oi'); balao('Oi, ' + p.nome + '! 👋'); window.diario && diario('viu ' + p.nome);
      const txt = '(A pessoa chamada ' + p.nome + ' acabou de aparecer na sua frente. Você reconheceu o rosto.' + (antes ? ' A última vez que viu foi ' + quandoFoi(antes) + '.' : '') + (sabe ? ' ' + sabe : '') +
        ' Cumprimente ' + p.nome + ' pelo nome, todo feliz, numa frase curta' + (sabe ? ', e comente algo que você lembra dela' : '') + '. Se ela contar algo importante sobre si, guarde com self.pessoas.memoria acao=lembrar.)';
      cumprimenta(p.nome, txt);
    }
  }
  const novo = v.pessoas.find(p => !p.nome && p.w > 0.12);
  if (!novo) { desconhecidoDesde = 0; return; }
  if (!desconhecidoDesde) desconhecidoDesde = agora;
  if (agora - desconhecidoDesde > 6000 && agora - ultPerguntaNome > 15 * 60000) {
    ultPerguntaNome = agora;
    reage('curioso', 2500);
    puxaConversa('(Tem uma pessoa na sua frente que você ainda não conhece. Pergunte o nome dela de um jeito simpático. Quando ela disser, use a ferramenta self.pessoas.memoria com acao=aprender e o nome.)', true);
  }
}
// cumprimentar quem chegou: se a conversa estiver ocupada, tenta de novo por 30 s (e no fim diz "Oi, Nome!" sozinho)
function cumprimenta(nome, txt) {
  const ini = Date.now();
  if (Date.now() - (window.cumprimentouEm || 0) < 90000) return;   // ja cumprimentou agora (bom dia/boa tarde): nao repete
  window.cumprimentouEm = Date.now();
  const tenta = () => {
    const aqui = window.visao && Date.now() - (visao.ultPessoas || 0) < 4000 && (visao.pessoas || []).some(q => q.nome === nome);
    if (!aqui) return;                                                  // ja foi embora: nao cumprimenta no vazio
    if (puxaConversa(txt, 'pedido')) return;
    if (Date.now() - ini > 30000 || !ws.aberto) { if (!falando()) falaX('Oi, ' + nome + '!', { balao: false }); return; }
    setTimeout(tenta, 2000);
  };
  tenta();
}
// gestos que a camera ve (pose do corpo)
function aoGesto(nome, lado) {
  if (pet.dormindo || (window.bebe && bebe.ativo) || (window.autonomia && autonomia.jogo)) return;
  interagiuGesto();
  if (nome === 'aceno') { reage('feliz', 2500); som('oi'); const q = quemEstaAqui(); falaX(q ? 'Oi, ' + q + '!' : 'Oi! Tchau!', { balao: false }); }
  else if (nome === 'festa') { reage('rindo', 3000); som('risada'); rosto.pulo = 1; falaX('Ebaaa! Festa!', { balao: false }); }
  else if (nome === 'aponta') {
    tqOlhar.x = lado === 'direita' ? -0.9 : 0.9; tqOlhar.v = 0; tqOlhar.ate = Date.now() + 1500;
    falaX(lado === 'direita' ? 'Pra lá? Vou olhar!' : 'Pra lá? Vou ver!', { balao: false });
  }
}
function interagiuGesto() { if (window.autonomia) autonomia.ultInteracao = Date.now(); }
window.aoGesto = aoGesto;
window.FRASES_JOGOS = (window.FRASES_JOGOS || []).concat(['Oi! Tchau!', 'Ebaaa! Festa!', 'Pra lá? Vou olhar!', 'Pra lá? Vou ver!']);
window.aoVerObjetos = aoVerObjetos; window.aoReconhecer = aoReconhecer;
window.addEventListener('visao-pronta', () => { if (cfg.camLiga) visao.liga().then(atualizaBotoesCam); });
setInterval(() => { if (cfg.camLiga && window.visao && !visao.ligada && !visao.ligando) visao.liga().then(atualizaBotoesCam); }, 8000);   // camera sempre ligada
function abreAjustes(sec) {
  $('iTq').value = cfg.tq; $('iOta').value = cfg.ota; $('iWake').value = cfg.wake; $('iCont').checked = cfg.cont;
  $('iDist').value = cfg.distMin; $('iVel').value = cfg.velSegue; $('iInv').checked = cfg.camInv; $('iCab').checked = cfg.camCabeca; $('iBoca').checked = cfg.boca; $('iAuto').checked = cfg.autoConecta; $('iSempre').checked = cfg.sempreOuve; $('iFiltro').checked = cfg.filtroRuido; $('iBipe').checked = cfg.bipe; $('iAcha').checked = cfg.achaTq; $('iVozN').checked = cfg.vozNativa; $('iEco').checked = cfg.eco; $('iObj').checked = cfg.objetos; $('iPes').checked = cfg.pessoas; $('iPuxa').checked = cfg.puxaConversa; $('iGiroInv').checked = !!cfg.giroInv; $('iMexe').checked = cfg.mexidinhas !== false; $('iVont').checked = cfg.vontades !== false; listaPessoas();
  $('iAuton').checked = cfg.autonomo; $('iCar').value = cfg.carenteMin; $('vCar').textContent = cfg.carenteMin + ' min'; $('iRot').checked = cfg.rotina;
  $('iDorme').value = hhmm(cfg.horaDormir); $('iAcorda').value = hhmm(cfg.horaAcordar); $('iCidade').value = cfg.cidade || ''; $('iDesp').checked = cfg.despertar !== false;
  $('iCam2').checked = cfg.caminha; $('iCorC').value = cfg.corCaminha; $('iBatC').value = cfg.batCaminha; $('vBatC').textContent = cfg.batCaminha + '%';
  $('iBebeNome').value = cfg.bebeNome; $('iBebeMin').value = cfg.bebeMin; $('iBebeDist').value = cfg.bebeDist; $('iBebeVol').value = cfg.bebeVolume;
  $('iBebeMexe').checked = cfg.bebeMexe; $('iBebeCab').checked = cfg.bebeCabeca; mostraBebeVal(); listaFotosBebe();
  $('iGuarda').checked = cfg.guarda; $('iSorri').checked = cfg.fotoSorriso; $('iDanca').checked = cfg.danca;
  carregaOlhosCfg();
  $('vDist').textContent = cfg.distMin + ' cm'; $('vVel').textContent = cfg.velSegue + '%';
  $('iMac').value = ids.mac; $('iUuid').value = ids.uuid; $('idTxt').textContent = 'App ' + VERSAO;
  $('log').textContent = linhas.join('\n');
  mostraSecao(sec || 'amiguinho');
  $('sCfg').classList.add('vis');
  wfVer(); psVer();
}
// uma secao por vez (os cartoes do menu abrem cada uma)
function mostraSecao(sec) {
  let tit = 'Ajustes';
  for (const el of document.querySelectorAll('#sCfg .sec')) { const on = el.dataset.sec === sec; el.classList.toggle('on', on); if (on) tit = el.dataset.tit; }
  $('cfgTit').textContent = tit; $('sCfg').querySelector('.pn').scrollTop = 0;
  document.dispatchEvent(new CustomEvent('secao', { detail: sec }));
}
// voltar: salva e volta para o menu
function voltaDoAjuste() { salvaAjustes(); fechaCfg(); testaTanque(); window.abreMenu && abreMenu(); }
$('cfgVolta').onclick = voltaDoAjuste;
window.abreAjustes = abreAjustes;
function fechaCfg() { $('sCfg').classList.remove('vis'); }
$('sCfg').onclick = e => { if (e.target.id === 'sCfg') fechaCfg(); };
function salvaAjustes() {
  const ota = $('iOta').value.trim() || OTA_PADRAO;
  if (ota !== cfg.ota) { wsUrl = ''; }
  cfg.tq = $('iTq').value.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '') || '192.168.4.1';
  cfg.ota = ota; cfg.wake = $('iWake').value.trim(); cfg.cont = $('iCont').checked;
  cfg.distMin = +$('iDist').value; cfg.velSegue = +$('iVel').value; cfg.camInv = $('iInv').checked; cfg.camCabeca = $('iCab').checked; cfg.boca = $('iBoca').checked; cfg.autoConecta = $('iAuto').checked; cfg.sempreOuve = $('iSempre').checked; cfg.bipe = $('iBipe').checked; cfg.achaTq = $('iAcha').checked; cfg.objetos = $('iObj').checked; cfg.pessoas = $('iPes').checked; cfg.puxaConversa = $('iPuxa').checked; cfg.giroInv = $('iGiroInv').checked; cfg.mexidinhas = $('iMexe').checked; cfg.vontades = $('iVont').checked;
  cfg.autonomo = $('iAuton').checked; cfg.carenteMin = +$('iCar').value; cfg.rotina = $('iRot').checked;
  cfg.caminha = $('iCam2').checked; cfg.corCaminha = $('iCorC').value; cfg.batCaminha = +$('iBatC').value;
  leBebeCfg();
  cfg.guarda = $('iGuarda').checked; cfg.fotoSorriso = $('iSorri').checked; cfg.danca = $('iDanca').checked;
  cfg.horaDormir = deHhmm($('iDorme').value, cfg.horaDormir); cfg.horaAcordar = deHhmm($('iAcorda').value, cfg.horaAcordar); cfg.cidade = $('iCidade').value.trim(); cfg.despertar = $('iDesp').checked;
  if (cfg.filtroRuido !== $('iFiltro').checked || cfg.eco !== $('iEco').checked) { cfg.filtroRuido = $('iFiltro').checked; cfg.eco = $('iEco').checked; balao('Feche e abra o app para mudar o microfone'); }
  if (cfg.vozNativa !== $('iVozN').checked) { cfg.vozNativa = $('iVozN').checked; audioSaida.config(audioSaida.sr); }
  salvaOlhosCfg();
  salvaCfg(); avisaTanqueCamWeb();
}
// salva sozinho a cada mudanca (sem botao "Salvar"); campos de senha, Wi-Fi, Tuya e IDs tem botao proprio
$('sCfg').addEventListener('change', e => { if (e.target.matches('input,select') && !/^(wfS|wfP|tuId|tuSec|tuReg|iMac|iUuid|psMac|bebeFotos|memRestaura|spBusca)$/.test(e.target.id)) salvaAjustes(); });
$('cfgTeste').onclick = async () => {
  cfg.tq = $('iTq').value.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '') || cfg.tq;
  try { log('tanque:', await estadoTanque()); mudaEmocao('feliz'); } catch (e) { log('tanque não respondeu:', String(e.message || e), JSON.parse(NV.rede())); }
};
const hhmm = h => String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.round((h % 1) * 60)).padStart(2, '0');
const deHhmm = (t, padrao) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] + m[2] / 60 : padrao; };
$('iBatC').oninput = () => { $('vBatC').textContent = $('iBatC').value + '%'; };
$('iCar').oninput = () => { $('vCar').textContent = $('iCar').value + ' min'; };
// ---- modo bebe (ajustes)
function mostraBebeVal() { $('vBebeMin').textContent = $('iBebeMin').value + ' min'; $('vBebeDist').textContent = $('iBebeDist').value + ' cm'; $('vBebeVol').textContent = $('iBebeVol').value + '%'; }
['iBebeMin', 'iBebeDist', 'iBebeVol'].forEach(i => { $(i).oninput = mostraBebeVal; });
function leBebeCfg() { cfg.bebeNome = $('iBebeNome').value.trim(); cfg.bebeMin = +$('iBebeMin').value; cfg.bebeDist = +$('iBebeDist').value; cfg.bebeVolume = +$('iBebeVol').value; cfg.bebeMexe = $('iBebeMexe').checked; cfg.bebeCabeca = $('iBebeCab').checked; }
async function listaFotosBebe() {
  const el = $('bebeLista'); if (!window.bebe) return; el.innerHTML = '';
  const l = await bebe.lista().catch(() => []);
  if (!l.length) { el.innerHTML = '<small>Nenhuma foto ainda.</small>'; return; }
  for (const f of l) {
    const d = document.createElement('div'); d.className = 'fotoB';
    const im = document.createElement('img'); im.src = f.dado;
    const i = document.createElement('input'); i.placeholder = 'nome (ex.: Papai)'; i.value = f.nome || ''; i.onchange = () => bebe.renomeia(f.id, i.value.trim());
    const b = document.createElement('button'); b.textContent = '🗑'; b.onclick = async () => { if (!b.dataset.ok) { b.dataset.ok = 1; b.textContent = 'Apagar?'; return; } await bebe.apaga(f.id); listaFotosBebe(); };
    d.append(im, i, b); el.appendChild(d);
  }
}
$('bebeFotos').onchange = async e => { const a = Array.from(e.target.files || []); if (!a.length) return; $('bebeLista').textContent = 'Guardando fotos…'; await bebe.adicionaFotos(a); e.target.value = ''; listaFotosBebe(); };
$('bebeRosto').onclick = async () => {
  leBebeCfg(); salvaCfg();
  if (!cfg.bebeNome) { balao('Escreva o nome dela primeiro'); return; }
  $('bebeRosto').textContent = 'Olhando… segure ela na frente da câmera';
  try { const n = await visao.aprende(cfg.bebeNome); $('bebeRosto').textContent = 'Aprendi o rosto da ' + cfg.bebeNome + '! (' + n + ' fotos)'; listaPessoas(); }
  catch (e) { $('bebeRosto').textContent = 'Não deu: ' + (e.message || e); }
  setTimeout(() => { $('bebeRosto').textContent = 'Aprender o rosto dela'; }, 5000);
};
function listaPessoas() {
  const el = $('pesLista'); if (!el) return; el.innerHTML = '';
  const l = window.visao ? visao.conhecidos() : [];
  if (!l.length) { el.textContent = 'Ainda não conhece ninguém. Diga "eu sou o (seu nome)" na frente da câmera.'; return; }
  for (const n of l) {
    const d = document.createElement('div'); d.className = 'wfr';
    const a = document.createElement('span'); a.textContent = '🙂 ' + n;
    const b = document.createElement('button'); b.textContent = 'Esquecer'; b.style.cssText = 'flex:none;min-width:0;padding:4px 10px';
    b.onclick = () => { if (!b.dataset.ok) { b.dataset.ok = 1; b.textContent = 'Toque de novo'; return; } visao.esquece(n); listaPessoas(); };
    d.append(a, b); el.appendChild(d);
  }
}
// ---- Wi-Fi do tanque (rede de casa)
async function wfVer() {
  const el = $('wfSt');
  try {
    const j = await tankGet('/wifi/st');
    if (!j || typeof j !== 'object') throw new Error('sem resposta');
    el.innerHTML = j.ok ? 'Tanque (' + (j.fw || '') + ') conectado em <b></b><br>IP na rede de casa: <b>' + j.ip + '</b> · sinal ' + j.rssi + ' dBm'
      : j.salvo ? (j.tentando ? 'Conectando em <b></b>…' : 'Sem conexão com <b></b> (senha errada ou longe do roteador?)') : 'Nenhuma rede de casa guardada no tanque.';
    const b = el.querySelector('b'); if (b) b.textContent = j.salvo;
    if (j.salvo && !$('wfS').value) $('wfS').value = j.salvo;
    return j;
  } catch (e) {
    el.textContent = 'O tanque não respondeu em ' + cfg.tq + '. Se ele está com o programa antigo (v4), grave o v5. Se está ligado, toque em "Achar tanque".';
    return null;
  }
}
$('wfVer').onclick = wfVer;
$('wfAcha').onclick = async () => { $('wfSt').textContent = 'Procurando o tanque…'; const j = await achaTanque(true); $('iTq').value = cfg.tq; if (j) wfVer(); else $('wfSt').textContent = 'Não achei o tanque. Confira se o celular está na rede "Tanque" ou no mesmo Wi-Fi que ele.'; };
$('wfBusca').onclick = async () => {
  const L = $('wfLista'); L.textContent = 'Procurando redes (o tanque pode piscar a conexão)…';
  try {
    await tankGet('/wifi/scan?nova=1');
    let j = null;
    for (let i = 0; i < 12; i++) { await espera(1200); try { j = await tankGet('/wifi/scan'); } catch (e) { j = null; } if (j && j.redes) break; }
    if (!j || !j.redes) throw new Error('sem lista');
    L.innerHTML = '';
    j.redes.sort((a, b) => b.r - a.r).forEach(n => {
      const d = document.createElement('div'); d.className = 'wfr';
      const a = document.createElement('span'); a.textContent = n.s;
      const b = document.createElement('small'); b.textContent = (n.a ? '🔒 ' : '') + (n.r > -60 ? 'forte' : n.r > -75 ? 'bom' : 'fraco');
      d.append(a, b);
      d.onclick = () => { $('wfS').value = n.s; L.querySelectorAll('.wfr').forEach(x => x.classList.remove('esc')); d.classList.add('esc'); $('wfP').focus(); };
      L.appendChild(d);
    });
    if (!j.redes.length) L.textContent = 'Nenhuma rede encontrada.';
  } catch (e) { L.textContent = 'Não consegui a lista de redes do tanque (precisa do programa v5).'; }
};
$('wfLiga').onclick = async () => {
  const s = $('wfS').value.trim(); if (!s) { $('wfSt').textContent = 'Escolha a rede de casa.'; return; }
  try {
    await tankGet('/wifi/set?s=' + encodeURIComponent(s) + '&p=' + encodeURIComponent($('wfP').value));
    $('wfSt').textContent = 'Tanque conectando em ' + s + '…';
    for (let i = 0; i < 10; i++) { await espera(2500); const j = await wfVer(); if (j && j.ok) { $('wfSt').append(' Pronto! Agora ligue o celular no Wi-Fi "' + s + '": o app acha o tanque sozinho.'); log('tanque na rede de casa', s, j.ip); return; } if (j && !j.tentando && i > 3) break; }
  } catch (e) { $('wfSt').textContent = 'O tanque não respondeu. ' + String(e.message || e); }
};
$('wfEsquece').onclick = async () => {
  if (!$('wfEsquece').dataset.ok) { $('wfEsquece').dataset.ok = 1; $('wfEsquece').textContent = 'Toque de novo para esquecer'; setTimeout(() => { delete $('wfEsquece').dataset.ok; $('wfEsquece').textContent = 'Esquecer'; }, 4000); return; }
  delete $('wfEsquece').dataset.ok; $('wfEsquece').textContent = 'Esquecer';
  try { await tankGet('/wifi/set?s=&p='); $('wfS').value = ''; $('wfP').value = ''; wfVer(); } catch (e) { $('wfSt').textContent = 'O tanque não respondeu.'; }
};
async function psVer() {
  try {
    const j = await tankGet('/ps3');
    let t;
    if (j.cam === undefined) t = 'Programa antigo no tanque: grave o programa novo (v5 com ESP32-CAM).';
    else if (!j.cam) t = 'ESP32-CAM não encontrado (confira os fios: IO14 do CAM no pino 16, GND com GND, 5V). O tanque funciona normal sem ele.';
    else t = (j.ligado ? 'Controle conectado ✅' : 'ESP32-CAM ok, aperte o PS do controle') + ' · endereço ' + j.mac;
    $('psSt').textContent = t; if (!$('psMac').value && j.mac) $('psMac').value = j.mac;
  }
  catch (e) { $('psSt').textContent = 'O tanque não respondeu.'; }
}
$('psManda').onclick = async () => {
  const m = $('psMac').value.trim().toLowerCase();
  if (!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(m)) { $('psSt').textContent = 'Endereço inválido: use o formato 1a:2b:3c:01:01:10'; return; }
  try { await tankGet('/ps3?mac=' + m); $('psSt').textContent = 'ESP32-CAM reiniciando com ' + m + '… aperte o botão PS do controle.'; setTimeout(psVer, 6000); }
  catch (e) { $('psSt').textContent = 'Não deu: o ESP32-CAM precisa estar ligado e com o fio do pino 17 do tanque no IO15 dele.'; }
};
$('cfgAtiva').onclick = () => { wsUrl = ''; fechaCfg(); comeca(); };
let novoIdConfirma = 0;
$('cfgNovoId').onclick = () => {
  if (Date.now() - novoIdConfirma > 4000) { novoIdConfirma = Date.now(); $('cfgNovoId').textContent = 'Tem certeza? Toque de novo'; setTimeout(() => { $('cfgNovoId').textContent = 'Novo ID de dispositivo'; }, 4000); return; }
  novoIdConfirma = 0; ids = JSON.parse(NV.novoId()); wsUrl = ''; guardaConexao();
  $('iMac').value = ids.mac; $('iUuid').value = ids.uuid; $('cfgNovoId').textContent = 'Novo ID de dispositivo';
  $('idTxt').textContent = 'Novo ID criado: vai pedir ativação de novo no xiaozhi.me';
};
$('cfgCopiaId').onclick = () => {
  const t = 'ID: ' + ids.mac + '\nClient-Id: ' + ids.uuid;
  if (NV.copia) NV.copia(t); else if (navigator.clipboard) navigator.clipboard.writeText(t);
  $('cfgCopiaId').textContent = '✅ Copiado!'; setTimeout(() => { $('cfgCopiaId').textContent = '📋 Copiar ID'; }, 2000);
};
$('cfgUsaId').onclick = () => {
  const mac = $('iMac').value.trim().toLowerCase(), uuid = $('iUuid').value.trim();
  if (mac === ids.mac && uuid === ids.uuid) { $('idTxt').textContent = 'Esse já é o ID em uso.'; return; }
  const r = NV.usaId ? NV.usaId(mac, uuid) : '';
  if (!r) { $('idTxt').textContent = 'ID inválido. O formato é 12:34:56:78:9a:bc e o Client-Id é aquele código longo.'; return; }
  ids = JSON.parse(r); wsUrl = ''; guardaConexao();
  $('idTxt').textContent = 'Pronto! Usando o ID ' + ids.mac + '. Se ele já estava ativado, conecta sem pedir código.';
  ws.fecha(); vaiPara('parado'); usuarioParou = false; tentativas = 0; setTimeout(comeca, 800);
};
$('atCancela').onclick = cancelaAtivacao;
// ---- ajustes dos olhos (mudam na hora, para ver o efeito)
const CORES_OLHO = ['#38BDF8', '#2563EB', '#22D3EE', '#2DD4BF', '#34D399', '#A78BFA', '#F472B6', '#F8FAFC'];
function carregaOlhosCfg() {
  $('iCoresEmo').checked = cfg.coresEmo; $('iCurvaInv').checked = cfg.curvaInv; $('iIaOlhos').checked = cfg.iaOlhos; $('iTqCurioso').checked = cfg.tanqueCurioso; $('iSegRosto').checked = cfg.seguirRosto; $('iCamAbre').checked = cfg.camLiga;
  for (const [id, k, suf] of [['iTam', 'olhoTam', '%'], ['iPisca', 'piscaSeg', ' s'], ['iCurio', 'curiosidade', '%'], ['iAlc', 'alcance', '%']]) {
    $(id).value = cfg[k]; $(id).nextElementSibling.textContent = cfg[k] + suf;
  }
  document.querySelectorAll('#cores button').forEach(b => b.classList.toggle('esc', b.dataset.c === cfg.olhoCor));
}
function salvaOlhosCfg() {
  cfg.curvaInv = $('iCurvaInv').checked; cfg.tanqueCurioso = $('iTqCurioso').checked;
  if (cfg.iaOlhos !== $('iIaOlhos').checked) { cfg.iaOlhos = $('iIaOlhos').checked; wsUrl && ws.aberto && (ws.fecha(), vaiPara('parado'), agendaReconexao()); }   // reconecta para o XiaoZhi ver a lista nova
  cfg.coresEmo = $('iCoresEmo').checked; cfg.seguirRosto = $('iSegRosto').checked;
  if ($('iCamAbre').checked !== cfg.camLiga) { cfg.camLiga = $('iCamAbre').checked; if (window.visao) { (cfg.camLiga ? visao.liga() : Promise.resolve(visao.desliga())).then(atualizaBotoesCam); } }
}
$('cores').innerHTML = CORES_OLHO.map(c => `<button data-c="${c}" style="background:${c}" aria-label="cor ${c}"></button>`).join('');
$('cores').onclick = e => { const c = e.target.dataset && e.target.dataset.c; if (!c) return; cfg.olhoCor = c; salvaCfg(); carregaOlhosCfg(); };
for (const [id, k, suf] of [['iTam', 'olhoTam', '%'], ['iPisca', 'piscaSeg', ' s'], ['iCurio', 'curiosidade', '%'], ['iAlc', 'alcance', '%']]) {
  $(id).oninput = () => { cfg[k] = +$(id).value; $(id).nextElementSibling.textContent = cfg[k] + suf; salvaCfg(); rosto.proxCuriosa = 0; };
}
$('iCoresEmo').onchange = () => { cfg.coresEmo = $('iCoresEmo').checked; salvaCfg(); };
$('olhosPadrao').onclick = () => { Object.assign(cfg, { olhoCor: '#38BDF8', coresEmo: false, olhoTam: 100, piscaSeg: 4, curiosidade: 80, alcance: 80, seguirRosto: true }); salvaCfg(); carregaOlhosCfg(); };
$('cfgCopia').onclick = () => {
  let rede = ''; try { rede = NV.rede(); } catch (e) {}
  const txt = 'Tanque XiaoZhi ' + VERSAO + ' · ID ' + ids.mac + '\nRedes: ' + rede + '\n\n' + linhas.join('\n');
  if (NV.copia) NV.copia(txt); else if (navigator.clipboard) navigator.clipboard.writeText(txt);
  $('cfgCopia').textContent = '✅ Copiado!'; setTimeout(() => { $('cfgCopia').textContent = '📋 Copiar registro'; }, 2000);
};
$('iDist').oninput = () => { $('vDist').textContent = $('iDist').value + ' cm'; };
$('iVel').oninput = () => { $('vVel').textContent = $('iVel').value + '%'; };

async function testaTanque() { try { await tankGet('/rs'); } catch (e) { } }
// le o tanque 4x por segundo (rota /rs: so leitura, nao mexe nos motores nem no homem-morto).
// ox/ov = para onde o proprio firmware acha que os olhos devem olhar pelo movimento dos motores.
const tqOlhar = { x: 0, v: 0, ate: 0 };
let ultEmoTq = -1, tqUlt = null;
const EMO_DO_TANQUE = ['normal', 'feliz', 'triste', 'surpresa', 'bravo', 'sono', 'amor', 'assustado', 'rindo', 'piscadinha', 'cansado'];
// ---- controle de PS3 ligado no tanque: os botoes do celular chegam como eventos em /rs
let padSeq = null, padLig = null;
const NOME_MODO_TQ = ['manual', 'explorar', 'siga', 'vai e volta', 'radar', 'fuja', 'brincar'];
// ---- camera do carrinho no navegador do PC (o app serve http://IP-DO-CELULAR:8080)
setInterval(() => {
  if (!NV.camQuer) return;
  const lig = !!(window.visao && visao.ligada);
  if (NV.camQuer(lig) > 0 && lig) { const f = visao.foto(480, 0.6); if (f) NV.camQuadro(f); }
}, 150);
function enderecoControle() { const u = NV.camEndereco ? NV.camEndereco() : ''; return u ? u + '/controle' : ''; }
function mostraCamPc() { const el = $('camPc'); if (el && NV.camEndereco) { const u = NV.camEndereco(); el.innerHTML = u ? '🕹️ Controle: <b>' + u + '/controle</b><br>👀 Câmera e avisos: <b>' + u + '</b>' : 'O celular não está em nenhum Wi-Fi'; } }
window.enderecoControle = enderecoControle;
// o controle pela rede (outro celular) fala com o tanque passando por este app
function avisaTanqueCamWeb() { try { NV.camTanque && NV.camTanque(cfg.tq); } catch (e) { } }
avisaTanqueCamWeb(); setInterval(avisaTanqueCamWeb, 10000);
// alguem esta dirigindo pelo controle (aqui ou em outro celular): o amiguinho nao mexe o tanque sozinho
let controleAte = 0;
window.controleUsado = c => { controleAte = Date.now() + 3000; if (c) olhaComando(c); if (window.visao && visao.seguindo) { visao.para(); atualizaBotoesCam(); } if (window.autonomia && autonomia.modo === 'explora') autonomia.explora(false); };
window.dirigindo = () => Date.now() < controleAte;
mostraCamPc(); setInterval(mostraCamPc, 5000);
let camLig = null;
function indicadorPs(j) {   // ESP32-CAM ligou/desligou: so avisa falando (a tela dos olhos fica limpa)
  if (j.cam === undefined) return;
  if (camLig !== !!j.cam) {
    if (camLig !== null || j.cam) {
      const t = j.cam ? 'ESP32-CAM conectado! Agora dá pra usar o controle.' : 'O ESP32-CAM desconectou. Confere os fios?';
      if (!(window.bebe && bebe.ativo)) { reage(j.cam ? 'feliz' : 'surpresa', 1500, false); falaX(t, { balao: false }); }
    }
    camLig = !!j.cam;
  }
}
function controlePad(j) {
  indicadorPs(j);
  if (padLig !== !!j.pad) { chip('cPad', j.pad ? 'ok' : '', j.pad ? 'Controle PS3' : 'Controle PS3 desligado');
    if (padLig !== null || j.pad) { if (j.pad && !(window.bebe && bebe.ativo)) { reage('feliz', 1500, false); falaX('Controle conectado! Bora brincar!', { balao: false }); } } padLig = !!j.pad; }
  if (padSeq === null) { padSeq = j.pe; return; }
  const novos = (j.pe - padSeq + 65536) % 65536; padSeq = j.pe;
  if (!novos) return;
  const ev = String(j.pk || '').split(',').filter(Boolean).slice(-Math.min(novos, 6));
  for (const e of ev) botaoPad(e);
}
// ---- velocidade dos movimentos do amiguinho (R1 sobe, R2 desce; fica salva). O controle da tela nao muda.
let padVelUlt = null, trimUlt = null;
setTimeout(function pegaTrim() { tankGet('/cfg').then(c => { if (c && c.trim !== undefined) trimUlt = c.trim; }).catch(() => setTimeout(pegaTrim, 5000)); }, 3000);
let velMostrouT = 0;
function mudaVelocidade(d, valor) {   // a placa guarda a velocidade; aqui so mostra e fala
  if (!valor) {   // pela voz: pede para a placa, que responde com a velocidade nova
    tankGet('/vel?d=' + d).then(r => { if (r && r.vel) mudaVelocidade(null, r.vel); else falaX('Preciso atualizar a placa do tanque para mudar a velocidade.'); })
      .catch(() => falaX('Não consegui falar com o tanque.'));
    return;
  }
  if (valor === cfg.vel && Date.now() - velMostrouT < 4000) return;   // o mesmo aviso chega pela resposta e pelo evento da placa
  velMostrouT = Date.now();
  cfg.vel = Math.max(20, Math.min(100, valor)); salvaCfg();
  balao('Velocidade ' + cfg.vel + '% ' + (cfg.vel >= 80 ? '🚀' : cfg.vel >= 50 ? '🚗' : '🐢'));
  falaX('Velocidade ' + cfg.vel + ' por cento', { balao: false });
}
function ouvirAgora() {   // L1: para o que esta fazendo e comeca a ouvir
  pararTudo('L1 do controle', true);
  if (window.autonomia && autonomia.jogo) autonomia.joga('parar');
  audioSaida.inicia();
  if (estado === 'parado') { usuarioParou = false; tentativas = 0; if (pet.dormindo) pet.acorda(false); comeca(); }
  else if (estado === 'falando') { msg({ type: 'abort', reason: 'wake_word_detected' }); audioSaida.para(); comecaOuvir(); }
  else if (estado === 'ouvindo') { som('oi'); }
  reage('curioso', 1500, false);
}
function botaoPad(e) {
  log('controle:', e);
  if (window.autonomia && autonomia.botaoPad && autonomia.botaoPad(e)) return;   // no jogo, os botoes viram escolhas
  if (e === 'bebe') { menuFaz('bebe'); return; }
  if (window.bebe && bebe.ativo) return;
  if (e === 'tonto') {
    reage('tonto', 3000, false); som('tonto'); balao(sorteia(['Tô tonto! 😵‍💫', 'Tudo girando… 🌀', 'Uôôô, para de girar!']), 3000);
    puxaConversa('(Te sacudiram e giraram demais com o controle de videogame e você ficou tonto. Diga que está tonto de um jeito engraçado, numa frase curta.)', true) || falaX('Tô tonto!', { balao: false, soGuardada: true });
    return;
  }
  if (e === 'bravo') {
    reage('bravo', 3000, false); som('bravo'); balao(sorteia(['Ei! Para de me controlar! 😠', 'Chega de vai e volta! 😤', 'Assim eu fico enjoado! 😡']), 3000);
    puxaConversa('(Estão te fazendo ir pra frente e pra trás sem parar com o controle de videogame. Fique bravo, de um jeito engraçado, e peça para pararem de te controlar, numa frase curta.)', true) || falaX('Ei! Para de me controlar!', { balao: false, soGuardada: true });
    pet.ganha('alegria', -3);
    return;
  }
  if (e === 'falar') micToca();
  else if (e === 'parar') { pararTudo('L2 do controle', false, { bebe: true }); reage('surpresa', 1200, false); balao('PAREI ✋'); }   // a placa ja parou na hora
  else if (e === 'ouvir') ouvirAgora();
  else if (e === 'aprova') { if (window.aprende) aprende.nota(+1, 'seta direita'); }
  else if (e === 'reprova') { if (window.aprende) { if (aprende.dancando()) aprende.paraDanca(); aprende.nota(-1, 'seta esquerda'); } }
  else if (e.startsWith('vel:')) mudaVelocidade(null, +e.slice(4));   // R1/R2: a placa manda a velocidade nova
  else if (e.startsWith('trim:')) {  // a placa manda trim:N para L2 (N desce) e R2 (N sobe); o app desfaz o ajuste
    const v = +e.slice(5), antes = trimUlt;
    if (antes !== null && v !== antes) tankGet('/set?k=trim&v=' + antes).catch(() => {});
    const l2 = antes === null ? true : v <= antes;
    if (l2) { pararTudo('L2 do controle'); reage('surpresa', 1200, false); balao('PAREI ✋'); }
    else mudaVelocidade(-10);
  }
  else if (e === 'buzina') { const c = sorteia(['rindo', 'surpresa', 'piscadinha', 'tonto', 'bravo', 'amor']); reage(c, 1600, false); som(sorteia(['risada', 'feliz', 'oi', 'tonto'])); balao(sorteia(['Bi bi! 🚗', 'Fom fom! 📯', 'Sai da frente! 😆', 'Tô passando!'])); }
  else if (e === 'foto') { if (window.autonomia) FERRAMENTAS.find(f => f.name === 'self.camera.guardar_foto').run({}).then(r => balao(/guardada/.test(r) ? 'Foto guardada! 📸' : r)).catch(er => balao(String(er.message || er))); }
  else if (e === 'camera') menuFaz('camera');
  else if (e === 'segue') menuFaz('segue');
  else if (e === 'careta') { const c = sorteia(['rindo', 'surpresa', 'piscadinha', 'tonto', 'bravo', 'amor', 'curioso']); reage(c, 2000, false); som(c === 'tonto' ? 'tonto' : c === 'bravo' ? 'bravo' : 'oi'); }
  else if (e.startsWith('modo:')) { const m = +e.slice(5); balao('Modo ' + (NOME_MODO_TQ[m] || m) + ' 🤖'); if (m) mantemVivo(); else paraVivo(); }
}
async function lerTanque() {
  let prox = 250;
  try {
    const j = await tankGet('/rs');
    if (j && j.vel > 0 && j.vel !== cfg.vel) { cfg.vel = j.vel; salvaCfg(); }   // velocidade do R1/R2 guardada na placa
    if (j && typeof j === 'object') {
      if (Math.abs(j.ox) > 0.2 || j.ov > 0.4) {                  // virando ou de re
        const lado = cfg.curvaInv ? 1 : -1;                        // direita do robo = esquerda da tela (tela virada pra frente)
        tqOlhar.x = Math.max(-1, Math.min(1, lado * j.ox * 1.25)); tqOlhar.v = Math.min(1, j.ov) * 0.7; tqOlhar.ate = Date.now() + 500;
      }
      // no modo automatico, mostra as reacoes do proprio tanque (susto com obstaculo etc.)
      ultEmoTq = j.e; tqUlt = j;
      window.mapa && mapa.doTanque && mapa.doTanque(j);   // giroscopio do tanque (se tiver)
      if (j.s && j.d > 0) {   // algo apareceu de repente bem perto: leva um susto
        if (j.d < 12 && lerTanque.dAnt > 30 && Date.now() - (lerTanque.susto || 0) > 8000 && !(window.bebe && bebe.ativo)) { lerTanque.susto = Date.now(); reage('assustado', 1500, false); som('tonto'); }
        lerTanque.dAnt = j.d;
      }
      if (j.pe !== undefined) controlePad(j);
    }
  } catch (e) {
    prox = 5000;
    if (cfg.achaTq && Date.now() - ultAcha > 15000 && (await achaTanque())) prox = 300;   // mudou de rede? procura o tanque
  }
  setTimeout(lerTanque, prox);
}
lerTanque();
chip('cXz', '', 'XiaoZhi');
if (cfg.autoConecta && !pet.dormindo) setTimeout(() => { if (estado === 'parado') comeca(); }, 1500);
requestAnimationFrame(desenha);
log('app pronto. ID', ids.mac);
