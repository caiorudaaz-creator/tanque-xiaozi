// Rastreador de aparencia (estilo CamShift): guarda as cores do objeto que mostraram (histograma de matiz e
// saturacao, descontando as cores do fundo em volta) e acha o objeto em cada quadro da camera por mean-shift.
// E leve (imagem de 160x120) e roda a cada quadro; o detector de objetos so confirma de vez em quando.
// Coordenadas: 0..1 na imagem da camera (sem a inversao de lado; quem usa faz a inversao).
// (veio do app 1.x, onde seguia objetos melhor)
const LW = 160, LH = 120, HB = 16, SB = 6, NB = HB * SB;
const tela = document.createElement('canvas'); tela.width = LW; tela.height = LH;
const tg = tela.getContext('2d', { willReadFrequently: true });
let bins = new Int16Array(LW * LH);   // bin de cor de cada pixel do quadro atual (-1 = sem cor: muito escuro/cinza)

function binDe(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
  if (mx < 35) return -1;                                 // escuro demais: a cor nao e confiavel
  const s = mx ? c / mx : 0;
  if (s < 0.12) return HB * SB - 1 - (mx > 170 ? 0 : 1);  // cinzas/brancos ficam em 2 bins proprios (no fim)
  let h = mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4;
  if (h < 0) h += 6;
  const hb = Math.min(HB - 1, (h / 6 * HB) | 0), sb = Math.min(SB - 3, ((s - 0.12) / 0.88 * (SB - 2)) | 0);
  return hb * SB + sb;
}
function leQuadro(video) {
  tg.drawImage(video, 0, 0, LW, LH);
  const d = tg.getImageData(0, 0, LW, LH).data;
  for (let i = 0, k = 0; k < LW * LH; i += 4, k++) bins[k] = binDe(d[i], d[i + 1], d[i + 2]);
}
function histograma(cx, cy, w, h) {                       // com peso maior no meio (kernel de Epanechnikov)
  const H = new Float32Array(NB);
  const x0 = Math.max(0, Math.round(cx - w / 2)), x1 = Math.min(LW - 1, Math.round(cx + w / 2));
  const y0 = Math.max(0, Math.round(cy - h / 2)), y1 = Math.min(LH - 1, Math.round(cy + h / 2));
  let tot = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const b = bins[y * LW + x]; if (b < 0) continue;
    const dx = (x - cx) / (w / 2), dy = (y - cy) / (h / 2), k = 1 - dx * dx - dy * dy; if (k <= 0) continue;
    H[b] += k; tot += k;
  }
  if (tot) for (let i = 0; i < NB; i++) H[i] /= tot;
  return H;
}
function contagem(cx, cy, w, h) {                        // quantos pixels de cada cor na caixa
  const C = new Float32Array(NB);
  const x0 = Math.max(0, Math.round(cx - w / 2)), x1 = Math.min(LW - 1, Math.round(cx + w / 2));
  const y0 = Math.max(0, Math.round(cy - h / 2)), y1 = Math.min(LH - 1, Math.round(cy + h / 2));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const b = bins[y * LW + x]; if (b >= 0) C[b]++; }
  return C;
}
const lim01 = v => Math.max(0, Math.min(1, v));
const bhatt = (a, b) => { let s = 0; for (let i = 0; i < NB; i++) s += Math.sqrt(a[i] * b[i]); return s; };

export const R = { ativo: false, x: 0.5, y: 0.5, w: 0.2, h: 0.2, conf: 0, ok: false, nome: null, ultBom: 0, perdido: false };
let modelo = null, peso = null, ref = 0;

