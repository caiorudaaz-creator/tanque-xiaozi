// Junta o som do microfone em blocos de 60 ms a 16 kHz (960 amostras) e manda para a pagina.
class Mic16k extends AudioWorkletProcessor {
  constructor() {
    super();
    this.passo = sampleRate / 16000;   // quantas amostras de entrada por amostra de saida
    this.pos = 0;                      // posicao fracionaria dentro da entrada
    this.ant = 0;                      // ultima amostra do bloco anterior (para interpolar)
    this.buf = new Float32Array(960);
    this.n = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    if (this.passo === 1) {
      for (let i = 0; i < ch.length; i++) this.poe(ch[i]);
    } else {
      // reamostragem linear simples (o audio do celular costuma vir a 48 kHz)
      while (this.pos < ch.length) {
        const i = Math.floor(this.pos), f = this.pos - i;
        const a = i === 0 ? this.ant : ch[i - 1], b = ch[i];
        this.poe(a + (b - a) * f);
        this.pos += this.passo;
      }
      this.pos -= ch.length;
      this.ant = ch[ch.length - 1];
    }
    return true;
  }
  poe(v) {
    this.buf[this.n++] = v;
    if (this.n === 960) {
      this.port.postMessage(this.buf, [this.buf.buffer]);
      this.buf = new Float32Array(960);
      this.n = 0;
    }
  }
}
registerProcessor('mic16k', Mic16k);
