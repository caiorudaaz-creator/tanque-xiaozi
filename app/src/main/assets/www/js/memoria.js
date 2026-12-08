// MEMORIA PERMANENTE: pessoas (rosto e o que contaram), lugares das coisas no mapa e fatos.
// Fica no celular e tem uma copia em Downloads/Amiguinho/memoria_amiguinho.json (sobrevive a desinstalar o app).
import { agora } from './ponte.js';
import { guarda, guardado, log, simples, avisa } from './nucleo.js';

const VAZIA = () => ({ versao: 2, pessoas: {}, lugares: {}, fatos: [], criada: Date.now() });
const m = Object.assign(VAZIA(), guardado('memoria', {}));
let timerCopia = 0;

// vindo do app 1.x: traz os rostos e o que as pessoas contaram, e os fatos guardados (o mapa antigo nao serve: outra referencia)
if (!m.veioDo1) {
  try {
    for (const p of JSON.parse(localStorage.getItem('pessoas') || '[]')) {
      if (!p || !p.nome) continue;
      const k = simples(p.nome);
      m.pessoas[k] = m.pessoas[k] || { nome: p.nome, rostos: [], fatos: [], visto: p.ultima || 0, vezes: p.visitas || 0 };
      if (Array.isArray(p.d)) m.pessoas[k].rostos = p.d.slice(-12);
      if (Array.isArray(p.fatos)) m.pessoas[k].fatos = p.fatos.map(f => typeof f === 'string' ? f : f && (f.txt || f.texto)).filter(Boolean);
    }
    const antiga = JSON.parse(localStorage.getItem('memoriaPropria') || 'null');
    if (antiga && Array.isArray(antiga.fatos)) for (const f of antiga.fatos) if (f && f.txt) m.fatos.push({ texto: f.txt, quando: f.t || Date.now() });
  } catch (e) { }
  m.veioDo1 = true;
  guarda('memoria', m);
}

function salva() {
  guarda('memoria', m);
  avisa('memoria', m);
  clearTimeout(timerCopia);
  timerCopia = setTimeout(() => { const onde = agora('memoriaGuarda', { json: JSON.stringify(m) }); if (!onde) log('não consegui gravar a cópia da memória'); }, 3000);
}
const chave = nome => simples(nome).replace(/^(o|a|os|as) /, '');

export const memoria = {
  dados: m,
  vazia: () => !Object.keys(m.pessoas).length && !Object.keys(m.lugares).length && !m.fatos.length,

  // ---------------- pessoas
  pessoa(nome) {
    const k = chave(nome);
    if (!m.pessoas[k]) m.pessoas[k] = { nome: String(nome).trim(), rostos: [], fatos: [], visto: 0, vezes: 0 };
    return m.pessoas[k];
  },
  pessoas: () => Object.values(m.pessoas),
  guardaRosto(nome, descritores) { const p = this.pessoa(nome); p.rostos = p.rostos.concat(descritores).slice(-12); salva(); },
  quemTemRosto(d) {
    let melhor = '', menor = 0.5;
    for (const p of Object.values(m.pessoas)) for (const r of p.rostos) {
      let s = 0; for (let i = 0; i < 128; i++) { const x = d[i] - r[i]; s += x * x; }
      const dist = Math.sqrt(s);
      if (dist < menor) { menor = dist; melhor = p.nome; }
    }
    return melhor;
  },
  viu(nome) { const p = this.pessoa(nome); const antes = p.visto; p.visto = Date.now(); p.vezes++; salva(); return antes; },
  sobre(nome, fato) { const p = this.pessoa(nome); if (!p.fatos.includes(fato)) p.fatos.push(fato); salva(); },
  esquecePessoa(nome) { const k = chave(nome); if (!m.pessoas[k]) return false; delete m.pessoas[k]; salva(); return true; },

  // ---------------- lugares (coisas e comodos no mapa)
  guardaLugar(nome, pos, tipo = 'coisa') { m.lugares[chave(nome)] = { nome: String(nome).trim(), x: Math.round(pos.x), y: Math.round(pos.y), tipo, quando: Date.now() }; salva(); },
  lugar(nome) {
    const k = chave(nome);
    if (m.lugares[k]) return m.lugares[k];
    return Object.values(m.lugares).find(l => chave(l.nome).includes(k) || k.includes(chave(l.nome))) || null;
  },
  lugares: () => Object.values(m.lugares),
  esqueceLugar(nome) { const l = this.lugar(nome); if (!l) return false; delete m.lugares[chave(l.nome)]; salva(); return true; },

  // ---------------- fatos soltos ("meu aniversario e em maio")
  lembra(fato) { fato = String(fato).trim(); if (fato && !m.fatos.some(f => simples(f.texto) === simples(fato))) { m.fatos.push({ texto: fato, quando: Date.now() }); if (m.fatos.length > 200) m.fatos.shift(); salva(); } },
  busca(texto) {
    const p = simples(texto).split(/\s+/).filter(w => w.length > 2);
    const pontua = s => p.filter(w => simples(s).includes(w)).length;
    const r = [];
    for (const f of m.fatos) if (!p.length || pontua(f.texto)) r.push(f.texto);
    for (const pe of Object.values(m.pessoas)) if (!p.length || pontua(pe.nome) || pe.fatos.some(pontua)) r.push(pe.nome + ': ' + (pe.fatos.join('; ') || 'conheço o rosto'));
    for (const l of Object.values(m.lugares)) if (!p.length || pontua(l.nome)) r.push(l.nome + ' fica marcado no mapa');
    return r.slice(0, 15);
  },

  // ---------------- copia de seguranca
  copia: () => JSON.stringify(m),
  restaura(json) {
    const d = JSON.parse(json);
    if (!d || typeof d !== 'object' || !d.pessoas || !d.lugares) throw new Error('arquivo não é uma memória do amiguinho');
    Object.assign(m, VAZIA(), d);
    salva();
    return { pessoas: Object.keys(m.pessoas).length, lugares: Object.keys(m.lugares).length, fatos: m.fatos.length };
  },
  /** app novo (ou reinstalado) com memoria vazia: tenta trazer a copia de Downloads */
  recuperaSeVazia() {
    if (!this.vazia()) return false;
    const t = agora('memoriaLe');
    if (!t) return false;
    try { const r = this.restaura(t); log('memória recuperada da cópia:', r); return true; } catch (e) { return false; }
  },
};
