// MEMORIA PROPRIA do amiguinho (fica no celular, nao depende do servidor do XiaoZhi):
//  - fatos: o que mandaram guardar ("lembra que a vovo vem domingo") e o que a IA guardar pela ferramenta
//  - falas: tudo o que as pessoas disseram para ele (as ultimas 400), para achar depois
//  - objetos: o que a camera viu em cada comodo do mapa ("onde esta a bola?" -> "vi na sala ontem")
(() => {
const MEM = window.memoria = {};
const CH = 'memoriaPropria';
let m; try { m = JSON.parse(localStorage.getItem(CH) || 'null'); } catch (e) { m = null; }
if (!m || !m.fatos) m = { fatos: [], falas: [], objetos: {} };
let salvaT = 0;
const salva = () => { clearTimeout(salvaT); salvaT = setTimeout(() => { try { localStorage.setItem(CH, JSON.stringify(m)); } catch (e) { m.falas = m.falas.slice(-150); try { localStorage.setItem(CH, JSON.stringify(m)); } catch (e2) { } } }, 400); };
const tira = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
const VAZIAS = new Set('o a os as um uma uns umas de do da dos das no na nos nas em e que eu voce tu ele ela me te se meu minha seu sua pra para por com como mas ja la aqui isso isto esse essa foi era e ta tem ter vai vou lembra lembrar sabe onde esta fica guardei falei disse contei'.split(' '));
const palavras = s => tira(s).split(' ').filter(w => w.length > 1 && !VAZIAS.has(w));
const quando = t => { const d = (Date.now() - t) / 60000; return d < 2 ? 'agora há pouco' : d < 60 ? 'há ' + Math.round(d) + ' min' : d < 1440 ? 'há ' + Math.round(d / 60) + ' h' : d < 2880 ? 'ontem' : 'há ' + Math.round(d / 1440) + ' dias'; };

MEM.guarda = (txt, quem) => {
  txt = String(txt || '').trim(); if (txt.length < 3) return 'nada para guardar';
  const k = tira(txt), ws = new Set(palavras(txt));
  // a mesma coisa guardada de novo (pela voz e pela IA, com outras palavras): substitui em vez de duplicar
  const parecido = f => { const w2 = palavras(f.txt); const c = w2.filter(w => ws.has(w)).length; return c / Math.max(ws.size, w2.length, 1) >= 0.6; };
  m.fatos = m.fatos.filter(f => tira(f.txt) !== k && !(Date.now() - f.t < 120000 && parecido(f)));
  m.fatos.push({ t: Date.now(), txt, quem: quem || '' }); if (m.fatos.length > 500) m.fatos = m.fatos.slice(-500);
  salva(); return 'guardei na memória: ' + txt;
};
MEM.ouviu = (txt, quem) => {   // toda fala das pessoas (menos comandos curtos)
  txt = String(txt || '').trim(); if (txt.startsWith('(') || palavras(txt).length < 2) return;
  m.falas.push({ t: Date.now(), txt, quem: quem || '' }); if (m.falas.length > 400) m.falas = m.falas.slice(-400);
  // "lembra que ...", "guarda que ...", "nao esquece que ..." -> fato (pergunta "lembra que eu te falei...?" nao)
  const f = txt.match(/^\s*(lembra|lembre|lembre-se|guarda|grava|anota|n[aã]o esquece|nunca esquece)( de| bem)? que (.{3,})$/i);
  if (f && !/^(eu )?(te )?(falei|disse|contei)\b/i.test(f[3])) { MEM.guarda(f[3], quem); window.balao && balao('🧠 Guardei: ' + f[3].slice(0, 60), 3000); }
  salva();
};
MEM.viu = (obj, lugar, x, y, en) => {    // objeto visto pela camera num comodo do mapa (e onde no mapa, se souber)
  if (!obj || !lugar) return;
  const o = m.objetos[obj] || (m.objetos[obj] = { lugares: {} });
  o.lugares[lugar] = Date.now(); o.ult = lugar; o.t = Date.now(); if (en) o.en = en;
  if (x != null && y != null) o.pos = o.pos && o.ult === lugar ? [Math.round(o.pos[0] * 0.7 + x * 0.3), Math.round(o.pos[1] * 0.7 + y * 0.3)] : [Math.round(x), Math.round(y)];
  salva();
};
MEM.ondeVi = q => {   // "bola" -> { nome, lugar, quando } do objeto visto por ultimo
  const t = tira(q); let best = null;
  for (const [n, o] of Object.entries(m.objetos)) { const tn = tira(n); if (tn === t || tn.startsWith(t) || t.startsWith(tn)) if (!best || o.t > best.o.t) best = { n, o }; }
  return best ? { nome: best.n, lugar: best.o.ult, quando: quando(best.o.t), en: best.o.en } : null;
};
MEM.posicoes = () => Object.entries(m.objetos).filter(([, o]) => o.pos && Date.now() - o.t < 7 * 86400000).map(([n, o]) => ({ nome: n, x: o.pos[0], y: o.pos[1] }));
MEM.objetosDe = lugar => Object.entries(m.objetos).filter(([, o]) => o.lugares[lugar]).map(([n]) => n);
MEM.busca = q => {
  const ws = palavras(q); if (!ws.length) return MEM.lista(8);
  const nota = txt => { const t = ' ' + tira(txt) + ' '; return ws.reduce((s, w) => s + (t.includes(' ' + w + ' ') ? 2 : t.includes(w.slice(0, Math.max(4, w.length - 2))) ? 1 : 0), 0); };
  const res = [];
  for (const [n, o] of Object.entries(m.objetos)) { const s = nota(n); if (s >= 2) res.push({ s: s + 3, t: o.t, txt: 'vi ' + n + ' ' + (/a$/.test(o.ult) ? 'na ' : 'no ') + o.ult + ' (' + quando(o.t) + ')' + (Object.keys(o.lugares).length > 1 ? '; também em: ' + Object.keys(o.lugares).filter(l => l !== o.ult).join(', ') : '') }); }
  for (const f of m.fatos) { const s = nota(f.txt); if (s) res.push({ s: s + 1, t: f.t, txt: (f.quem ? f.quem + ' contou' : 'me contaram') + ' (' + quando(f.t) + '): ' + f.txt }); }
  for (const f of m.falas) { const s = nota(f.txt); if (s >= Math.min(2, ws.length)) res.push({ s, t: f.t, txt: (f.quem || 'alguém') + ' disse (' + quando(f.t) + '): ' + f.txt }); }
  if (window.mapa) { const l = mapa.lugares().find(n => ws.includes(tira(n))); if (l) { const ob = MEM.objetosDe(l); res.push({ s: 5, t: Date.now(), txt: l + ' é um lugar do mapa' + (ob.length ? '; lá eu vi: ' + ob.join(', ') : '') }); } }
  res.sort((a, b) => b.s - a.s || b.t - a.t);
  return res.length ? res.slice(0, 6).map(r => r.txt).join(' | ') : 'não achei nada sobre isso na memória';
};
MEM.lista = (n = 10) => m.fatos.length ? m.fatos.slice(-n).reverse().map(f => f.txt + ' (' + quando(f.t) + ')').join(' | ') : 'ainda não guardei nada';
MEM.esquece = q => {
  const ws = palavras(q); if (!ws.length) return 'esquecer o quê?';
  const antes = m.fatos.length; m.fatos = m.fatos.filter(f => !ws.every(w => tira(f.txt).includes(w)));
  for (const n of Object.keys(m.objetos)) if (ws.includes(tira(n))) delete m.objetos[n];
  salva(); return 'esqueci ' + (antes - m.fatos.length) + ' lembrança(s)';
};
MEM.tudo = () => m;
MEM.apagaTudo = () => { m = { fatos: [], falas: [], objetos: {} }; localStorage.removeItem(CH); };

MEM.apagaFato = t => { m.fatos = m.fatos.filter(f => f.t !== t); salva(); };
MEM.apagaObjeto = n => { delete m.objetos[n]; salva(); };

// ---- memoria permanente: tudo fica no armazenamento do app (nao some ao fechar, reiniciar ou atualizar o APK).
// Copia de seguranca em Downloads/Amiguinho/memoria_amiguinho.json (sobrevive ate a desinstalar); "Restaurar" le esse arquivo.
// Fica de fora so o que e do aparelho (codigos da Tuya, conexao do XiaoZhi) e a voz guardada.
const FORA = /^(copiaEm)$/;
MEM.copia = () => { const d = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!FORA.test(k)) d[k] = localStorage.getItem(k); } return { app: 'amiguinho', versao: typeof VERSAO !== 'undefined' ? VERSAO : '', t: Date.now(), dados: d }; };
MEM.salvaCopia = () => {
  try { localStorage.setItem(CH, JSON.stringify(m)); } catch (e) { }
  const nv = window.Android || window.__mockAndroid; if (!nv || !nv.backup) return '';
  let r = ''; try { r = String(nv.backup(JSON.stringify(MEM.copia())) || ''); } catch (e) { }
  if (r) localStorage.setItem('copiaEm', String(Date.now()));
  return r;
};
MEM.copiaEm = () => +localStorage.getItem('copiaEm') || 0;
MEM.restaura = texto => {
  const c = JSON.parse(texto);
  if (!c || c.app !== 'amiguinho' || !c.dados) throw new Error('esse arquivo não é uma cópia do amiguinho');
  for (const [k, v] of Object.entries(c.dados)) localStorage.setItem(k, v);
  return Object.keys(c.dados).length;
};
MEM.conta = () => ({ fatos: m.fatos.length, falas: m.falas.length, objetos: Object.keys(m.objetos).length });
try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { }   // pede para o navegador nunca apagar
setTimeout(() => { if (Date.now() - MEM.copiaEm() > 3 * 3600000) MEM.salvaCopia(); }, 90000);
setInterval(() => { if (Date.now() - MEM.copiaEm() > 3 * 3600000) MEM.salvaCopia(); }, 15 * 60000);

