// Junta o som do microfone em blocos de 60 ms a 16 kHz (960 amostras), reamostrando se precisar.
// Filtro de ruido (alem do do Android), pensado para o reconhecimento de fala do XiaoZhi:
//  1) passa-altas ~100 Hz: tira o ronco grave das esteiras e do motor;
//  2) supressao espectral (STFT 512 / passo 256): aprende o espectro do ruido de fundo constante
//     (motor, ventilador, chiado, TV baixa) por "minimos" de cada faixa e tira so ele, faixa por faixa,
//     com ganho suavizado (decision-directed) para nao deixar som "metalico";
//  3) foco em quem esta perto: voz bem mais baixa que a voz mais forte dos ultimos segundos (alguem longe,
//     conversa no fundo) e abaixada um pouco, para o servidor entender quem fala com o robo.
// Nunca zera o som: o piso de ganho mantem um pouco do fundo (o reconhecimento entende melhor assim).
const N = 512, H = 256, NB = N / 2 + 1;
let LIMIAR_FOCO = 0.2;   // ~7 dB abaixo da voz mais forte recente
if (typeof globalThis !== 'undefined' && globalThis.LIMIAR_FOCO_TESTE) LIMIAR_FOCO = globalThis.LIMIAR_FOCO_TESTE;

// FFT radix-2 in-place (re, im)
function fft(re, im, inversa) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (inversa ? 2 : -2) * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  if (inversa) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

class Limpador {
  constructor() {
    this.jan = new Float32Array(N);
    for (let i = 0; i < N; i++) this.jan[i] = Math.sqrt(0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));   // raiz de Hann (analise e sintese)
    this.ent = new Float32Array(N); this.nEnt = N - H;            // janela de entrada (desliza H)
    this.sai = new Float32Array(N);                               // soma das saidas sobrepostas
    this.fila = []; this.pronto = new Float32Array(0); this.lidos = 0;
    this.re = new Float64Array(N); this.im = new Float64Array(N);
    this.ruido = new Float64Array(NB).fill(1e-7);                 // espectro do ruido (potencia por faixa)
    this.suave = new Float64Array(NB).fill(1e-7);                 // potencia suavizada (para achar o minimo)
    this.minimo = new Float64Array(NB).fill(1e9); this.minAnt = new Float64Array(NB).fill(1e9);
    this.ganhoAnt = new Float64Array(NB).fill(1); this.potAnt = new Float64Array(NB).fill(0);
    this.quadros = 0;
    this.picoVoz = 1e-6;                                          // energia da voz mais forte recente (foco em quem esta perto)
    this.ganhoFoco = 1;
    // passa-altas biquad 100 Hz a 16 kHz (Butterworth)
    const w = 2 * Math.PI * 100 / 16000, cs = Math.cos(w), al = Math.sin(w) / Math.SQRT2, a0 = 1 + al;
    this.b0 = (1 + cs) / 2 / a0; this.b1 = -(1 + cs) / a0; this.b2 = this.b0; this.a1 = -2 * cs / a0; this.a2 = (1 - al) / a0;
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
    this.forca = 2; this.foco = true;
  }
  passaAltas(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
  /** uma amostra entra, uma sai (atrasada de N-H amostras = 16 ms) */
  amostra(x) {
    this.ent[this.nEnt++] = this.passaAltas(x);
    if (this.nEnt === N) { this.quadro(); this.ent.copyWithin(0, H); this.nEnt = N - H; this.lidos = 0; }
    return this.lidos < H ? this.pronto[this.lidos++] || 0 : 0;
  }
  quadro() {
    const { re, im, jan } = this;
    for (let i = 0; i < N; i++) { re[i] = this.ent[i] * jan[i]; im[i] = 0; }
    fft(re, im, false);
    const piso = [0.35, 0.3, 0.2, 0.12][this.forca] || 0.2, sobra = [1, 1.2, 1.6, 2.2][this.forca] || 1.6;
    this.quadros++;
    // a cada ~1,5 s o minimo recomeca (segue ruido que muda devagar, ex.: motor ligou)
    const troca = this.quadros % 94 === 0;
    let energiaVoz = 0, energiaTotal = 0;
    for (let k = 0; k < NB; k++) {
      const p = re[k] * re[k] + im[k] * im[k];
      energiaTotal += p;
      this.suave[k] = this.quadros < 3 ? p : 0.8 * this.suave[k] + 0.2 * p;
      this.minimo[k] = Math.min(this.minimo[k], this.suave[k]);
      if (troca) { this.minAnt[k] = this.minimo[k]; this.minimo[k] = this.suave[k]; }
      const minimo = Math.min(this.minimo[k], this.minAnt[k]) * 1.5;   // o minimo subestima o ruido medio
      // ruido: segue o minimo; no comeco aprende rapido
      const a = this.quadros < 30 ? 0.5 : 0.92;
      this.ruido[k] = a * this.ruido[k] + (1 - a) * Math.min(minimo, p);
      if (this.ruido[k] < minimo * 0.5) this.ruido[k] = minimo * 0.5;
      // ganho de Wiener com SNR a priori "decision-directed" (som natural, sem chiado metalico)
      const n = this.ruido[k] * sobra + 1e-12;
      const post = p / n;
      const prio = 0.96 * (this.ganhoAnt[k] * this.ganhoAnt[k] * this.potAnt[k]) / n + 0.04 * Math.max(post - 1, 0);
      let g = prio / (1 + prio);
      if (g < piso) g = piso;
      this.ganhoAnt[k] = g; this.potAnt[k] = p;
      re[k] *= g; im[k] *= g;
      if (k > 0 && k < NB - 1) { re[N - k] *= g; im[N - k] *= g; }
      if (k >= 10 && k <= 110) energiaVoz += p * g * g;              // ~300 Hz a 3,4 kHz
    }
    // foco em quem esta perto: compara com a voz mais forte dos ultimos ~4 s
    let gf = 1;
    if (this.foco) {
      this.envVoz = 0.8 * (this.envVoz || 0) + 0.2 * energiaVoz;      // ~80 ms: silaba inteira, nao cada consoante
      this.picoVoz = Math.max(this.envVoz, this.picoVoz * 0.996);      // a voz mais forte dos ultimos segundos
      const rel = this.envVoz / (this.picoVoz + 1e-12);                // 1 = tao forte quanto a voz mais forte
      const alvo = rel > LIMIAR_FOCO ? 1 : Math.max(0.4, Math.sqrt(rel / LIMIAR_FOCO));   // bem mais baixa: abaixa ate -8 dB
      this.ganhoFoco += (alvo - this.ganhoFoco) * (alvo > this.ganhoFoco ? 0.5 : 0.15);
      gf = this.ganhoFoco;
    }
    fft(re, im, true);
    const out = new Float32Array(H);
    for (let i = 0; i < N; i++) this.sai[i] += re[i] * jan[i] * gf;
    out.set(this.sai.subarray(0, H));
    this.sai.copyWithin(0, H); this.sai.fill(0, N - H);
    this.pronto = out;
  }
}