// guarda a aparencia do objeto que esta na caixa (coordenadas 0..1 da imagem)
R.aprende = function (video, cx, cy, w, h, nome) {
  leQuadro(video);
  const X = cx * LW, Y = cy * LH, W = Math.max(8, w * LW), Hh = Math.max(8, h * LH);
  const obj = histograma(X, Y, W, Hh), dentro = contagem(X, Y, W, Hh), fora = contagem(X, Y, Math.min(LW, W * 2.4), Math.min(LH, Hh * 2.4));
  modelo = obj;
  // peso de cada cor: so as cores que aparecem bem mais no objeto do que no anel de fundo em volta dele
  let nd = 0, nf = 0; const anel = new Float32Array(NB);
  for (let i = 0; i < NB; i++) { anel[i] = Math.max(0, fora[i] - dentro[i]); nd += dentro[i]; nf += anel[i]; }
  peso = new Float32Array(NB); const mx = Math.max(...obj);
  for (let i = 0; i < NB; i++) {
    const po = dentro[i] / Math.max(1, nd), pf = anel[i] / Math.max(1, nf), razao = po / Math.max(0.002, pf);
    peso[i] = po > 0.01 ? lim01((razao - 1.5) / 4) * Math.sqrt(obj[i] / mx) : 0;
  }
  Object.assign(R, { ativo: true, x: cx, y: cy, w: Math.max(0.05, w), h: Math.max(0.05, h), conf: 1, ok: true, nome: nome || null, ultBom: Date.now(), perdido: false });
  ref = 0; ref = media(X, Y, W, Hh) || 0.01;
  return true;
};
// "segue esse objeto" sem o detector saber o que e: acha a mancha de cor que se destaca no meio da imagem
// (cores que estao no centro e quase nao aparecem em volta) e usa o contorno dela como caixa do objeto.
// Assim nao gruda no movel ou na parede que esta atras do objeto.
R.aprendeCentro = function (video, px = 0.5, py = 0.5) {   // px, py: onde tocaram na imagem (padrao: meio)
  leQuadro(video);
  const CX = px * LW, CY = py * LH, cw = LW * 0.18, ch = LH * 0.22;
  const dentro = contagem(CX, CY, cw, ch), fora = contagem(CX, CY, cw * 3.2, ch * 3.2);
  let nd = 0, nf = 0; const anel = new Float32Array(NB);
  for (let i = 0; i < NB; i++) { anel[i] = Math.max(0, fora[i] - dentro[i]); nd += dentro[i]; nf += anel[i]; }
  const w = new Float32Array(NB); let mx = 0;
  for (let i = 0; i < NB; i++) {
    const po = dentro[i] / Math.max(1, nd), pf = anel[i] / Math.max(1, nf);
    w[i] = po > 0.03 ? lim01((po / Math.max(0.002, pf) - 2) / 6) * Math.sqrt(po) : 0; if (w[i] > mx) mx = w[i];
  }
  let caixa = null;
  if (mx > 0) {
    const lim = mx * 0.6, marca = new Uint8Array(LW * LH);
    // semente: o pixel mais forte perto do centro
    let sem = -1, sw = 0;
    for (let y = Math.round(CY - ch / 2); y <= Math.round(CY + ch / 2); y++) for (let x = Math.round(CX - cw / 2); x <= Math.round(CX + cw / 2); x++) {
      const b = bins[y * LW + x]; if (b >= 0 && w[b] > sw) { sw = w[b]; sem = y * LW + x; }
    }
    if (sem >= 0 && sw >= lim) {
      const fila = [sem]; marca[sem] = 1; let x0 = LW, x1 = 0, y0 = LH, y1 = 0, n = 0;
      while (fila.length && n < LW * LH * 0.5) {
        const k = fila.pop(), x = k % LW, y = (k / LW) | 0; n++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= LW || ny >= LH) continue;
          const kk = ny * LW + nx; if (marca[kk]) continue; marca[kk] = 1;
          const b = bins[kk]; if (b >= 0 && w[b] >= lim) fila.push(kk);
        }
      }
      const bw = (x1 - x0 + 1) / LW, bh = (y1 - y0 + 1) / LH;
      if (n >= 12 && bw < 0.6 && bh < 0.7) caixa = { cx: (x0 + x1 + 1) / 2 / LW, cy: (y0 + y1 + 1) / 2 / LH, w: bw, h: bh };
    }
  }
  if (!caixa) caixa = { cx: px, cy: py, w: 0.2, h: 0.24 };
  R.aprende(video, caixa.cx, caixa.cy, Math.max(0.06, caixa.w), Math.max(0.06, caixa.h), null);
  return caixa;
};
R.esquece = () => { R.ativo = false; modelo = peso = null; };
function media(cx, cy, w, h) {                            // peso medio das cores dentro da janela
  let s = 0, n = 0;
  const x0 = Math.max(0, Math.round(cx - w / 2)), x1 = Math.min(LW - 1, Math.round(cx + w / 2));
  const y0 = Math.max(0, Math.round(cy - h / 2)), y1 = Math.min(LH - 1, Math.round(cy + h / 2));
  for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) { const b = bins[y * LW + x]; s += b >= 0 ? peso[b] : 0; n++; }
  return n ? s / n : 0;
}
function meanShift(cx, cy, w, h) {
  for (let it = 0; it < 10; it++) {
    let sx = 0, sy = 0, s = 0;
    const x0 = Math.max(0, Math.round(cx - w / 2)), x1 = Math.min(LW - 1, Math.round(cx + w / 2));
    const y0 = Math.max(0, Math.round(cy - h / 2)), y1 = Math.min(LH - 1, Math.round(cy + h / 2));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const b = bins[y * LW + x]; if (b < 0) continue; const p = peso[b]; if (p) { sx += p * x; sy += p * y; s += p; } }
    if (s < 1e-3) break;
    const nx = sx / s, ny = sy / s, mv = Math.hypot(nx - cx, ny - cy);
    cx = nx; cy = ny;
    if (mv < 0.5) break;
  }
  return { cx, cy, conf: Math.min(1.5, media(cx, cy, w, h) / ref) };
}
// um passo por quadro: segue o objeto; se perdeu, procura pela imagem toda (algumas janelas)
R.passo = function (video) {
  if (!R.ativo || !peso) return R;
  leQuadro(video);
  const W = R.w * LW, H = R.h * LH;
  let m = meanShift(R.x * LW, R.y * LH, W, H);
  if (m.conf < 0.5) {                                     // perdeu: tenta varias posicoes da imagem
    let melhor = m;
    for (let gy = 0.25; gy <= 0.75; gy += 0.25) for (let gx = 0.15; gx <= 0.85; gx += 0.175) {
      const t = meanShift(gx * LW, gy * LH, W, H); if (t.conf > melhor.conf) melhor = t;
    }
    m = melhor;
  }
  R.conf = R.conf * 0.4 + m.conf * 0.6;
  R.ok = R.conf > 0.5 && m.conf > 0.4;
  if (R.ok) { R.x = m.cx / LW; R.y = m.cy / LH; R.ultBom = Date.now(); }
  R.perdido = !R.ok && Date.now() - R.ultBom > 600;
  return R;
};
// o detector achou caixas: confirma qual e o nosso objeto (cor parecida e perto de onde estava) e corrige o tamanho
R.confirma = function (caixas) {
  if (!R.ativo || !modelo || !caixas.length) return null;
  let best = null, bs = 0;
  for (const c of caixas) {
    const sim = bhatt(modelo, histograma(c.cx * LW, c.cy * LH, c.w * LW, c.h * LH));
    const perto = R.ok ? Math.max(0, 1 - Math.hypot(c.cx - R.x, c.cy - R.y) * 2) : 0.5;
    const nota = sim * 0.75 + perto * 0.25;
    if (sim > 0.5 && nota > bs) { bs = nota; best = c; }
  }
  if (!best) return null;
  R.x = best.cx; R.y = best.cy; R.w = R.w * 0.6 + best.w * 0.4; R.h = R.h * 0.6 + best.h * 0.4;
  R.conf = Math.max(R.conf, 0.8); R.ok = true; R.ultBom = Date.now(); R.perdido = false;
  // aprende devagar com a luz do lugar
  const novo = histograma(best.cx * LW, best.cy * LH, best.w * LW, best.h * LH);
  for (let i = 0; i < NB; i++) modelo[i] = modelo[i] * 0.95 + novo[i] * 0.05;
  return best;
};
