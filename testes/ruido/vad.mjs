// uso: node vad.mjs arquivo.f32 inicioFala fimFala  -> JSON com % de quadros de 60 ms que o porteiro deixaria passar
// no trecho so de ruido (antes da fala, depois de 1 s aprendendo) e no trecho da fala
import fs from 'fs';
globalThis.sampleRate = 16000; globalThis.registerProcessor = () => { };
await import(new URL('../../app/src/main/assets/www/js/mic16k.js', import.meta.url).pathname);
const [, , arq, ini, fim] = process.argv;
const x = new Float32Array(fs.readFileSync(arq).buffer.slice(0));
const l = new globalThis.Limpador16k(); l.forca = 1;
let r = { ruido: [0, 0], fala: [0, 0] }, aberto = false;
for (let i = 0; i < x.length; i++) {
  l.amostra(x[i]); if (l.aberto) aberto = true;
  if ((i + 1) % 960 === 0) {
    const meio = i - 480 - 512;   // centro do bloco, descontando o atraso do filtro
    const reg = meio > 16000 && meio < +ini - 4000 ? 'ruido' : meio >= +ini && meio < +fim ? 'fala' : null;
    if (reg) { r[reg][1]++; if (aberto) r[reg][0]++; }
    aberto = l.aberto;
  }
}
console.log(JSON.stringify({ ruido: r.ruido[1] ? r.ruido[0] / r.ruido[1] : 0, fala: r.fala[1] ? r.fala[0] / r.fala[1] : 0 }));
