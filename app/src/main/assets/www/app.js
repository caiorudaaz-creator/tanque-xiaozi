'use strict';
// Tanque Amiguinho + XiaoZhi
// O celular conversa por voz com o servidor XiaoZhi (protocolo WebSocket do xiaozhi-esp32)
// e se apresenta como um "dispositivo" com ferramentas MCP. Quando a IA chama uma ferramenta
// (andar, virar, mudar o rosto...), o app manda o comando HTTP para o ESP32 do tanque.

const $ = id => document.getElementById(id);
const VERSAO = '1.0.2';
const OTA_PADRAO = 'https://api.tenclass.com/xiaozhi/ota/';

// ---------------------------------------------------------------- ponte com o Android
// No APK existe window.Android (codigo Java). No teste do PC usamos um substituto.
const NV = window.Android || window.__mockAndroid;
const N = window.N = { http: {}, tank: {}, seq: 1 };
N.onHttp = (id, status, body) => { const f = N.http[id]; delete N.http[id]; if (f) f({ status, body }); };
N.onTank = (id, status, body) => { const f = N.tank[id]; delete N.tank[id]; if (f) f({ status, body }); };
N.onWs = (tipo, dado) => ws.evento(tipo, dado);
N.onVolta = () => { if ($('sCfg').classList.contains('vis')) fechaCfg(); else if ($('sAt').classList.contains('vis')) cancelaAtivacao(); };

function httpNet(method, url, headers, body) {
  return new Promise(res => { const id = N.seq++; N.http[id] = res; NV.http(id, method, url, JSON.stringify(headers || {}), body || ''); });
}
function tankGet(caminho) {
  return new Promise(res => {
    const id = N.seq++; N.tank[id] = res;
    NV.tank(id, 'http://' + cfg.tq + caminho);
  }).then(r => {
    marcaTanque(r.status === 200);
    if (r.status !== 200) throw new Error('tanque nao respondeu (' + r.status + ')');
    try { return JSON.parse(r.body); } catch (e) { return r.body; }
  });
}

// ---------------------------------------------------------------- ajustes
const cfg = Object.assign({ tq: '192.168.4.1', ota: OTA_PADRAO, wake: 'Olá', cont: true }, JSON.parse(localStorage.getItem('cfg') || '{}'));
function salvaCfg() { localStorage.setItem('cfg', JSON.stringify(cfg)); }
let ids = JSON.parse(NV.ids());   // {mac, uuid} gerados uma vez e guardados no celular

