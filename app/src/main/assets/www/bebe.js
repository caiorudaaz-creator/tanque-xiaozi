// MODO BEBE: brincadeiras na tela do celular para um bebe, sempre com um adulto por perto.
// Toque gera bolhas e notas; esconde-achou; bichinhos; cores e formas; caretas; alto contraste;
// fotos da familia; musiquinhas; hora de dormir. O tanque fica lento, nunca avanca e para quando ela chega perto.
// Para sair: segure o dedo 3 segundos no canto de cima, a esquerda.
(() => {
const B = window.bebe = { ativo: false, volume: 0.8 };
const cv = document.getElementById('bebeTela'), g = cv.getContext('2d');
let W = 0, H = 0;
function ajusta() { const d = Math.min(devicePixelRatio || 1, 1.5); W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); }
addEventListener('resize', ajusta);

// ------------------------------------------------------------ sons e voz
function ctx() { audioSaida.inicia(); return audioSaida.ctx; }
function nota(freq, ini = 0, dur = 0.35, vol = 0.22, forma = 'sine') {
  const c = ctx(), t0 = c.currentTime + ini, o = c.createOscillator(), v = c.createGain();
  o.type = forma; o.frequency.value = freq;
  v.gain.setValueAtTime(0.0001, t0); v.gain.exponentialRampToValueAtTime(vol * B.volume, t0 + 0.02); v.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(v); v.connect(audioSaida.ganho); o.start(t0); o.stop(t0 + dur + 0.05);
}
const PENTA = [262, 294, 330, 392, 440, 523, 587, 659, 784, 880];
const NOTA = { C: 262, D: 294, E: 330, F: 349, G: 392, A: 440, B: 494, c: 523, d: 587, e: 659, g3: 196 };
let ultFala = 0;
function fala(txt, tom = 1.5) {
  ultFala = Date.now();
  legendaBebe = txt; legendaAte = Date.now() + 2500;
  try { window.falaX && falaX(txt, { balao: false }); } catch (e) { }   // voz do XiaoZhi (guardada no celular)
}
let legendaBebe = '', legendaAte = 0;

// ------------------------------------------------------------ particulas (causa e efeito do toque)
const parts = [];
const CORES = ['#F87171', '#FBBF24', '#34D399', '#38BDF8', '#A78BFA', '#F472B6', '#FB923C'];
let tipoParticula = 0;
function explode(x, y, n = 14) {
  const tipo = ['bolha', 'estrela', 'confete'][tipoParticula++ % 3];
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = 2 + Math.random() * 5;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (tipo === 'bolha' ? 2 : 0), r: tipo === 'bolha' ? 10 + Math.random() * 22 : 7 + Math.random() * 10,
      c: CORES[(Math.random() * CORES.length) | 0], tipo, vida: 1, rot: Math.random() * 6 });
  }
  if (parts.length > 300) parts.splice(0, parts.length - 300);
}
function festa(n = 5) { for (let i = 0; i < n; i++) setTimeout(() => explode(W * (0.15 + Math.random() * 0.7), H * (0.2 + Math.random() * 0.5), 18), i * 180); som('risada'); }
function estrela(x, y, r, rot) {
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = rot + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath(); g.fill();
}
function desenhaParts() {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.x += p.vx; p.y += p.vy; p.vy += p.tipo === 'bolha' ? -0.05 : 0.15; p.vx *= 0.98; p.vida -= p.tipo === 'bolha' ? 0.008 : 0.014; p.rot += 0.08;
    if (p.vida <= 0 || p.y < -50 || p.y > H + 50) { parts.splice(i, 1); continue; }
    g.globalAlpha = Math.max(0, p.vida);
    if (p.tipo === 'bolha') { g.strokeStyle = p.c; g.lineWidth = 3; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.stroke(); g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(p.x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.2, 0, 7); g.fill(); }
    else if (p.tipo === 'estrela') { g.fillStyle = p.c; estrela(p.x, p.y, p.r, p.rot); }
    else { g.fillStyle = p.c; g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); g.restore(); }
  }
  g.globalAlpha = 1;
}

// ------------------------------------------------------------ olhos do amiguinho (os mesmos quadrados da tela normal)
let piscaT = 0;
function olhos(emo, cx, cy, s, extra = {}) {
  const t = performance.now();
  if (t > piscaT) piscaT = t + 2500 + Math.random() * 3000;
  const fechado = t > piscaT - 140 ? 1 : 0;
  const E = EMOCOES[emo] || EMOCOES.normal;
  desenhaOlhos(g, cx, cy, s, Object.assign({ emo, P: E.p, B: E.b, cor: '#38BDF8', tam: 1, alcance: 0.8, olhar: 0, olharY: 0, fechado, t, nivel: 0, respira: true }, extra));
}

// ------------------------------------------------------------ atividades
const BICHOS = [['🐶', 'cachorro', 'Au au!'], ['🐱', 'gatinho', 'Miau!'], ['🐮', 'vaquinha', 'Muuu!'], ['🐷', 'porquinho', 'Óinc óinc!'], ['🐔', 'galinha', 'Có có có!'],
  ['🦆', 'patinho', 'Quá quá!'], ['🐑', 'ovelhinha', 'Méé!'], ['🐴', 'cavalinho', 'Iiirrí!'], ['🐸', 'sapinho', 'Croac!'], ['🦁', 'leão', 'Roarr!'], ['🐘', 'elefante', 'Fuuuu!'], ['🐵', 'macaquinho', 'Uh uh ah ah!']];