class Mic16k extends (typeof AudioWorkletProcessor !== 'undefined' ? AudioWorkletProcessor : class { constructor() { this.port = { postMessage() { }, onmessage: null }; } }) {
  constructor() {
    super(); this.passo = sampleRate / 16000; this.pos = 0; this.ant = 0; this.bloco = new Float32Array(960); this.n = 0;
    this.filtro = true; this.limpa = new Limpador();
    this.port.onmessage = e => {
      if ('filtro' in e.data) this.filtro = !!e.data.filtro;
      if (e.data.forca) this.limpa.forca = e.data.forca;
      if ('foco' in e.data) this.limpa.foco = !!e.data.foco;
    };
  }
  process(entradas) {
    const c = entradas[0] && entradas[0][0];
    if (!c) return true;
    while (this.pos < c.length) {
      const i = Math.floor(this.pos), f = this.pos - i, a = i === 0 ? this.ant : c[i - 1], b = c[i];
      const s = this.passo === 1 ? b : a + (b - a) * f;
      this.bloco[this.n++] = this.filtro ? this.limpa.amostra(s) : s;
      if (this.n === 960) { this.port.postMessage(this.bloco, [this.bloco.buffer]); this.bloco = new Float32Array(960); this.n = 0; }
      this.pos += this.passo;
    }
    this.pos -= c.length; this.ant = c[c.length - 1];
    return true;
  }
}
if (typeof registerProcessor !== 'undefined') registerProcessor('mic16k', Mic16k);
if (typeof globalThis !== 'undefined') globalThis.Limpador16k = Limpador;
