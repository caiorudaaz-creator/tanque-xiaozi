// uso: node filtra.mjs entrada.f32 saida.f32 modo(antigo1|antigo2|novo1|novo2|novo3|novo2semfoco)
import fs from 'fs';
const [, , ent, sai, modo] = process.argv;
globalThis.sampleRate = 16000;
let Classe = null;
globalThis.registerProcessor = (n, c) => { Classe = c; };
globalThis.AudioWorkletProcessor = class { constructor() { this.port = { postMessage() { } }; } };
const arq = modo.startsWith('antigo') ? new URL('./mic16k_antigo.js', import.meta.url).pathname : new URL('../../app/src/main/assets/www/js/mic16k.js', import.meta.url).pathname;
await import(arq + '?' + Math.random());
const x = new Float32Array(fs.readFileSync(ent).buffer.slice(0));
const y = new Float32Array(x.length);
const forca = +modo.replace(/\D/g, '');
if (modo.startsWith('antigo')) {
  const p = new Classe(); p.forca = forca;
  for (let i = 0; i < x.length; i++) y[i] = p.limpa(x[i]);
} else {
  const l = new globalThis.Limpador16k(); l.forca = forca; l.foco = !modo.includes('semfoco');
  const atraso = 511;
  const tmp = new Float32Array(x.length + atraso);
  for (let i = 0; i < x.length + atraso; i++) tmp[i] = l.amostra(i < x.length ? x[i] : 0);
  y.set(tmp.subarray(atraso, atraso + x.length));
}
fs.writeFileSync(sai, Buffer.from(y.buffer));