const FORMAS = ['círculo', 'quadrado', 'triângulo', 'estrela', 'coração'];
const CORES_NOME = [['vermelho', '#EF4444'], ['azul', '#3B82F6'], ['amarelo', '#FACC15'], ['verde', '#22C55E'], ['laranja', '#F97316'], ['roxo', '#A855F7'], ['rosa', '#EC4899']];
const CARETAS = [['surpresa', 'Ôôô!'], ['feliz', 'Iêêê!'], ['rindo', 'Hihihi!'], ['piscadinha', 'Pisca!'], ['tonto', 'Uôôô!'], ['amor', 'Hummm!'], ['bravo', 'Grrr!'], ['triste', 'Uuuh…']];
// musiquinhas de dominio publico: [nota, tempos]
const MUSICAS = {
  brilha: { nome: 'Brilha brilha estrelinha', bpm: 100, n: 'C1 C1 G1 G1 A1 A1 G2 F1 F1 E1 E1 D1 D1 C2 G1 G1 F1 F1 E1 E1 D2 G1 G1 F1 F1 E1 E1 D2 C1 C1 G1 G1 A1 A1 G2 F1 F1 E1 E1 D1 D1 C2' },
  sino: { nome: 'Bate o sino pequenino', bpm: 120, n: 'E1 E1 E2 E1 E1 E2 E1 G1 C1 D1 E4 F1 F1 F1 F1 F1 E1 E1 E1 E1 D1 D1 E1 D2 G2' },
  marcha: { nome: 'Marcha soldado', bpm: 120, n: 'C1 C1 C1 D1 E2 E2 D1 D1 D1 E1 F2 E2 C1 C1 C1 D1 E1 F1 G1 E1 D1 D1 E1 D1 C2' },
  parabens: { nome: 'Parabéns pra você', bpm: 100, n: 'G.5 G.5 A1 G1 c1 B2 G.5 G.5 A1 G1 d1 c2 G.5 G.5 e1 c1 B1 A2 F.5 F.5 e1 c1 d1 c2' },
  sapo: { nome: 'O sapo não lava o pé', bpm: 120, n: 'C1 E1 G1 G1 G1 A1 G1 E1 C1 E1 G1 G1 G1 A1 G2 F1 F1 D1 D1 E1 E1 C2' },
  ciranda: { nome: 'Ciranda cirandinha', bpm: 110, n: 'G1 G1 E1 G1 G1 E1 G1 A1 G1 F1 E1 D2 F1 F1 D1 F1 F1 D1 F1 G1 F1 E1 D1 C2' },
  jacques: { nome: 'Frei Martinho', bpm: 110, n: 'C1 D1 E1 C1 C1 D1 E1 C1 E1 F1 G2 E1 F1 G2 G.5 A.5 G.5 F.5 E1 C1 G.5 A.5 G.5 F.5 E1 C1 C1 g31 C2 C1 g31 C2' },
};
function tocaMusica(m, lento = 1, aoBater, fora) {
  const ms = 60000 / m.bpm * lento; let t = 0, k = 0;
  const notas = m.n.split(' ').map(x => { const nn = x.match(/^([A-Ga-g]3?)([\d.]+)$/); return [NOTA[nn[1]], +nn[2]]; });
  const timers = [];
  for (const [f, d] of notas) {
    const i = k++;
    timers.push(setTimeout(() => { if (!B.ativo && !fora) return; nota(f, 0, d * ms / 1000 * 0.95, lento > 1 ? 0.12 : 0.2, lento > 1 ? 'sine' : 'triangle'); aoBater && aoBater(i, f); }, t));
    t += d * ms;
  }
  const h = { fim: t, para: () => { timers.forEach(clearTimeout); musicasTocando.delete(h); } };
  musicasTocando.add(h); setTimeout(() => musicasTocando.delete(h), t + 100);
  return h;
}
const musicasTocando = new Set();
B.paraMusicas = () => { for (const h of [...musicasTocando]) h.para(); };
let fotos = [];   // [{id, nome, img}]

