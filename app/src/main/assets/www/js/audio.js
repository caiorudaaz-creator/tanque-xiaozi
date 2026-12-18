// AUDIO: microfone -> Opus (16 kHz, 60 ms) e voz do XiaoZhi -> alto-falante (no Android, ou WebCodecs no navegador).
import { agora } from './ponte.js';
import { cfg, log, ouve } from './nucleo.js';

// ------------------------------------------------------------------ microfone
export const mic = {
  pronto: false, nivel: 0, envia: null,   // envia(Uint8Array) e ligado pela voz so enquanto ouve
  aoQuadro: null,                         // (pico 0..1) a cada 60 ms, sempre (escuta continua: interromper a fala)
  antes: [],                              // ultimos pedacos Opus (~0,5 s), para nao perder o comeco de quem interrompe
  vozNoBloco: [],                         // o porteiro de voz achou fala neste bloco? (na ordem dos pacotes do codificador)
  temVoz: false,                          // ha fala agora (porteiro aberto)
  silencio: null,                         // pacote Opus de silencio
  /** entrega e esvazia o que foi gravado logo antes (o comeco da frase de quem interrompeu) */
  preRoll() { const a = this.antes; this.antes = []; return a; },
  async inicia() {
    if (this.pronto) return;
    if (!window.AudioEncoder) throw new Error('Este celular não tem codificador de áudio: atualize o "Android System WebView" na Play Store.');
    const fluxo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: cfg.eco, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    if (cfg.eco) agora('altoFalante');
    let ctx; try { ctx = new AudioContext({ sampleRate: 16000 }); } catch (e) { ctx = new AudioContext(); }
    this.ctx = ctx;
    await ctx.audioWorklet.addModule('js/mic16k.js');
    const no = new AudioWorkletNode(ctx, 'mic16k'), mudo = ctx.createGain();
    mudo.gain.value = 0;
    const filtro = () => no.port.postMessage({ filtro: cfg.filtroRuido !== false, forca: cfg.filtroForca || 2 });
    filtro(); ouve('cfg', filtro);
    ctx.createMediaStreamSource(fluxo).connect(no); no.connect(mudo); mudo.connect(ctx.destination);
    let ts = 0;
    const enc = new AudioEncoder({
      output: pedaco => {
        const b = new Uint8Array(pedaco.byteLength); pedaco.copyTo(b);
        // porteiro de voz: com o servidor ouvindo, so manda o som quando tem fala; sem fala, manda silencio
        // (o servidor percebe o fim da frase e nao tenta entender TV, motor e ventilador)
        const porta = cfg.porteiroVoz === false || this.vozNoBloco.shift() !== false;
        if (this.envia && porta) {
          if (!this.estavaAberta && this.antes.length) { for (const a of this.antes) this.envia(a); this.antes = []; }   // o comeco da frase
          this.envia(b); this.estavaAberta = true;
        } else {
          if (this.envia && this.silencio) this.envia(this.silencio);
          this.estavaAberta = false;
          this.antes.push(b); if (this.antes.length > 8) this.antes.shift();
        }
        this.enviados = (this.enviados || 0) + (this.envia && porta ? 1 : 0); this.quadrosOuvindo = (this.quadrosOuvindo || 0) + (this.envia ? 1 : 0);
      },
      error: e => log('codificador:', String(e)),
    });
    enc.configure({ codec: 'opus', sampleRate: 16000, numberOfChannels: 1, bitrate: 32000, opus: { frameDuration: 60000, complexity: 8 } });
    // um pacote Opus de silencio, para mandar no lugar do barulho quando o porteiro esta fechado
    const encSil = new AudioEncoder({ output: p => { if (!this.silencio) { const b = new Uint8Array(p.byteLength); p.copyTo(b); this.silencio = b; } }, error: () => { } });
    encSil.configure({ codec: 'opus', sampleRate: 16000, numberOfChannels: 1, bitrate: 32000, opus: { frameDuration: 60000 } });
    for (let i = 0; i < 3; i++) { const z = new AudioData({ format: 'f32', sampleRate: 16000, numberOfFrames: 960, numberOfChannels: 1, timestamp: i * 60000, data: new Float32Array(960) }); encSil.encode(z); z.close(); }
    encSil.flush().then(() => encSil.close()).catch(() => { });
    no.port.onmessage = ev => {
      const pcm = ev.data.b; this.temVoz = ev.data.v; this.vozNoBloco.push(ev.data.v);
      let m = 0; for (let i = 0; i < pcm.length; i += 8) m = Math.max(m, Math.abs(pcm[i]));
      this.nivel = this.nivel * 0.6 + m * 0.4;
      if (this.aoQuadro) try { this.aoQuadro(m); } catch (e) { }
      const d = new AudioData({ format: 'f32', sampleRate: 16000, numberOfFrames: 960, numberOfChannels: 1, timestamp: ts, data: pcm });
      ts += 60000; enc.encode(d); d.close();
    };
    if (ctx.state === 'suspended') ctx.resume();
    this.pronto = true;
    log('microfone pronto', ctx.sampleRate + ' Hz');
  },
};

