'use strict';
// Olhos quadrados do Amiguinho. Cada expressao e feita so com os olhos:
// p = [largura, altura, palpebra de cima no lado de FORA, palpebra de cima no lado de DENTRO,
//      palpebra de baixo (curva, sobe no meio), deslocamento vertical], c = cor, t = expressao na matriz do tanque,
// b = boca [tipo: linha | aberta | o | onda | lado, curva (-1 triste .. +1 sorriso), largura]
const EMOCOES = {
  normal:     { p: [1.0, 1.0, 0,    0,    0,    0],    c: '#2DD4BF', t: 0, b: ['linha', 0.25, 1],  nome: 'Normal' },
  feliz:      { p: [1.0, 1.0, 0,    0,    0.42, -0.04], c: '#34D399', t: 1, b: ['linha', 0.9, 1.1],  nome: 'Feliz' },
  rindo:      { p: [1.1, 0.9, 0,    0,    0.66, -0.06], c: '#34D399', t: 8, b: ['aberta', 1, 1.15],  nome: 'Rindo' },
  triste:     { p: [1.0, 0.9, 0.5,  0.05, 0,    0.08], c: '#60A5FA', t: 2, b: ['linha', -0.8, 0.9],  nome: 'Triste' },
  bravo:      { p: [1.0, 0.95, 0.05, 0.55, 0,    0.02], c: '#F87171', t: 4, b: ['linha', -0.5, 0.8],  nome: 'Bravo' },
  surpresa:   { p: [1.15, 1.3, 0,    0,    0,    -0.05], c: '#FBBF24', t: 3, b: ['o', 0, 1],  nome: 'Surpresa' },
  assustado:  { p: [0.8, 1.2, 0.12, 0.3,  0,    0],    c: '#FCD34D', t: 7, b: ['onda', 0, 1],  nome: 'Assustado' },
  sono:       { p: [1.0, 1.0, 0.58, 0.58, 0,    0.04], c: '#A78BFA', t: 5, b: ['linha', 0, 0.6],  nome: 'Sono' },
  cansado:    { p: [1.0, 0.9, 0.55, 0.3,  0.1,  0.08], c: '#94A3B8', t: 10, b: ['onda', -0.2, 0.8], nome: 'Cansado' },
  amor:       { p: [1.0, 1.0, 0,    0,    0,    0],    c: '#F472B6', t: 6, b: ['linha', 0.8, 0.9],  nome: 'Amor' },
  piscadinha: { p: [1.0, 1.0, 0,    0,    0.3,  0],    c: '#2DD4BF', t: 9, b: ['lado', 0.8, 1],  nome: 'Piscadinha' },
  tonto:      { p: [0.85, 0.85, 0,  0,    0,    0],    c: '#C084FC', t: 3, b: ['onda', 0, 1.1],  nome: 'Tonto' },
  curioso:    { p: [1.0, 1.0, 0,    0,    0,    -0.03], c: '#2DD4BF', t: 0, b: ['o', 0, 0.6],  nome: 'Curioso' },
  dormindo:   { p: [1.05, 0.06, 0,  0,    0,    0.1],  c: '#818CF8', t: 5, b: ['o', 0, 0.5],  nome: 'Dormindo' },
};