const ATIV = {
  achou: {
    dur: 40000,
    ini(a) { a.fase = 0; a.ft = performance.now(); },
    desenha(a, t) {
      fundo('#0B1220');
      const s = Math.min(W * 0.6, H * 1.1), cx = W / 2, cy = H * 0.5, dt = t - a.ft;
      const ciclo = 5200, f = dt % ciclo;
      if (f < 600 && a.ultCiclo !== Math.floor(dt / ciclo)) { a.ultCiclo = Math.floor(dt / ciclo); }
      const cobre = f < 1200 ? 0 : f < 1700 ? (f - 1200) / 500 : f < 3200 ? 1 : f < 3500 ? 1 - (f - 3200) / 300 : 0;
      if (f >= 1700 && f < 1800 && a.disse !== a.ultCiclo) { a.disse = a.ultCiclo; fala('Cadê?'); }
      if (f >= 3200 && f < 3300 && a.achou !== a.ultCiclo) { a.achou = a.ultCiclo; fala('Achou!'); festa(3); }
      olhos(f >= 3200 && f < 4800 ? 'rindo' : 'normal', cx, cy, s);
      // duas maozinhas cobrindo os olhos
      if (cobre > 0) for (const l of [-1, 1]) {
        const x = cx + l * s * 0.25, y = cy + (1 - cobre) * H * 0.9;
        g.fillStyle = '#FDBA74'; rr(x - s * 0.2, y - s * 0.2, s * 0.4, s * 0.42, s * 0.12); g.fill();
        g.fillStyle = '#FB923C'; for (let d = 0; d < 4; d++) { rr(x - s * 0.19 + d * s * 0.1, y - s * 0.32, s * 0.08, s * 0.18, s * 0.04); g.fill(); }
      }
    },
    toque() { fala(sorteia(['Achou!', 'Cadê?', 'Hihi!'])); },
  },
  bichos: {
    dur: 50000,
    ini(a) { a.i = (Math.random() * BICHOS.length) | 0; a.troca = 0; },
    desenha(a, t) {
      if (t > a.troca) { a.i = (a.i + 1) % BICHOS.length; a.troca = t + 6500; a.pulo = 1; const b = BICHOS[a.i]; fala('Olha o ' + b[1] + '! ' + b[2]); }
      fundo('#FEF3C7');
      a.pulo = (a.pulo || 0) * 0.93;
      const b = BICHOS[a.i], tam = Math.min(W, H) * 0.55, y = H * 0.52 - Math.abs(Math.sin(t / 120)) * a.pulo * H * 0.15;
      g.font = tam + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.save(); g.translate(W / 2, y); g.rotate(Math.sin(t / 400) * 0.08); g.fillText(b[0], 0, 0); g.restore();
    },
    toque(a) { a.pulo = 1; const b = BICHOS[a.i]; fala(b[2]); },
  },
  cores: {
    dur: 45000,
    ini(a) { a.troca = 0; },
    desenha(a, t) {
      if (t > a.troca) { a.f = FORMAS[(Math.random() * FORMAS.length) | 0]; a.c = CORES_NOME[(Math.random() * CORES_NOME.length) | 0]; a.troca = t + 5500; a.esc = 0.2; fala(a.f[0].toUpperCase() + a.f.slice(1) + ' ' + a.c[0] + '!'); }
      fundo('#FFFFFF');
      a.esc += (1 - a.esc) * 0.12;
      const r = Math.min(W, H) * 0.32 * a.esc * (1 + Math.sin(t / 300) * 0.03), cx = W / 2, cy = H / 2;
      g.fillStyle = a.c[1]; g.beginPath();
      if (a.f === 'círculo') g.arc(cx, cy, r, 0, 7);
      else if (a.f === 'quadrado') g.rect(cx - r, cy - r, r * 2, r * 2);
      else if (a.f === 'triângulo') { g.moveTo(cx, cy - r); g.lineTo(cx + r * 1.1, cy + r * 0.85); g.lineTo(cx - r * 1.1, cy + r * 0.85); g.closePath(); }
      else if (a.f === 'estrela') { estrela(cx, cy, r * 1.15, -Math.PI / 2); }
      else { g.moveTo(cx, cy + r * 0.9); g.bezierCurveTo(cx - r * 1.6, cy - r * 0.2, cx - r * 0.6, cy - r * 1.3, cx, cy - r * 0.4); g.bezierCurveTo(cx + r * 0.6, cy - r * 1.3, cx + r * 1.6, cy - r * 0.2, cx, cy + r * 0.9); }
      g.fill();
    },
    toque(a) { a.esc = 0.6; fala(a.c[0] + '!'); },
  },
  caretas: {
    dur: 40000,
    ini(a) { a.troca = 0; a.k = 0; },
    desenha(a, t) {
      if (t > a.troca) { a.k++; a.c = a.k % 2 ? CARETAS[(Math.random() * CARETAS.length) | 0] : ['normal', '']; a.troca = t + (a.k % 2 ? 3200 : 1800); if (a.c[1]) { fala(a.c[1], 1.7); som(a.c[0] === 'rindo' ? 'risada' : a.c[0] === 'tonto' ? 'tonto' : 'oi'); } }
      fundo('#0B1220');
      const s = Math.min(W * 0.65, H * 1.15);
      olhos(a.c[0], W / 2, H * 0.5, s, { inclina: a.c[0] === 'tonto' ? Math.sin(t / 200) * 0.15 : 0, olharY: a.c[0] === 'tonto' ? Math.cos(t / 200) * 0.4 : 0 });
    },
    toque(a) { a.troca = 0; },
  },
  contraste: {
    dur: 40000,
    ini(a) { a.k = 0; a.troca = 0; },
    desenha(a, t) {
      if (t > a.troca) { a.k = (a.k + 1) % 5; a.troca = t + 7000; }
      fundo('#FFFFFF');
      const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.45, rot = t / 4000;
      g.save(); g.translate(cx, cy); g.rotate(rot);
      if (a.k === 0) for (let i = 8; i > 0; i--) { g.fillStyle = i % 2 ? '#000' : (i === 2 ? '#DC2626' : '#FFF'); g.beginPath(); g.arc(0, 0, R * i / 8, 0, 7); g.fill(); }
      else if (a.k === 1) { const q = R / 3; for (let x = -3; x < 3; x++) for (let y = -3; y < 3; y++) { g.fillStyle = (x + y) & 1 ? '#000' : '#FFF'; g.fillRect(x * q, y * q, q, q); } }
      else if (a.k === 2) for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#000' : '#FFF'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, i * Math.PI / 8, (i + 1) * Math.PI / 8); g.fill(); }
      else if (a.k === 3) { g.fillStyle = '#000'; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill(); g.fillStyle = '#FFF'; for (const l of [-1, 1]) { g.beginPath(); g.arc(l * R * 0.38, -R * 0.2, R * 0.2, 0, 7); g.fill(); } g.fillStyle = '#DC2626'; g.beginPath(); g.arc(0, R * 0.35, R * 0.3, 0, Math.PI); g.fill(); }
      else { g.lineWidth = R * 0.09; g.strokeStyle = '#000'; g.beginPath(); for (let k = 0; k < 360 * 4; k += 6) { const a2 = k * Math.PI / 180, rr2 = R * k / 1440; g.lineTo(Math.cos(a2) * rr2, Math.sin(a2) * rr2); } g.stroke(); g.fillStyle = '#DC2626'; g.beginPath(); g.arc(0, 0, R * 0.12, 0, 7); g.fill(); }
      g.restore();
    },
    toque() { nota(PENTA[(Math.random() * 5) | 0], 0, 0.5); },
  },
  familia: {
    dur: 45000,
    pode: () => fotos.length > 0,
    ini(a) { a.i = -1; a.troca = 0; },
    desenha(a, t) {
      if (t > a.troca) { a.i = (a.i + 1) % fotos.length; a.troca = t + 7000; a.esc = 0.3; const f = fotos[a.i]; fala(f.nome ? 'Olha! ' + f.nome + '!' : 'Olha quem é!'); }
      fundo('#FDF2F8');
      const f = fotos[a.i]; if (!f || !f.img.complete) return;
      a.esc += (1 - a.esc) * 0.1;
      const k = Math.min(W * 0.8 / f.img.width, H * 0.78 / f.img.height) * a.esc, w = f.img.width * k, h = f.img.height * k;
      g.save(); g.translate(W / 2, H * 0.47); g.rotate(Math.sin(t / 900) * 0.03);
      g.fillStyle = '#FFF'; g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 20; g.fillRect(-w / 2 - 12, -h / 2 - 12, w + 24, h + 24); g.shadowBlur = 0;
      g.drawImage(f.img, -w / 2, -h / 2, w, h); g.restore();
      if (f.nome) { g.fillStyle = '#831843'; g.font = 'bold ' + Math.round(H * 0.08) + 'px system-ui'; g.textAlign = 'center'; g.fillText(f.nome, W / 2, H * 0.95); }
    },
    toque(a) { const f = fotos[a.i]; if (f) fala(f.nome ? f.nome + '!' : 'Oi!'); a.esc = 0.85; },
  },
  musica: {
    dur: 0,   // dura a musica
    ini(a) {
      const nomes = Object.keys(MUSICAS), m = MUSICAS[nomes[(B.musicaN = ((B.musicaN || 0) + 1)) % nomes.length]];
      a.notas = []; fala(m.nome + '!');
      setTimeout(() => {
        a.toca = tocaMusica(m, 1, (i, f) => {
          a.pulo = 1; a.notas.push({ x: W * (0.15 + Math.random() * 0.7), y: H * 0.9, c: CORES[i % CORES.length], f });
          if (i % 2 === 0 && tqOk && cfg.bebeCabeca) tankGet('/cab?v=' + (i % 4 ? 40 : 62)).catch(() => {});
        });
        a.ate = performance.now() + a.toca.fim + 1200;
      }, 1500);
      a.ate = performance.now() + 60000;
    },
    fim(a) { a.toca && a.toca.para(); if (tqOk && cfg.bebeCabeca) tankGet('/cab?v=50').catch(() => {}); },
    desenha(a, t) {
      fundo('#1E1B4B');
      a.pulo = (a.pulo || 0) * 0.9;
      const s = Math.min(W * 0.55, H * 1.0);
      olhos('feliz', W / 2, H * 0.5 - a.pulo * H * 0.05, s, { olhar: Math.sin(t / 500) * 0.5 });
      g.font = Math.round(H * 0.1) + 'px sans-serif'; g.textAlign = 'center';
      for (let i = a.notas.length - 1; i >= 0; i--) { const n = a.notas[i]; n.y -= 3; if (n.y < -40) { a.notas.splice(i, 1); continue; } g.fillStyle = n.c; g.fillText(i % 2 ? '♪' : '♫', n.x, n.y); }
    },
    acabou: a => performance.now() > a.ate,
  },
  dormir: {
    dur: 0,
    ini(a) {
      a.estrelas = Array.from({ length: 60 }, () => ({ x: Math.random(), y: Math.random(), r: 1 + Math.random() * 2.5, f: Math.random() * 6 }));
      a.luz = 0.6; fala('Hora de nanar…', 1.3);
      try { NV.brilho(0.25); } catch (e) { }
      let n = 0; const toca = () => { if (!B.ativo || B.atual !== a) return; a.toca = tocaMusica(MUSICAS.brilha, 1.9); n++; if (n < 2) a.prox = setTimeout(toca, a.toca.fim + 1500); else a.prox = setTimeout(() => { a.fim2 = true; }, a.toca.fim + 2000); };
      a.prox = setTimeout(toca, 2500);
    },
    fim(a) { clearTimeout(a.prox); a.toca && a.toca.para(); },
    desenha(a, t) {
      a.luz = Math.max(0, a.luz - 0.0004);
      g.fillStyle = '#020617'; g.fillRect(0, 0, W, H);
      if (a.fim2) { B.desligaTela(); return; }
      for (const e of a.estrelas) { g.globalAlpha = (0.4 + 0.6 * Math.abs(Math.sin(t / 1500 + e.f))) * (0.3 + a.luz); g.fillStyle = '#FDE68A'; estrela(e.x * W, (e.y * H + t / 200) % H, e.r * 2, e.f); }
      g.globalAlpha = 0.3 + a.luz; g.fillStyle = '#FEF9C3'; g.beginPath(); g.arc(W * 0.82, H * 0.2, H * 0.09, 0, 7); g.fill(); g.fillStyle = '#020617'; g.beginPath(); g.arc(W * 0.85, H * 0.18, H * 0.08, 0, 7); g.fill();
      g.globalAlpha = 0.25 + a.luz;
      olhos('sono', W / 2, H * 0.55, Math.min(W * 0.45, H * 0.8), { respira: true });
      g.globalAlpha = 1;
    },
    toque() { nota(PENTA[(Math.random() * 5) | 0], 0, 0.8, 0.08); },
    acabou: () => false,
  },
};
function fundo(c) { g.fillStyle = c; g.fillRect(0, 0, W, H); }
function rr(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

// ------------------------------------------------------------ roteiro da sessao
const ORDEM = ['achou', 'bichos', 'cores', 'musica', 'caretas', 'contraste', 'familia', 'bichos', 'musica', 'achou', 'cores'];
let ordemI = 0;
function proxima(nome) {
  const ant = B.atual; if (ant && ATIV[ant.nome].fim) ATIV[ant.nome].fim(ant);
  if (!nome) {
    for (let k = 0; k < ORDEM.length; k++) { const n = ORDEM[ordemI++ % ORDEM.length]; if (!ATIV[n].pode || ATIV[n].pode()) { nome = n; break; } }
  }
  const a = B.atual = { nome, t0: performance.now() };
  ATIV[nome].ini(a);
  log('bebê:', nome);
}

// ------------------------------------------------------------ a bebe: camera, nome, perto do tanque
let ultVista = Date.now(), ultChamada = 0, ultFesta = 0, ultPerto = 0, ultBalbucio = 0;
function cuidaBebe() {
  if (!B.ativo || B.atual && B.atual.nome === 'dormir') return;
  const agora = Date.now();
  const v = window.visao;
  const viu = v && v.ligada && v.rostos.length > 0;
  if (viu) ultVista = agora;
  // reconheceu a bebe pelo nome: festa!
  if (v && cfg.bebeNome && agora - ultFesta > 120000 && agora - (v.ultPessoas || 0) < 2500 && v.pessoas.some(p => p.nome && p.nome.toLowerCase() === cfg.bebeNome.toLowerCase())) {
    ultFesta = agora; festa(6); fala('Oi, ' + cfg.bebeNome + '!'); diario('brincou com ' + cfg.bebeNome);
  }
  // nao esta olhando faz um tempo: chama a atencao
  if (v && v.ligada && agora - ultVista > 20000 && agora - ultChamada > 25000) {
    ultChamada = agora;
    fala(sorteia(['Ei! Olha aqui!', 'Cadê você?', 'Uhuu! Aqui!', 'Psiu! Olha!']));
    B.pisca = 1; festa(2);
    if (tqOk && tqUlt && !tqUlt.p && cfg.bebeMexe) mexidinha();
  }
  // chegou perto do tanque: para tudo e faz festa
  if (tqUlt && tqUlt.s && tqUlt.d > 0 && tqUlt.d < cfg.bebeDist) {
    if (agora - ultPerto > 30000) { ultPerto = agora; tankGet('/j?x=0&y=0').catch(() => {}); festa(4); fala(sorteia(['Oi! Você chegou pertinho!', 'Olá! Que bom te ver!', 'Bu! Hihi!'])); }
  }
}
async function mexidinha() {   // so gira no lugar um pouquinho pra um lado e pro outro, devagar (nunca anda pra frente)
  if (tqUlt && tqUlt.d > 0 && tqUlt.d < cfg.bebeDist) return;
  if (window.dirigindo && dirigindo()) return;
  if (window.aprende) { if (aprende.evitada('mov:mexidinha')) return; aprende.registra('mov:mexidinha', 'mexidinha no modo bebê'); }
  for (const x of [14, -14, 14, -14]) for (let i = 0; i < 3; i++) {     // bem suave: x baixo e sem tranco (a placa ja limita no modo bebe)
    if (!B.ativo) break;
    await tankGet('/j?x=' + x + '&y=0').catch(() => {}); await espera(130);
  }
  await tankGet('/j?x=0&y=0').catch(() => {});
}
const quadroMicAntes = window.aoQuadroMic;
window.aoQuadroMic = m => {
  if (quadroMicAntes) quadroMicAntes(m);
  if (!B.ativo || !B.atual || B.atual.nome === 'dormir' || B.atual.nome === 'musica') return;
  if (m > 0.25 && Date.now() - ultBalbucio > 6000 && Date.now() - ultFala > 3000) {   // ela fez barulhinho: responde
    ultBalbucio = Date.now(); explode(W / 2, H / 2, 12);
    if (Math.random() < 0.6) fala(sorteia(['Oi!', 'Hihi!', 'Você falou!', 'Que lindo!', 'Ôôô!']));
  }
};

// ------------------------------------------------------------ desenho
let rodando = false, sessaoFim = 0;
function laco() {
  if (!B.ativo) { rodando = false; return; }
  requestAnimationFrame(laco);
  const t = performance.now(), a = B.atual;
  if (!a) return;
  const at = ATIV[a.nome];
  if (a.nome !== 'dormir') {
    if (Date.now() > sessaoFim) proxima('dormir');
    else if (at.acabou ? at.acabou(a) : t - a.t0 > at.dur) proxima();
  }
  at.desenha(B.atual, t);
  desenhaParts();
  if (B.pisca > 0.01) { g.fillStyle = CORES[(t / 150 | 0) % CORES.length]; g.globalAlpha = B.pisca * 0.35; g.fillRect(0, 0, W, H); g.globalAlpha = 1; B.pisca *= 0.96; }
  if (legendaBebe && Date.now() < legendaAte && B.atual.nome !== 'dormir') {
    g.font = 'bold ' + Math.round(H * 0.075) + 'px system-ui'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.lineWidth = 6; g.strokeStyle = 'rgba(255,255,255,.85)'; g.strokeText(legendaBebe, W / 2, H * 0.12); g.fillStyle = '#1E293B'; g.fillText(legendaBebe, W / 2, H * 0.12);
  }
  if (segura) { const p = Math.min(1, (t - segura) / 3000); g.strokeStyle = '#94A3B8'; g.lineWidth = 5; g.beginPath(); g.arc(40, 40, 22, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); g.stroke(); if (p >= 1) { segura = 0; B.sai(); } }
}

// ------------------------------------------------------------ toque
let segura = 0;
cv.addEventListener('pointerdown', e => {
  e.preventDefault();
  if (B.desligada) { return; }
  if (e.clientX < 90 && e.clientY < 90) { segura = performance.now(); return; }   // adulto: segura 3 s no canto para sair
  explode(e.clientX, e.clientY);
  nota(PENTA[Math.min(9, Math.floor(e.clientX / W * 10))], 0, 0.4);
  const a = B.atual; if (a && ATIV[a.nome].toque) ATIV[a.nome].toque(a, e.clientX, e.clientY);
});
cv.addEventListener('pointerup', () => { segura = 0; });
cv.addEventListener('pointercancel', () => { segura = 0; });

// ------------------------------------------------------------ fotos da familia (guardadas no celular, IndexedDB)
function banco() { return new Promise((res, rej) => { const r = indexedDB.open('bebe', 1); r.onupgradeneeded = () => r.result.createObjectStore('fotos', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function lista() { const db = await banco(); return new Promise(res => { const q = db.transaction('fotos').objectStore('fotos').getAll(); q.onsuccess = () => res(q.result || []); q.onerror = () => res([]); }); }
async function grava(f) { const db = await banco(); return new Promise(res => { const tx = db.transaction('fotos', 'readwrite'); tx.objectStore('fotos').put(f); tx.oncomplete = res; tx.onerror = res; }); }
async function apaga(id) { const db = await banco(); return new Promise(res => { const tx = db.transaction('fotos', 'readwrite'); tx.objectStore('fotos').delete(id); tx.oncomplete = res; tx.onerror = res; }); }
async function carregaFotos() {
  const l = await lista().catch(() => []);
  fotos = l.map(f => { const img = new Image(); img.src = f.dado; return { id: f.id, nome: f.nome, img }; });
  return l;
}
function reduz(arquivo) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(arquivo), img = new Image();
    img.onload = () => { const k = Math.min(1, 900 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.85)); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('imagem inválida')); };
    img.src = url;
  });
}
// frases fixas do modo bebe (para guardar antes com a voz do XiaoZhi)
// ------------------------------------------------------------ ouvir o bebe: choro e risada (pelo nivel do microfone)
const nivel = []; let ultChoro = 0, ultRiso = 0, picos = [];
B.ouve = m => {
  if (!B.ativo && !B.babaOn) return;
  if (Date.now() < (window.vozLocalAte || 0)) return;
  const t = performance.now();
  nivel.push(m); if (nivel.length > 50) nivel.shift();               // ~3 s (quadros de 60 ms)
  if (m > 0.12 && (!picos.length || t - picos[picos.length - 1] > 140)) picos.push(t);
  picos = picos.filter(p => t - p < 2000);
  const alto = nivel.filter(x => x > 0.09).length / nivel.length;
  if (nivel.length >= 45 && alto > 0.65 && Date.now() - ultChoro > 20000) { ultChoro = Date.now(); nivel.length = 0; aoChoro(); }
  else if (picos.length >= 5 && alto < 0.5 && Date.now() - ultRiso > 8000) { ultRiso = Date.now(); picos = []; aoRiso(); }
};
function aoChoro() {
  window.avisaPais && avisaPais('O bebê está chorando 😢', window.visao && visao.ligada ? visao.foto(640, 0.7) : '');
  if (!B.ativo) return;                                              // na baba eletronica so avisa
  fala('Shhh… tá tudo bem.');
  try { if (B.atual && B.atual.prox) clearTimeout(B.atual.prox); } catch (e) { }
  setTimeout(() => { if (B.ativo) tocaMusica(MUSICAS.brilha, 1.7); }, 1800);
}
function aoRiso() {
  if (!B.ativo) return;
  fala(sorteia(['Hihi! Que risada gostosa!', 'Uhuu! Que alegria!']));
  festa(4);
}
// ------------------------------------------------------------ baba eletronica: olha e segue o bebe de longe e avisa quando ele acorda
let ultBrusco = 0, ultDiferente = 0, babaDesde = 0, babaT = 0, babaCfg = null, quietoDesde = 0, dormindoBebe = false, mexeu = 0;
B.baba = async on => {
  clearInterval(babaT);
  if (!on) {
    B.babaOn = false; if (window.visao) visao.para();
    if (babaCfg) { cfg.distMin = babaCfg.d; cfg.velSegue = babaCfg.v; babaCfg = null; }
    window.avisaPais && avisaPais('Babá eletrônica desligada');
    return 'babá eletrônica desligada';
  }
  if (!window.visao) return 'sem câmera';
  B.babaOn = true; babaDesde = Date.now(); quietoDesde = Date.now(); dormindoBebe = false; mexeu = 0;
  babaCfg = { d: cfg.distMin, v: cfg.velSegue };
  cfg.distMin = 100; cfg.velSegue = 25;    // ~1 metro, observa devagar
  try { await mic.inicia(); } catch (e) { }
  if (!visao.ligada) { await visao.liga(); await new Promise(r => setTimeout(r, 1200)); }
  const gente = visao.rostos.length || (Date.now() - (visao.ultObjetos || 0) < 2000 && (visao.corpos || []).length);
  await (gente ? visao.segue() : visao.segueEste());   // trava em quem esta na frente (corpo, parte dele ou rosto) ou no que esta no meio
  window.atualizaBotoesCam && atualizaBotoesCam();
  window.avisaPais && avisaPais('Babá eletrônica ligada: estou olhando o bebê');
  babaT = setInterval(() => {
    if (!B.babaOn) return;
    const mov = visao.movimento || 0, trk = visao.rastreio || {};
    if (mov > 0.05) mexeu++; else mexeu = Math.max(0, mexeu - 1);
    // movimento brusco (com o tanque parado, para nao confundir com o giro dele): avisa na hora
    const assentou = Date.now() - babaDesde > 3000;   // logo que trava, a velocidade estimada ainda esta pulando
    const brusco = assentou && Date.now() - (visao.bruscoEm || 0) < 1500;   // a visao marca quando o alvo pula ou a imagem mexe muito com o tanque parado
    const diferente = assentou && !trk.virando && (visao.mudanca || 0) > 0.25;   // a imagem ficou muito diferente do que era (alguem entrou, luz, coisa nova)
    if (diferente && !brusco && Date.now() - ultDiferente > 20000) {
      ultDiferente = Date.now(); window.reage && reage('surpresa', 2000, false); window.balao && balao('Opa! Algo mudou na imagem 👀', 4000);
      window.falaX && falaX('Opa! Algo mudou!', { balao: false }); window.avisaPais && avisaPais('Algo diferente na imagem da babá', visao.foto(640, 0.7));
      window.appLog && appLog('babá: imagem diferente (' + (visao.mudanca || 0).toFixed(2) + ')');
    }
    if (brusco && Date.now() - ultBrusco > 20000) {
      ultBrusco = Date.now(); window.reage && reage('surpresa', 2000, false); window.balao && balao('Opa! Movimento forte! 👀', 4000);
      window.falaX && falaX('Opa! Movimento forte!', { balao: false }); window.avisaPais && avisaPais('Movimento brusco perto do bebê', visao.foto(640, 0.7));
      window.appLog && appLog('babá: movimento brusco (vx ' + (trk.vx || 0).toFixed(2) + ', mov ' + mov.toFixed(2) + ')');
    }
    if (mov < 0.02) { if (!dormindoBebe && Date.now() - quietoDesde > 180000) { dormindoBebe = true; window.avisaPais && avisaPais('O bebê dormiu 😴'); } }
    else quietoDesde = Date.now();
    if (dormindoBebe && mexeu >= 3) { dormindoBebe = false; mexeu = 0; quietoDesde = Date.now(); window.avisaPais && avisaPais('O bebê acordou! 👶', visao.foto(640, 0.7)); }
  }, 500);
  return 'babá eletrônica ligada';
};
B.musicas = () => Object.keys(MUSICAS);
B.toca = (k, aoBater) => { const nomes = Object.keys(MUSICAS); const m = MUSICAS[k] || MUSICAS[nomes[(Math.random() * nomes.length) | 0]]; return tocaMusica(m, 1, aoBater, true); };
B.frases = () => {
  const f = ['Shhh… tá tudo bem.', 'Hihi! Que risada gostosa!', 'Uhuu! Que alegria!', 'Cadê?', 'Achou!', 'Hihi!', 'Hora de nanar…', 'Ei! Olha aqui!', 'Cadê você?', 'Uhuu! Aqui!', 'Psiu! Olha!', 'Oi! Você chegou pertinho!', 'Olá! Que bom te ver!', 'Bu! Hihi!', 'Oi!', 'Você falou!', 'Que lindo!', 'Ôôô!', 'Olha quem é!'];
  if (window.cfg && cfg.bebeNome) f.push('Oi, ' + cfg.bebeNome + '!', cfg.bebeNome + '!');
  for (const b of BICHOS) f.push('Olha o ' + b[1] + '! ' + b[2], b[2]);
  for (const fo of FORMAS) for (const c of CORES_NOME) f.push(fo[0].toUpperCase() + fo.slice(1) + ' ' + c[0] + '!');
  for (const c of CORES_NOME) f.push(c[0] + '!');
  for (const c of CARETAS) f.push(c[1]);
  for (const k in MUSICAS) f.push(MUSICAS[k].nome + '!');
  return [...new Set(f)];
};
B.adicionaFotos = async arquivos => { for (const a of arquivos) { try { await grava({ id: Date.now() + '' + Math.random(), nome: '', dado: await reduz(a) }); } catch (e) { } } await carregaFotos(); };
B.renomeia = async (id, nome) => { const l = await lista(); const f = l.find(x => x.id === id); if (f) { f.nome = nome; await grava(f); await carregaFotos(); } };
B.apaga = async id => { await apaga(id); await carregaFotos(); };
B.lista = lista;
carregaFotos();

