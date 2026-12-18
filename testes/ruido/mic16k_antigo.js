// Junta o som do microfone em blocos de 60 ms a 16 kHz (960 amostras), reamostrando se precisar.
// Filtro de ruido (alem do do Android): corta o ronco grave das esteiras e do motor (passa-altas ~120 Hz)
// e abaixa o chiado constante entre as palavras (porta suave: aprende o nivel do ruido de fundo sozinho).
class Mic16k extends AudioWorkletProcessor {
  constructor() {
    super(); this.passo = sampleRate / 16000; this.pos = 0; this.ant = 0; this.bloco = new Float32Array(960); this.n = 0;
    this.filtro = true; this.forca = 2;
    // passa-altas biquad 120 Hz a 16 kHz (Butterworth)
    const w = 2 * Math.PI * 120 / 16000, cs = Math.cos(w), al = Math.sin(w) / Math.SQRT2, a0 = 1 + al;
    this.b0 = (1 + cs) / 2 / a0; this.b1 = -(1 + cs) / a0; this.b2 = this.b0; this.a1 = -2 * cs / a0; this.a2 = (1 - al) / a0;
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
    this.env = 0; this.piso = 0.003; this.ganho = 1;
    this.port.onmessage = e => { if ('filtro' in e.data) this.filtro = !!e.data.filtro; if (e.data.forca) this.forca = e.data.forca; };
  }
  limpa(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    const a = Math.abs(y);
    this.env = a > this.env ? this.env + (a - this.env) * 0.2 : this.env + (a - this.env) * 0.002;   // sobe rapido, desce devagar
    // piso do ruido: segue o envelope para baixo rapido e para cima bem devagar (fala nao conta como ruido)
    this.piso = this.env < this.piso ? this.piso + (this.env - this.piso) * 0.01 : this.piso + (this.env - this.piso) * 0.00002;
    if (this.piso < 0.0005) this.piso = 0.0005;
    const limiar = this.piso * (1.8 + this.forca * 0.8), minimo = [0.5, 0.3, 0.15, 0.08][this.forca] || 0.15;
    const alvo = this.env > limiar ? 1 : Math.max(minimo, this.env / limiar);
    this.ganho += (alvo - this.ganho) * (alvo > this.ganho ? 0.05 : 0.0015);   // abre na hora (nao come o comeco da palavra), fecha devagar
    return y * this.ganho;
  }
  process(entradas) {
    const c = entradas[0] && entradas[0][0];
    if (!c) return true;
    while (this.pos < c.length) {
      const i = Math.floor(this.pos), f = this.pos - i, a = i === 0 ? this.ant : c[i - 1], b = c[i];
      const s = this.passo === 1 ? b : a + (b - a) * f;
      this.bloco[this.n++] = this.filtro ? this.limpa(s) : s;
      if (this.n === 960) { this.port.postMessage(this.bloco, [this.bloco.buffer]); this.bloco = new Float32Array(960); this.n = 0; }
      this.pos += this.passo;
    }
    this.pos -= c.length; this.ant = c[c.length - 1];
    return true;
  }
}
registerProcessor('mic16k', Mic16k);
