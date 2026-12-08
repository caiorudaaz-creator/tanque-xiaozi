// Junta o som do microfone em blocos de 60 ms a 16 kHz (960 amostras), reamostrando se precisar.
class Mic16k extends AudioWorkletProcessor {
  constructor() { super(); this.passo = sampleRate / 16000; this.pos = 0; this.ant = 0; this.bloco = new Float32Array(960); this.n = 0; }
  process(entradas) {
    const c = entradas[0] && entradas[0][0];
    if (!c) return true;
    while (this.pos < c.length) {
      const i = Math.floor(this.pos), f = this.pos - i, a = i === 0 ? this.ant : c[i - 1], b = c[i];
      this.bloco[this.n++] = this.passo === 1 ? b : a + (b - a) * f;
      if (this.n === 960) { this.port.postMessage(this.bloco, [this.bloco.buffer]); this.bloco = new Float32Array(960); this.n = 0; }
      this.pos += this.passo;
    }
    this.pos -= c.length; this.ant = c[c.length - 1];
    return true;
  }
}
registerProcessor('mic16k', Mic16k);