// desenha os dois olhos. o = { emo, P (parametros atuais), cor, olhar, olharY, fechado (0..1), t (ms),
//                               nivel (voz 0..1), olhoMaior, inclina }
function desenhaOlhos(g, cx, cy, s, o) {
  const P = o.P, t = o.t || 0, emo = o.emo;
  const tam = s * 0.3 * (o.tam || 1);                                  // lado do quadrado
  const voz = Math.min(1, (o.nivel || 0) * 3);
  g.save();
  g.translate(cx, cy); g.rotate(o.inclina || 0); g.translate(-cx, -cy);
  g.shadowColor = o.cor; g.shadowBlur = s * 0.03; g.fillStyle = o.cor;
  for (const lado of [-1, 1]) {
    // pulsar natural: respira devagar parado e pulsa com a voz (dele falando ou da pessoa falando)
    const resp = o.respira === false ? 1 : 1 + Math.sin(t / 650) * 0.018;
    let w = tam * P[0] * resp * (1 + voz * 0.05), h = tam * P[1] * resp * (1 + voz * 0.12);
    if (emo === 'amor') { const k = 1 + Math.sin(t / 160) * 0.08; w *= k; h *= k; }
    if (o.olhoMaior) { const k = lado === 1 ? 1 + o.olhoMaior : 1 - o.olhoMaior * 0.4; w *= k; h *= k; }
    const persp = 1 + Math.max(-1, Math.min(1, o.olhar || 0)) * lado * 0.07;   // o olho do lado para onde olha fica um pouco maior
    w *= persp; h *= persp * (1 - (o.aperta || 0) * 0.1);                         // curioso: aperta um pouquinho
    const alc = o.alcance === undefined ? 1 : o.alcance;   // quanto os olhos andam pela tela
    let ex = cx + lado * s * 0.25 * (o.tam || 1) ** 0.5 + (o.olhar || 0) * s * (0.06 + 0.34 * alc);
    let ey = cy + P[5] * s + (o.olharY || 0) * s * (0.04 + 0.22 * alc);
    if (emo === 'tonto') { ex += Math.cos(t / 180 + (lado > 0 ? Math.PI : 0)) * s * 0.035; ey += Math.sin(t / 180 + (lado > 0 ? Math.PI : 0)) * s * 0.035; }
    if (emo === 'assustado') ex += Math.sin(t / 25) * s * 0.004;
    let fech = o.fechado || 0;
    if (emo === 'piscadinha' && lado === 1) fech = 0.93;
    h = Math.max(s * 0.016, h * (1 - fech));
    const r = Math.min(w, h) * 0.16;
    const x0 = ex - w / 2, y0 = ey - h / 2, m = s * 0.1;
    // recorte com as palpebras: a de cima e uma reta inclinada, a de baixo uma curva que sobe no meio
    const fora = lado;                                    // +1 = lado de fora do rosto fica a direita
    const hf = P[2] * h, hd = P[3] * h;
    const temCima = hf > 0.5 || hd > 0.5;
    const xE = x0 - m, xD = x0 + w + m;
    const yCima = x => {                                   // altura da palpebra de cima no ponto x
      if (!temCima) return y0 - m;
      const xf = ex + fora * w / 2, xd = ex - fora * w / 2, yf = y0 + hf, yd = y0 + hd;
      return yd + (yf - yd) * (x - xd) / (xf - xd);
    };
    g.save();
    g.beginPath();
    g.moveTo(xE, yCima(xE)); g.lineTo(xD, yCima(xD));
    if (P[4] > 0.01) {
      const sobe = P[4] * h;
      g.lineTo(xD, y0 + h - sobe * 0.35);
      g.quadraticCurveTo(ex, y0 + h - sobe * 1.7, xE, y0 + h - sobe * 0.35);
    } else { g.lineTo(xD, y0 + h + m); g.lineTo(xE, y0 + h + m); }
    g.closePath(); g.clip();
    rrect(g, x0, y0, w, h, r); g.fill();
    g.restore();
    if (emo === 'amor') {                                 // coracaozinho brilhando dentro do olho
      g.save(); g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.85)';
      const k = w * 0.22, hx = ex, hy = ey + k * 0.1;
      g.beginPath(); g.moveTo(hx, hy + k * 0.9);
      g.bezierCurveTo(hx - k * 1.6, hy - k * 0.2, hx - k * 0.6, hy - k * 1.3, hx, hy - k * 0.4);
      g.bezierCurveTo(hx + k * 0.6, hy - k * 1.3, hx + k * 1.6, hy - k * 0.2, hx, hy + k * 0.9); g.fill();
      g.restore();
    }
  }
  if (o.boca) desenhaBoca(g, cx, cy, s, o, voz);
  g.restore();
  if (emo === 'dormindo') {                               // Zzz subindo
    g.fillStyle = o.cor;
    for (let i = 0; i < 3; i++) {
      const f = ((t / 2200) + i / 3) % 1;
      g.globalAlpha = (1 - f) * 0.8; g.font = `bold ${Math.round(s * (0.05 + i * 0.018))}px system-ui`;
      g.fillText('Z', cx + s * 0.4 + f * s * 0.12, cy - s * 0.1 - f * s * 0.25);
    }
    g.globalAlpha = 1;
  }
}
function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

function desenhaBoca(g, cx, cy, s, o, voz) {
  const B = o.B || ['linha', 0.25, 1], t = o.t || 0;
  const w = s * 0.16 * B[2], y = cy + s * 0.27 + (o.P[5] || 0) * s * 0.5, c = B[1] * s * 0.045;
  g.save();
  g.strokeStyle = o.cor; g.fillStyle = o.cor; g.lineWidth = s * 0.026; g.lineCap = 'round'; g.lineJoin = 'round';
  g.shadowColor = o.cor; g.shadowBlur = s * 0.03;
  const abre = voz * s * 0.07 + (o.comendo ? Math.abs(Math.sin(t / 110)) * s * 0.05 : 0);
  if (B[0] === 'aberta' || abre > s * 0.012) {          // boca aberta (rindo ou falando)
    const fundo = Math.max(abre, B[0] === 'aberta' ? s * 0.06 : 0);
    g.beginPath(); g.moveTo(cx - w / 2, y);
    g.quadraticCurveTo(cx, y + c * 1.2, cx + w / 2, y);
    g.quadraticCurveTo(cx, y + c * 1.2 + fundo * 2, cx - w / 2, y);
    g.fill();
  } else if (B[0] === 'o') {
    const r = s * 0.03 * B[2] * (o.emo === 'dormindo' ? 1 + Math.sin(t / 900) * 0.2 : 1);
    g.beginPath(); g.ellipse(cx, y, r, r * 1.2, 0, 0, 7); g.stroke();
  } else if (B[0] === 'onda') {
    g.beginPath();
    for (let i = 0; i <= 20; i++) { const f = i / 20; g.lineTo(cx - w / 2 + f * w, y + Math.sin(f * Math.PI * 3 + (o.emo === 'tonto' ? t / 120 : 0)) * s * 0.014 - c * Math.sin(f * Math.PI)); }
    g.stroke();
  } else if (B[0] === 'lado') {                          // sorriso de canto (piscadinha)
    g.beginPath(); g.moveTo(cx - w / 2, y + s * 0.01); g.quadraticCurveTo(cx + w * 0.1, y + c * 1.5, cx + w / 2, y - s * 0.03); g.stroke();
  } else {
    g.beginPath(); g.moveTo(cx - w / 2, y); g.quadraticCurveTo(cx, y + c * 2, cx + w / 2, y); g.stroke();
  }
  g.restore();
}
