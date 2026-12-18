// MEMORIA PERMANENTE: pessoas (rosto e o que contaram), lugares das coisas no mapa e fatos.
// Fica no celular e tem uma copia em Downloads/Amiguinho/memoria_amiguinho.json (sobrevive a desinstalar o app).
import { agora } from './ponte.js';
import { guarda, guardado, log, simples, avisa } from './nucleo.js';

const VAZIA = () => ({ versao: 2, pessoas: {}, lugares: {}, fatos: [], coisas: {}, criada: Date.now() });
const m = Object.assign(VAZIA(), guardado('memoria', {}));
if (!m.coisas) m.coisas = {};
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
  if (timerCopia) return;   // ja vai gravar (conversa seguida nao fica adiando a copia)
  timerCopia = setTimeout(() => { timerCopia = 0; const onde = agora('memoriaGuarda', { json: JSON.stringify(m) }); if (!onde) log('não consegui gravar a cópia da memória'); }, 3000);
}
const curto = v => Array.from(v, x => Math.round(x * 1000) / 1000);
const chave = nome => simples(nome).replace(/^(o|a|os|as) /, '');

export const memoria = {
  dados: m,
  vazia: () => !Object.keys(m.pessoas).length && !Object.keys(m.lugares).length && !m.fatos.length && !Object.keys(m.coisas).length,

  // ---------------- pessoas
  pessoa(nome) {
    const k = chave(nome);
    if (!m.pessoas[k]) m.pessoas[k] = { nome: String(nome).trim(), rostos: [], fatos: [], visto: 0, vezes: 0 };
    return m.pessoas[k];
  },
  pessoas: () => Object.values(m.pessoas),
  guardaRosto(nome, descritores) { const p = this.pessoa(nome), r = p.rostos.concat(descritores); p.rostos = r.length > 20 ? r.slice(0, 6).concat(r.slice(-14)) : r; salva(); },   // as 6 primeiras ficam (as do cadastro)
  /** quem e e quao parecido (distancia: menor = mais parecido) */
  /** o mais parecido e a folga para a 2a pessoa mais parecida (pessoas diferentes; 0.5 = ninguem perto) */
  quemTemRostoDist(d) {
    const porPessoa = [];
    for (const p of Object.values(m.pessoas)) {
      let menor = 9;
      for (const r of p.rostos) { let s = 0; for (let i = 0; i < 128; i++) { const x = d[i] - r[i]; s += x * x; } menor = Math.min(menor, Math.sqrt(s)); }
      if (p.rostos.length) porPessoa.push({ nome: p.nome, dist: menor });
    }
    porPessoa.sort((a, b) => a.dist - b.dist);
    const a = porPessoa[0], b = porPessoa[1];
    const segundo = b ? b.dist : 0.5;
    return a && a.dist < 0.5 ? { nome: a.nome, dist: a.dist, folga: segundo - a.dist } : { nome: '', dist: a ? a.dist : 0.5, folga: 0 };
  },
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

  // ---------------- coisas que ensinaram ("isso é a minha caneca"): impressoes digitais da imagem (vetores do MobileNet)
  guardaCoisa(nome, vetores, { historia = '', foto = '' } = {}) {
    const k = chave(nome), c = m.coisas[k] || (m.coisas[k] = { nome: String(nome).trim(), vetores: [], extras: [], quando: Date.now() });
    c.vetores = c.vetores.concat(vetores.map(curto)).slice(-30);   // cada vez que ensinam de novo, junta mais angulos
    if (historia) c.historia = historia;
    if (foto) c.foto = foto;
    c.quando = Date.now(); salva();
  },
  /** viu a coisa de um jeito novo (outro angulo/luz) e reconheceu com certeza: guarda essa vista tambem */
  vistaNova(nome, v) { const c = this.coisa(nome); if (!c) return; c.extras = (c.extras || []).concat([curto(v)]).slice(-12); salva(); },
  coisas: () => Object.values(m.coisas),
  coisa(nome) {
    const k = chave(nome).replace(/^(minha|meu|sua|seu|nossa|nosso) /, '');
    if (k.length < 3) return m.coisas[k] || null;
    const sem = n => chave(n).replace(/^(minha|meu|sua|seu|nossa|nosso) /, '');
    return m.coisas[chave(nome)] || Object.values(m.coisas).find(c => sem(c.nome) === k) || Object.values(m.coisas).find(c => { const n = sem(c.nome); return n.length > 2 && (n.includes(k) || k.includes(n)); }) || null;
  },
  /** qual coisa ensinada parece com este vetor? {nome, sim} (cosseno; vetores ja normalizados) */
  qualCoisa(v) {
    let melhor = null, sim = 0, segundo = 0;
    for (const c of Object.values(m.coisas)) {
      let s = 0;
      for (const r of c.vetores.concat(c.extras || [])) { let d = 0; const n = Math.min(r.length, v.length); for (let i = 0; i < n; i++) d += r[i] * v[i]; if (d > s) s = d; }
      if (s > sim) { segundo = sim; sim = s; melhor = c.nome; } else if (s > segundo) segundo = s;
    }
    return melhor ? { nome: melhor, sim, folga: sim - segundo } : null;
  },
  esqueceCoisa(nome) { const c = this.coisa(nome); if (!c) return false; delete m.coisas[chave(c.nome)]; salva(); return true; },

  // ---------------- fatos soltos ("meu aniversario e em maio")
  lembra(fato) { fato = String(fato).trim(); if (fato && !m.fatos.some(f => simples(f.texto) === simples(fato))) { m.fatos.push({ texto: fato, quando: Date.now() }); if (m.fatos.length > 200) m.fatos.shift(); salva(); } },
  /** diario da conversa: o que disseram para ele e o que ele respondeu (ultimas 60 falas, fica guardado) */
  anota(quem, texto) {
    texto = String(texto || '').trim(); if (!texto || texto.startsWith('(')) return;
    if (!m.diario) m.diario = [];
    const ult = m.diario[m.diario.length - 1];
    if (ult && ult.quem === quem && Date.now() - ult.quando < 20000 && ult.texto.length < 300) { ult.texto += ' ' + texto; ult.quando = Date.now(); }
    else m.diario.push({ quem, texto: texto.slice(0, 300), quando: Date.now() });
    if (m.diario.length > 60) m.diario.splice(0, m.diario.length - 60);
    salva();
  },
  diario: () => m.diario || [],
  /** resumo curto de tudo que ele sabe, para o XiaoZhi "lembrar" assim que conecta (ate ~2500 letras) */
  resumo() {
    const quando = t => { const d = (Date.now() - t) / 3600000; return d < 1 ? 'há pouco' : d < 24 ? 'há ' + Math.round(d) + ' h' : 'há ' + Math.round(d / 24) + ' dias'; };
    const partes = [];
    const pessoas = this.pessoas().sort((a, b) => (b.visto || 0) - (a.visto || 0)).slice(0, 10)
      .map(p => p.nome + (p.fatos.length ? ' (' + p.fatos.slice(-4).join('; ') + ')' : '') + (p.visto ? ', visto ' + quando(p.visto) : ''));
    if (pessoas.length) partes.push('Pessoas que você conhece: ' + pessoas.join(' | ') + '.');
    if (m.fatos.length) partes.push('Coisas que te contaram: ' + m.fatos.slice(-15).map(f => f.texto).join('; ') + '.');
    const lugares = this.lugares().map(l => l.nome); if (lugares.length) partes.push('Lugares marcados no seu mapa: ' + lugares.slice(-15).join(', ') + '.');
    const coisas = this.coisas().map(c => c.nome); if (coisas.length) partes.push('Coisas que você aprendeu a reconhecer: ' + coisas.slice(-15).join(', ') + '.');
    const d = this.diario().slice(-12);
    if (d.length) partes.push('Últimas falas da conversa anterior (' + quando(d[d.length - 1].quando) + '): ' + d.map(x => (x.quem === 'eu' ? 'você: ' : 'pessoa: ') + x.texto.slice(0, 120)).join(' / '));
    let r = partes.join(' ');
    if (r.length > 2500) r = r.slice(0, 2500) + '...';
    return r;
  },
  busca(texto) {
    const p = simples(texto).split(/\s+/).filter(w => w.length > 2);
    const pontua = s => p.filter(w => simples(s).includes(w)).length;
    const r = [];
    for (const f of m.fatos) if (!p.length || pontua(f.texto)) r.push(f.texto);
    for (const pe of Object.values(m.pessoas)) if (!p.length || pontua(pe.nome) || pe.fatos.some(pontua)) r.push(pe.nome + ': ' + (pe.fatos.join('; ') || 'conheço o rosto'));
    for (const l of Object.values(m.lugares)) if (!p.length || pontua(l.nome)) r.push(l.nome + ' fica marcado no mapa');
    if (p.length) for (const d of (m.diario || []).slice().reverse()) if (pontua(d.texto) && r.length < 15) r.push('na conversa (' + new Date(d.quando).toLocaleDateString('pt-BR') + ') ' + (d.quem === 'eu' ? 'eu disse: ' : 'me disseram: ') + d.texto);
    return r.slice(0, 15);
  },

  // ---------------- copia de seguranca
  copia: () => JSON.stringify(m),
  restaura(json) {
    const d = JSON.parse(json);
    if (!d || typeof d !== 'object' || !d.pessoas || !d.lugares) throw new Error('arquivo não é uma memória do amiguinho');
    Object.assign(m, VAZIA(), d);
    if (!m.coisas) m.coisas = {};
    salva();
    return { pessoas: Object.keys(m.pessoas).length, lugares: Object.keys(m.lugares).length, fatos: m.fatos.length, coisas: Object.keys(m.coisas || {}).length };
  },
  /** app novo (ou reinstalado) com memoria vazia: tenta trazer a copia de Downloads */
  recuperaSeVazia() {
    if (!this.vazia()) return false;
    const t = agora('memoriaLe');
    if (!t) return false;
    try { const r = this.restaura(t); log('memória recuperada da cópia:', r); return true; } catch (e) { return false; }
  },
};