const linhas = [];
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
const EMOCOES = {
  // nome: [olho alto (0..1), sobrancelha (-1 brava, +1 triste), boca (-1 triste .. +1 sorriso), cor, numero da expressao no tanque]
  normal:    [1.0,  0,    0.25, '#2DD4BF', 0],
  feliz:     [0.85, 0,    0.9,  '#34D399', 1],
  triste:    [0.8,  1,   -0.7,  '#60A5FA', 2],
  surpresa:  [1.25, 0,    0,    '#FBBF24', 3],
  bravo:     [0.7, -1,   -0.5,  '#F87171', 4],
  sono:      [0.2,  0,    0,    '#A78BFA', 5],
  amor:      [1.0,  0,    0.8,  '#F472B6', 6],
  assustado: [1.3,  0.7, -0.3,  '#FCD34D', 7],
  rindo:     [0.35, 0,    1,    '#34D399', 8],
  piscadinha:[1.0,  0,    0.7,  '#2DD4BF', 9],
  cansado:   [0.45, 0.5, -0.2,  '#94A3B8', 10],
};
// emocoes que o XiaoZhi manda na mensagem "llm" -> emocao do rosto
const DE_XIAOZHI = {
  neutral: 'normal', happy: 'feliz', laughing: 'rindo', funny: 'rindo', sad: 'triste', angry: 'bravo',
  crying: 'triste', loving: 'amor', embarrassed: 'assustado', surprised: 'surpresa', shocked: 'surpresa',
  thinking: 'normal', winking: 'piscadinha', cool: 'piscadinha', relaxed: 'feliz', delicious: 'feliz',
  kissy: 'amor', confident: 'feliz', sleepy: 'sono', silly: 'rindo', confused: 'surpresa',
};
const rosto = { emo: 'normal', alvo: EMOCOES.normal.slice(), atual: EMOCOES.normal.slice(), boca: 0, pisca: 0, proxPisca: 0, olhar: 0, alvoOlhar: 0 };
let emoTanqueEnviada = -2, emoTanqueT = 0;
function mudaEmocao(nome, mandaTanque = true) {
  if (!EMOCOES[nome]) nome = 'normal';
  rosto.emo = nome; rosto.alvo = EMOCOES[nome].slice();
  const v = EMOCOES[nome][4];
  if (mandaTanque && (v !== emoTanqueEnviada || Date.now() - emoTanqueT > 8000)) {
    emoTanqueEnviada = v; emoTanqueT = Date.now();
    tankGet('/emo?v=' + v).catch(() => {});
  }
}
const cv = $('face'), g = cv.getContext('2d');
function ajustaTela() { const d = window.devicePixelRatio || 1; cv.width = innerWidth * d; cv.height = innerHeight * d; g.setTransform(d, 0, 0, d, 0, 0); }
addEventListener('resize', ajustaTela); ajustaTela();
function cor(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
function desenha(t) {
  const W = innerWidth, H = innerHeight, A = rosto.atual, B = rosto.alvo;
  for (let i = 0; i < 3; i++) A[i] += (B[i] - A[i]) * 0.15;
  A[3] = B[3];
  if (t > rosto.proxPisca) { rosto.pisca = 1; rosto.proxPisca = t + 2500 + Math.random() * 3500; }
  rosto.pisca = Math.max(0, rosto.pisca - 0.12);
  if (Math.random() < 0.004) rosto.alvoOlhar = (Math.random() - 0.5) * 0.6;
  rosto.olhar += (rosto.alvoOlhar - rosto.olhar) * 0.05;
  const nivel = audioSaida.nivel();
  rosto.boca += (nivel - rosto.boca) * 0.4;

  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const s = Math.min(W, H * 0.9), cx = W / 2, cy = H * 0.42, c = A[3];
  const ow = s * 0.2, oh0 = s * 0.26 * A[0];
  const fechado = Math.abs(rosto.pisca - 0.5) < 0.5 ? (1 - Math.abs(rosto.pisca * 2 - 1)) : 0;
  g.shadowColor = cor(c, 0.7); g.shadowBlur = s * 0.05; g.fillStyle = c; g.strokeStyle = c; g.lineCap = 'round';
  for (const lado of [-1, 1]) {
    const ex = cx + lado * s * 0.22 + rosto.olhar * s * 0.08, ey = cy;
    let oh = Math.max(s * 0.02, oh0 * (1 - fechado));
    if (rosto.emo === 'piscadinha' && lado === 1) oh = s * 0.02;
    if (rosto.emo === 'rindo' || rosto.emo === 'feliz' && A[0] < 0.9) {
      // olhos em arco ^ ^
      g.lineWidth = s * 0.045; g.beginPath(); g.arc(ex, ey + ow * 0.3, ow * 0.55, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
    } else if (rosto.emo === 'amor') {
      coracao(ex, ey, ow * 0.62);
    } else {
      rr(ex - ow / 2, ey - oh / 2, ow, oh, Math.min(ow, oh) * 0.45); g.fill();
    }
    // sobrancelha
    const sb = A[1];
    if (Math.abs(sb) > 0.15) {
      g.lineWidth = s * 0.03; g.beginPath();
      const y0 = ey - oh0 / 2 - s * 0.06;
      g.moveTo(ex - lado * ow * 0.6, y0 + (sb < 0 ? -1 : 1) * sb * s * 0.04 * (sb < 0 ? -1 : 1) - (sb > 0 ? sb * s * 0.04 : 0));
      g.lineTo(ex + lado * ow * 0.6, y0 + (sb < 0 ? sb * -s * 0.05 : 0) + (sb > 0 ? sb * s * 0.0 : 0));
      g.stroke();
    }
  }
  // boca: curva conforme a emocao, abre com a voz
  const mw = s * 0.26, my = cy + s * 0.3, cur = A[2] * s * 0.07, abre = Math.min(1, rosto.boca * 3) * s * 0.12;
  g.lineWidth = s * 0.03; g.beginPath();
  g.moveTo(cx - mw / 2, my); g.quadraticCurveTo(cx, my + cur * 2, cx + mw / 2, my);
  if (abre > s * 0.01) { g.quadraticCurveTo(cx, my + cur * 2 + abre * 2, cx - mw / 2, my); g.fillStyle = cor(c, 0.85); g.fill(); }
  g.stroke();
  g.shadowBlur = 0;
  // indicador de escuta: anel suave embaixo
  if (estado === 'ouvindo') { g.fillStyle = cor('#2DD4BF', 0.25 + micNivel * 2); g.beginPath(); g.arc(cx, H - 60, 6 + micNivel * 120, 0, 7); g.fill(); }
  requestAnimationFrame(desenha);
}
function rr(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function coracao(x, y, r) { g.beginPath(); g.moveTo(x, y + r * 0.9); g.bezierCurveTo(x - r * 1.6, y - r * 0.2, x - r * 0.6, y - r * 1.3, x, y - r * 0.4); g.bezierCurveTo(x + r * 0.6, y - r * 1.3, x + r * 1.6, y - r * 0.2, x, y + r * 0.9); g.fill(); }

// ---------------------------------------------------------------- audio de saida (voz do XiaoZhi)
const audioSaida = {
  ctx: null, dec: null, sr: 24000, prox: 0, ts: 0, an: null, buf: null, fontes: new Set(), pendentes: 0,
  inicia() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.ganho = this.ctx.createGain(); this.an = this.ctx.createAnalyser(); this.an.fftSize = 512;
      this.ganho.connect(this.an); this.an.connect(this.ctx.destination);
      this.buf = new Float32Array(512);
    }
    this.ctx.resume();
  },
  config(sr) {
    this.sr = sr || 24000;
    if (this.dec) try { this.dec.close(); } catch (e) {}
    this.dec = new AudioDecoder({
      output: ad => this.toca(ad),
      error: e => log('erro no decodificador', String(e)),
    });
    this.dec.configure({ codec: 'opus', sampleRate: this.sr, numberOfChannels: 1 });
  },
  quadro(bytes) {
    if (!this.dec || this.dec.state !== 'configured') this.config(this.sr);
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
    if (this.prox < agora + 0.03) this.prox = agora + 0.08;   // pequena folga contra engasgos
    f.start(this.prox); this.prox += b.duration;
    this.fontes.add(f); f.onended = () => { this.fontes.delete(f); if (!this.fontes.size) aoTerminarFala(); };
  },
  para() {
    for (const f of this.fontes) try { f.onended = null; f.stop(); } catch (e) {}
    this.fontes.clear(); this.prox = 0;
    if (this.dec) try { this.dec.reset(); this.dec.configure({ codec: 'opus', sampleRate: this.sr, numberOfChannels: 1 }); } catch (e) {}
  },
  tocando() { return this.fontes.size > 0 || this.pendentes > 0; },
  nivel() {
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
    const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    try { NV.altoFalante && NV.altoFalante(); } catch (e) {}
    let ctx;
    try { ctx = new AudioContext({ sampleRate: 16000 }); } catch (e) { ctx = new AudioContext(); }
    await ctx.audioWorklet.addModule('mic-worklet.js');
    const src = ctx.createMediaStreamSource(st);
    const no = new AudioWorkletNode(ctx, 'mic16k');
    const mudo = ctx.createGain(); mudo.gain.value = 0;
    src.connect(no); no.connect(mudo); mudo.connect(ctx.destination);
    this.enc = new AudioEncoder({
      output: ch => {
        if (!this.envia) return;
        const b = new Uint8Array(ch.byteLength); ch.copyTo(b);
        ws.bin(b);
      },
      error: e => log('erro no codificador', String(e)),
    });
    this.enc.configure({ codec: 'opus', sampleRate: 16000, numberOfChannels: 1, bitrate: 24000, opus: { frameDuration: 60000, complexity: 5 } });
    no.port.onmessage = ev => {
      const pcm = ev.data;
      let m = 0; for (let i = 0; i < pcm.length; i += 8) m = Math.max(m, Math.abs(pcm[i]));
      micNivel = micNivel * 0.6 + m * 0.4;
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
      if (tipo === 'error' && !era) legenda('', 'Não consegui falar com o XiaoZhi. Veja se o 4G está ligado.');
      vaiPara('parado');
    }
  },
};

function vaiPara(e) {
  estado = e;
  const b = $('mic');
  b.className = e === 'ouvindo' ? 'on' : e === 'falando' ? 'fala' : '';
  b.textContent = { parado: 'Falar', conectando: '…', ouvindo: 'Ouvindo', falando: 'Falando' }[e];
  b.disabled = e === 'conectando';
  mic.envia = e === 'ouvindo';
  if (e === 'parado') { audioSaida.para(); mudaEmocao('normal', false); }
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

async function comeca() {
  vaiPara('conectando');
  try {
    if (!window.AudioEncoder || !window.AudioDecoder) throw new Error('Este celular não tem o codificador de áudio. Atualize o "Android System WebView" e o Chrome na Play Store.');
    audioSaida.inicia();
    await mic.inicia();
    if (!await configuraServidor(false)) { vaiPara('parado'); return; }
    const h = { 'Protocol-Version': '1', 'Device-Id': ids.mac, 'Client-Id': ids.uuid };
    if (wsToken) h.Authorization = wsToken.includes(' ') ? wsToken : 'Bearer ' + wsToken;
    log('conectando', wsUrl);
    ws.abre(wsUrl, h);
    clearTimeout(helloTimer);
    helloTimer = setTimeout(() => { if (estado === 'conectando') { log('sem resposta do servidor'); legenda('', 'O XiaoZhi não respondeu. Tente de novo.'); ws.fecha(); vaiPara('parado'); } }, 12000);
  } catch (e) {
    log('erro', String(e)); legenda('', String(e.message || e)); vaiPara('parado');
  }
}
function aoAbrir() {
  ws.texto(JSON.stringify({ type: 'hello', version: 1, features: { mcp: true }, transport: 'websocket',
    audio_params: { format: 'opus', sample_rate: 16000, channels: 1, frame_duration: 60 } }));
}
function comecaOuvir() {
  msg({ type: 'listen', state: 'start', mode: cfg.cont ? 'auto' : 'manual' });
  vaiPara('ouvindo');
}
function aoTerminarFala() {
  if (estado !== 'falando' || !falaAcabou) return;
  if (cfg.cont) comecaOuvir(); else { vaiPara('parado'); ws.fecha(); }
}
let falaAcabou = false;

function aoTexto(s) {
  let m; try { m = JSON.parse(s); } catch (e) { return; }
  switch (m.type) {
    case 'hello':
      clearTimeout(helloTimer);
      sessao = m.session_id || '';
      audioSaida.config((m.audio_params && m.audio_params.sample_rate) || 24000);
      log('conectado, sessão', sessao);
      chip('cXz', 'ok', 'XiaoZhi');
      if (cfg.wake) msg({ type: 'listen', state: 'detect', text: cfg.wake });
      comecaOuvir();
      break;
    case 'stt': legenda(m.text, ''); break;
    case 'llm': if (m.emotion) mudaEmocao(DE_XIAOZHI[m.emotion] || 'normal'); break;
    case 'tts':
      if (m.state === 'start') { falaAcabou = false; vaiPara('falando'); }
      else if (m.state === 'sentence_start' && m.text) legenda($('sub').querySelector('.eu') ? $('sub').querySelector('.eu').textContent : '', m.text);
      else if (m.state === 'stop') { falaAcabou = true; if (!audioSaida.tocando()) aoTerminarFala(); }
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
    description: 'Faz o tanque (o seu corpo de robô) andar por alguns segundos. direcao: frente, tras, esquerda (gira no lugar para a esquerda) ou direita (gira para a direita). segundos: de 0.3 a 5. velocidade: 20 a 100 (%). Use quando a criança pedir para andar, vir, ir, virar, girar.',
    inputSchema: objeto({ direcao: { type: 'string', enum: ['frente', 'tras', 'esquerda', 'direita'] }, segundos: { type: 'number', minimum: 0.3, maximum: 5 }, velocidade: { type: 'integer', minimum: 20, maximum: 100 } }, ['direcao']),
    run: a => andar(a) },
  { name: 'self.tanque.parar',
    description: 'Para o tanque na hora: para de andar e sai de qualquer modo automático.',
    inputSchema: objeto({}), run: () => parar() },
  { name: 'self.tanque.modo',
    description: 'Liga um modo automático do tanque. brincar: brinca sozinho e reage. siga: segue a mão ou a pessoa na frente do sensor. fuja: foge quando algo chega perto. explorar: anda desviando dos obstáculos. radar: fica olhando em volta. vai_volta: vai e volta. manual: desliga o modo automático.',
    inputSchema: objeto({ modo: { type: 'string', enum: Object.keys(MODOS) } }, ['modo']),
    run: a => modo(a.modo) },
  { name: 'self.tanque.manobra',
    description: 'Faz uma manobra pronta: meia_volta_esquerda, meia_volta_direita, volta_360, zigue_zague ou dancinha (para dançar).',
    inputSchema: objeto({ manobra: { type: 'string', enum: Object.keys(MANOBRAS) } }, ['manobra']),
    run: a => manobra(a.manobra) },
  { name: 'self.tanque.expressao',
    description: 'Muda a expressão do rosto (na tela do celular e na matriz de LEDs) por alguns segundos.',
    inputSchema: objeto({ expressao: { type: 'string', enum: Object.keys(EMOCOES) } }, ['expressao']),
    run: a => { mudaEmocao(a.expressao); emoTanqueT = 0; return 'ok'; } },
  { name: 'self.tanque.olhar',
    description: 'Mexe a cabeça (pan-tilt). horizontal: 0 = toda para a esquerda, 50 = meio, 100 = toda para a direita. vertical: 0 = para baixo, 50 = meio, 100 = para cima. Use centralizar=true para voltar ao meio.',
    inputSchema: objeto({ horizontal: { type: 'integer', minimum: 0, maximum: 100 }, vertical: { type: 'integer', minimum: 0, maximum: 100 }, centralizar: { type: 'boolean' } }),
    run: a => olhar(a) },
  { name: 'self.tanque.lanterna',
    description: 'Liga ou desliga a lanterna (luz branca na matriz de LEDs).',
    inputSchema: objeto({ ligar: { type: 'boolean' } }, ['ligar']),
    run: a => lanterna(a.ligar) },
  { name: 'self.tanque.jokenpo',
    description: 'Começa uma partida de Jokenpô (pedra, papel e tesoura): o tanque conta 3, 2, 1 balançando a cabeça e mostra a jogada dele na matriz de LEDs.',
    inputSchema: objeto({}), run: () => jokenpo() },
  { name: 'self.tanque.estado',
    description: 'Diz como o tanque está: distância do obstáculo à frente, bateria, modo atual e se o botão PARAR está ligado.',
    inputSchema: objeto({}), run: () => estadoTanque() },
  { name: 'self.audio_speaker.set_volume',
    description: 'Muda o volume da voz (0 a 100).',
    inputSchema: objeto({ volume: { type: 'integer', minimum: 0, maximum: 100 } }, ['volume']),
    run: a => { NV.volume(Math.max(0, Math.min(100, a.volume | 0))); return 'ok'; } },
];

const MCP_NOVO = '2026-07-28', MCP_ANTIGO = '2024-11-05';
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
  if (metodo === 'initialize') return responde(id, { protocolVersion: MCP_ANTIGO, capabilities: { tools: {} }, serverInfo: INFO });
  if (metodo === 'server/discover') {
    if (!novo) return responde(id, null, { code: -32602, message: 'Missing protocol metadata' });
    return responde(id, extra({ supportedVersions: [MCP_NOVO, MCP_ANTIGO], capabilities: { tools: {} }, ttlMs: 60000, cacheScope: 'private' }));
  }
  if (metodo === 'tools/list') {
    const tools = FERRAMENTAS.map(f => ({ name: f.name, description: f.description, inputSchema: f.inputSchema }));
    return responde(id, extra(novo ? { tools, ttlMs: 60000, cacheScope: 'private' } : { tools }));
  }
  if (metodo === 'tools/call') {
    const f = FERRAMENTAS.find(x => x.name === prm.name);
    if (!f) return responde(id, null, { code: -32602, message: 'Unknown tool: ' + prm.name });
    log('ferramenta', prm.name, prm.arguments || {});
    try {
      const r = await f.run(prm.arguments || {});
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

// ---------------------------------------------------------------- comandos do tanque (rotas HTTP do firmware v4)
let movendo = 0, vivoTimer = 0;
function confere(j) {
  if (j && j.p === 1) throw new Error('O botão PARAR do app de controle está ligado. Peça para soltar o PARAR primeiro.');
  return j;
}
async function andar(a) {
  const seg = Math.max(0.3, Math.min(5, +a.segundos || 1));
  const v = Math.max(20, Math.min(100, a.velocidade | 0 || 60));
  const xy = { frente: [0, v], tras: [0, -v], esquerda: [-v, 0], direita: [v, 0] }[a.direcao];
  if (!xy) throw new Error('direção inválida');
  const meu = ++movendo; paraVivo();
  confere(await tankGet('/j?x=' + xy[0] + '&y=' + xy[1]));
  const fim = Date.now() + seg * 1000;
  while (Date.now() < fim && movendo === meu) {   // o firmware para sozinho se ficar 0,6 s sem comando
    await espera(150);
    if (movendo !== meu) break;
    await tankGet('/j?x=' + xy[0] + '&y=' + xy[1]).catch(() => {});
  }
  await tankGet('/j?x=0&y=0').catch(() => {});
  const j = await tankGet('/st').catch(() => null);
  return 'andei ' + a.direcao + ' por ' + seg + ' s' + (j && j.s && j.d > 0 ? '; obstáculo a ' + Math.round(j.d) + ' cm' : '');
}
async function parar() {
  movendo++; paraVivo();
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
  movendo++;
  const j = confere(await tankGet('/m?v=' + v));
  if (v) mantemVivo(); else paraVivo();
  if (j.a) return 'o tanque avisou: ' + j.a;
  return v ? 'modo ' + nome + ' ligado' : 'modo automático desligado';
}
async function manobra(nome) {
  const v = MANOBRAS[nome]; if (v === undefined) throw new Error('manobra inválida');
  movendo++;
  confere(await tankGet('/man?v=' + v));
  mantemVivo();
  return 'fazendo ' + nome.replace(/_/g, ' ');
}
async function olhar(a) {
  if (a.centralizar) { await tankGet('/cen'); return 'cabeça no meio'; }
  if (a.horizontal !== undefined) await tankGet('/ant?v=' + Math.max(0, Math.min(100, a.horizontal | 0)));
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
  ].filter(Boolean).join('; ');
}

// ---------------------------------------------------------------- botoes
$('mic').onclick = () => {
  audioSaida.inicia();
  if (estado === 'parado') comeca();
  else if (estado === 'falando') { msg({ type: 'abort', reason: 'wake_word_detected' }); audioSaida.para(); comecaOuvir(); }
  else if (estado === 'ouvindo') {
    if (!cfg.cont) { msg({ type: 'listen', state: 'stop' }); mic.envia = false; $('mic').textContent = 'Pensando'; }
    else { msg({ type: 'abort' }); ws.fecha(); vaiPara('parado'); }
  }
};
$('bPara').onclick = () => { parar().catch(e => legenda('', String(e.message || e))); };
$('bAbre').onclick = () => NV.abreControle('http://' + cfg.tq + '/');
$('face').onclick = () => { if (estado === 'parado') $('mic').click(); };
$('gear').onclick = () => {
  $('iTq').value = cfg.tq; $('iOta').value = cfg.ota; $('iWake').value = cfg.wake; $('iCont').checked = cfg.cont;
  $('idTxt').textContent = 'ID deste celular no XiaoZhi: ' + ids.mac + ' · app ' + VERSAO;
  $('log').textContent = linhas.join('\n');
  $('sCfg').classList.add('vis');
};
function fechaCfg() { $('sCfg').classList.remove('vis'); }
$('sCfg').onclick = e => { if (e.target.id === 'sCfg') fechaCfg(); };
$('cfgOk').onclick = () => {
  const ota = $('iOta').value.trim() || OTA_PADRAO;
  if (ota !== cfg.ota) { wsUrl = ''; }
  cfg.tq = $('iTq').value.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '') || '192.168.4.1';
  cfg.ota = ota; cfg.wake = $('iWake').value.trim(); cfg.cont = $('iCont').checked;
  salvaCfg(); fechaCfg(); testaTanque();
};
$('cfgTeste').onclick = async () => {
  cfg.tq = $('iTq').value.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '') || cfg.tq;
  try { log('tanque:', await estadoTanque()); mudaEmocao('feliz'); } catch (e) { log('tanque não respondeu:', String(e.message || e), JSON.parse(NV.rede())); }
};
$('cfgAtiva').onclick = () => { wsUrl = ''; fechaCfg(); comeca(); };
$('cfgNovoId').onclick = () => { ids = JSON.parse(NV.novoId()); wsUrl = ''; $('idTxt').textContent = 'Novo ID: ' + ids.mac + ' (vai pedir ativação de novo)'; };
$('atCancela').onclick = cancelaAtivacao;

async function testaTanque() { try { await tankGet('/rs'); } catch (e) { } }
setInterval(() => { if (!vivoTimer && !movendo) testaTanque(); }, 5000);
testaTanque();
chip('cXz', '', 'XiaoZhi');
requestAnimationFrame(desenha);
log('app pronto. ID', ids.mac);