// ------------------------------------------------------------------ voz que sai
/** bipe curtinho de "pode falar" (no mesmo audio do microfone, que ja esta ligado) */
export function bipe() {
  const ctx = mic.ctx; if (!ctx) return;
  try {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.frequency.setValueAtTime(880, t); o.frequency.linearRampToValueAtTime(1320, t + 0.09);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.15);
  } catch (e) { }
}
export const saida = {
  nativa: false, ctx: null, dec: null, ts: 0, prox: 0, fontes: new Set(), pendentes: 0, an: null, buf: null, taxa: 24000,
  inicia(taxa) {
    this.taxa = taxa || 24000;
    this.nativa = cfg.vozNativa && agora('vozLiga') === 'ok';
    if (this.nativa || this.ctx) return;
    this.ctx = new AudioContext();
    this.an = this.ctx.createAnalyser(); this.an.fftSize = 512; this.buf = new Float32Array(512);
    this.an.connect(this.ctx.destination);
    this.abreDecodificador();
  },
  abreDecodificador() {
    if (!window.AudioDecoder) return;
    this.dec = new AudioDecoder({ output: d => this.toca(d), error: e => log('decodificador:', String(e)) });
    this.dec.configure({ codec: 'opus', sampleRate: this.taxa, numberOfChannels: 1 });
  },
  /** pacote Opus (so quando a voz nao e nativa) */
  pacote(bytes) {
    if (this.nativa || !this.dec || this.bloqueada) return;
    if (this.dec.state !== 'configured') this.abreDecodificador();
    this.pendentes++;
    this.dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: this.ts, data: bytes }));
    this.ts += 60000;
  },
  toca(d) {
    this.pendentes = Math.max(0, this.pendentes - 1);
    const n = d.numberOfFrames, pcm = new Float32Array(n);
    d.copyTo(pcm, { planeIndex: 0, format: 'f32-planar' });
    const b = this.ctx.createBuffer(1, n, d.sampleRate); d.close();
    b.copyToChannel(pcm, 0);
    const f = this.ctx.createBufferSource(); f.buffer = b; f.connect(this.an);
    const t = this.ctx.currentTime;
    if (this.prox < t + 0.03) this.prox = t + 0.25;   // comeco de frase: junta um pouco antes de tocar
    f.start(this.prox); this.prox += b.duration;
    this.fontes.add(f); f.onended = () => this.fontes.delete(f);
  },
  aceita(sim) { if (this.nativa) agora('vozAceita', { sim }); },
  /** o app cortou a resposta da IA: nada dela toca (nem o comecinho) ate liberar de novo */
  bloqueada: false,
  segura(sim) {
    if (this.bloqueada === sim) return;
    this.bloqueada = sim;
    if (this.nativa) agora('vozSegura', { sim }); else if (sim) this.cala();
  },
  cala() {
    if (this.nativa) { agora('vozCala'); return; }
    for (const f of this.fontes) try { f.onended = null; f.stop(); } catch (e) { }
    this.fontes.clear(); this.prox = 0; this.pendentes = 0;
    if (this.dec) try { this.dec.reset(); this.dec.configure({ codec: 'opus', sampleRate: this.taxa, numberOfChannels: 1 }); } catch (e) { }
  },
  estado() {   // guardado por 80 ms: a ponte sincrona e cara e o rosto/vontades perguntam muito
    const t = performance.now();
    if (this._est && t - this._tEst < 80) return this._est;
    this._tEst = t; return (this._est = this._estado());
  },
  _estado() {
    if (this.nativa) { try { return JSON.parse(agora('vozEstado')); } catch (e) { return { tocando: false, nivel: 0 }; } }
    let nivel = 0;
    if (this.an && this.fontes.size) { this.an.getFloatTimeDomainData(this.buf); for (const v of this.buf) nivel = Math.max(nivel, Math.abs(v)); }
    return { tocando: this.fontes.size > 0 || this.pendentes > 0, nivel };
  },
};