// ------------------------------------------------------------ entrar e sair
let antes = null;
B.entra = async function () {
  if (B.ativo) return 'o modo bebê já está ligado';
  B.ativo = true; B.desligada = false; B.volume = cfg.bebeVolume / 100;
  document.body.classList.add('bebe'); ajusta();
  // pausa a conversa com o XiaoZhi e as coisas do modo normal
  antes = { conversa: estado !== 'parado' };
  usuarioParou = true; clearTimeout(reconT);
  if (estado !== 'parado') { try { msg({ type: 'abort' }); } catch (e) { } ws.fecha(); vaiPara('parado'); }
  if (window.autonomia && autonomia.jogo) autonomia.joga('parar');
  if (window.visao) { visao.para(); if (!visao.ligada) visao.liga().then(atualizaBotoesCam); }
  try { await mic.inicia(); } catch (e) { }
  // tanque seguro: modo manual, conducao Eco, modo bebe do tanque (limita a velocidade), cabeca no meio
  if (tqOk) {
    try { const c = await tankGet('/cfg'); antes.tq = { conducao: c.conducao, modoBebe: c.modoBebe }; } catch (e) { }
    for (const u of ['/m?v=0', '/j?x=0&y=0', '/set?k=conducao&v=0', '/set?k=modoBebe&v=1', '/cen']) await tankGet(u).catch(() => {});
  }
  try { NV.brilho(-1); NV.telaAcesa(true); } catch (e) { }
  sessaoFim = Date.now() + cfg.bebeMin * 60000;
  ultVista = Date.now(); ordemI = 1;
  proxima('achou');
  if (!rodando) { rodando = true; laco(); }
  setTimeout(() => fala('Oi, ' + (cfg.bebeNome || 'neném') + '! Vamos brincar?'), 600);
  diario('começou o modo bebê');
  return 'modo bebê ligado por ' + cfg.bebeMin + ' minutos';
};
B.desligaTela = function () {
  if (B.desligada) return;
  B.desligada = true;
  if (B.atual && ATIV[B.atual.nome].fim) ATIV[B.atual.nome].fim(B.atual);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  if (window.visao && visao.ligada) { visao.desliga(); atualizaBotoesCam(); }
  try { NV.brilho(0.01); NV.telaAcesa(false); } catch (e) { }   // a tela apaga sozinha no tempo do celular
  diario('acabou o modo bebê (hora de nanar)');
  B.ativo = false;   // para o desenho; a tela preta fica ate um adulto segurar o canto
  document.body.classList.add('bebeFim');
};
B.sai = async function () {
  const estava = B.ativo || B.desligada;
  if (B.atual && ATIV[B.atual.nome].fim) ATIV[B.atual.nome].fim(B.atual);
  B.ativo = false; B.desligada = false; B.atual = null; parts.length = 0;
  document.body.classList.remove('bebe', 'bebeFim');
  try { NV.brilho(-1); NV.telaAcesa(true); } catch (e) { }
  if (!estava) return 'o modo bebê já estava desligado';
  if (tqOk && antes && antes.tq) {
    await tankGet('/set?k=conducao&v=' + (antes.tq.conducao | 0)).catch(() => {});
    await tankGet('/set?k=modoBebe&v=' + (antes.tq.modoBebe | 0)).catch(() => {});
  }
  usuarioParou = false;
  if (cfg.autoConecta && estado === 'parado' && !pet.dormindo) setTimeout(comeca, 800);
  balao('Tchau, neném! 👋');
  return 'modo bebê desligado';
};
// a tela preta do fim tambem sai segurando o canto
document.getElementById('bebeFimToque').addEventListener('pointerdown', e => { if (e.clientX < 90 && e.clientY < 90) { const t0 = Date.now(); const up = () => { removeEventListener('pointerup', up); if (Date.now() - t0 > 2500) B.sai(); }; addEventListener('pointerup', up); } });

setInterval(() => { try { cuidaBebe(); } catch (e) { } }, 1000);
})();