// ferramenta da IA (o XiaoZhi esquece; aqui fica guardado no celular)
FERRAMENTAS.push({ name: 'self.memoria',
  description: 'Sua memória no celular (não esquece). guardar: algo que contaram. buscar: ANTES de responder sobre algo já contado, "lembra que..." ou onde está um objeto/cômodo. esquecer.',
  inputSchema: { type: 'object', properties: { acao: { type: 'string', enum: ['guardar', 'buscar', 'esquecer'] }, texto: { type: 'string' } }, required: ['acao', 'texto'] },
  run: a => a.acao === 'guardar' ? MEM.guarda(a.texto, window.quemEstaAqui ? quemEstaAqui() : '') : a.acao === 'esquecer' ? MEM.esquece(a.texto) : MEM.busca(a.texto) });

// os objetos que a camera ve entram na memoria do comodo onde ele esta (se souber onde esta)
setInterval(() => {
  if (!window.visao || !window.mapa || !mapa.ok || !mapa.lugar || Date.now() - (visao.ultObjetos || 0) > 3000) return;
  if (Date.now() - (mapa.okEm || 0) > 180000 && !mapa.mapeando) return;     // nao tem certeza de onde esta
  const c = mapa.comodo(); if (!c) return;
  const longe = 80, h = mapa.rumo() * Math.PI / 180;   // a coisa fica mais ou menos a 80 cm na direcao que ele olha
  for (const o of visao.objetos || []) if (o.score > 0.5 && o.pt && !/^(pessoa)$/.test(o.pt)) MEM.viu(o.pt, c, mapa.x + longe * Math.sin(h), mapa.y + longe * Math.cos(h), o.nome);
}, 4000);
})();
