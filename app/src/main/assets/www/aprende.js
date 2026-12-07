'use strict';
// Aprender com aprovacao e reprovacao + dancas com "genes" que evoluem.
//  - Toda acao que o amiguinho escolhe (danca, brincadeira sugerida, reacao) fica registrada por uns segundos.
//    Aprovar (seta direita, "muito bem", "gostei") aumenta o peso dela; reprovar (seta esquerda, "nao gostei",
//    "para", L2) diminui. Na hora de escolher, as de peso maior saem mais e as muito reprovadas nao saem mais.
//  - Dancas: cada danca e uma lista de genes (passos). Tem 9 dancas prontas. Pedindo "danca", ele escolhe pelas
//    notas e, as vezes, cria uma nova cruzando um pedaco de uma danca aprovada com outro de outra e mudando
//    um pouquinho (mutacao). A nova entra na populacao e tambem recebe nota. Tudo dentro de limites seguros.
(() => {
const AP = window.aprende = {};
const PESOS = 'aprendePesos', POP = 'dancasPop';
let pesos = {}; try { pesos = JSON.parse(localStorage.getItem(PESOS) || '{}'); } catch (e) { }
const salvaPesos = () => localStorage.setItem(PESOS, JSON.stringify(pesos));
let ultima = null;   // { chave, nome, t }

// registra a acao que esta acontecendo (para receber a nota)
AP.registra = (chave, nome) => { ultima = { chave, nome: nome || chave, t: Date.now() }; window.appLog && appLog('aprende: fazendo ' + (nome || chave)); };
AP.ultimaHa = () => ultima ? Date.now() - ultima.t : 1e9;
AP.peso = chave => pesos[chave] === undefined ? 0 : pesos[chave];
AP.evitada = chave => AP.peso(chave) <= -3;
// escolhe entre varias opcoes pelo peso aprendido (softmax); as muito reprovadas ficam de fora
AP.escolhe = (lista, chaveDe) => {
  const ok = lista.filter(x => !AP.evitada(chaveDe(x)));
  const l = ok.length ? ok : lista;
  const w = l.map(x => Math.exp(AP.peso(chaveDe(x)) * 0.6));
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < l.length; i++) { r -= w[i]; if (r <= 0) return l[i]; }
  return l[l.length - 1];
};
// nota do dono: +1 aprova, -1 reprova (vale para a ultima acao dos ultimos 30 s)
AP.nota = function (v, origem) {
  const parada = /^parar/.test(origem || '');
  if (!ultima || Date.now() - ultima.t > 30000) { if (!parada && window.balao) balao(v > 0 ? '👍' : '👎'); return 'nada recente para avaliar'; }
  const u = ultima, k = u.chave;
  if (parada) ultima = null;          // um "para" vale uma reprovacao so
  pesos[k] = Math.max(-5, Math.min(5, AP.peso(k) + v)); salvaPesos();
  if (k.startsWith('danca:')) notaDanca(k.slice(6), v);
  window.appLog && appLog('aprende: ' + (v > 0 ? 'APROVOU ' : 'REPROVOU ') + u.nome + ' (peso ' + pesos[k] + ', ' + (origem || '') + ')');
  if (v > 0) { window.reage && reage('feliz', 2000, false); window.som && som('feliz'); window.balao && balao('Oba! Vou fazer mais isso 👍'); }
  else { window.reage && reage('triste', 1800, false); window.balao && balao(AP.evitada(k) ? 'Tá bom, não faço mais isso 👎' : 'Entendi, vou fazer menos 👎'); }
  if (window.diario) diario((v > 0 ? 'aprovaram: ' : 'reprovaram: ') + u.nome);
  return (v > 0 ? 'aprovado: ' : 'reprovado: ') + u.nome;
};
AP.resumo = () => Object.entries(pesos).filter(([, p]) => p).sort((a, b) => b[1] - a[1]).map(([k, p]) => k + ' ' + (p > 0 ? '+' : '') + p).join(', ') || 'nada aprendido ainda';
AP.esquece = () => { pesos = {}; salvaPesos(); localStorage.removeItem(POP); pop = base(); salvaPop(); };

// ============================================================ dancas com genes
// gene: { m: movimento, a: forca 0..1, d: duracao em ms }
// movimentos: gira (gira no lugar), balanca (esq/dir rapidinho), frente, tras, cabeca (sobe e desce o pescoco),
//             olha (pescoco para cima e para baixo devagar), pausa, pula (so os olhos pulam), roda (volta grande)
const MOV = ['gira', 'balanca', 'frente', 'tras', 'cabeca', 'olha', 'pausa', 'pula', 'roda'];
const G = (m, a, d) => ({ m, a, d });
const BASE = [
  ['Balancinho', [G('balanca', 0.5, 1600), G('cabeca', 0.5, 1200), G('balanca', 0.5, 1600), G('pula', 1, 600)]],
  ['Rodopio', [G('gira', 0.6, 1200), G('pausa', 0, 400), G('gira', -0.6, 1200), G('cabeca', 0.6, 800)]],
  ['Vai e vem', [G('frente', 0.4, 700), G('tras', 0.4, 700), G('frente', 0.4, 700), G('tras', 0.4, 700), G('pula', 1, 500)]],
  ['Sim sim', [G('cabeca', 0.8, 900), G('cabeca', 0.8, 900), G('pausa', 0, 300), G('cabeca', 0.8, 900)]],
  ['Pião', [G('roda', 0.5, 2200), G('pula', 1, 500), G('cabeca', 0.4, 800)]],
  ['Zigue', [G('gira', 0.5, 500), G('frente', 0.35, 500), G('gira', -0.5, 500), G('frente', 0.35, 500), G('balanca', 0.4, 1000)]],
  ['Olha o céu', [G('olha', 0.7, 1500), G('balanca', 0.3, 1200), G('olha', 0.7, 1500), G('pula', 1, 600)]],
  ['Festa', [G('balanca', 0.7, 1000), G('gira', 0.6, 900), G('cabeca', 0.7, 900), G('gira', -0.6, 900), G('pula', 1, 700)]],
  ['Devagarinho', [G('balanca', 0.25, 2000), G('olha', 0.4, 1600), G('pausa', 0, 500), G('balanca', 0.25, 2000)]],
];
const base = () => BASE.map(([nome, genes], i) => ({ id: 'b' + i, nome, genes, nota: 0, vezes: 0, ger: 0 }));
let pop; try { pop = JSON.parse(localStorage.getItem(POP) || 'null'); } catch (e) { pop = null; }
if (!Array.isArray(pop) || !pop.length) pop = base();
const salvaPop = () => localStorage.setItem(POP, JSON.stringify(pop));
let novas = pop.reduce((n, d) => Math.max(n, d.ger || 0), 0);
function notaDanca(id, v) { const d = pop.find(d => d.id === id); if (d) { d.nota = Math.max(-5, Math.min(8, d.nota + v)); salvaPop(); } }
const lim = (v, a, b) => Math.max(a, Math.min(b, v));
function sorteiaPai(excluir) {   // torneio entre 3, pela nota (as reprovadas quase nunca saem)
  const l = pop.filter(d => d !== excluir && d.nota > -3);
  let best = null; for (let i = 0; i < 3; i++) { const c = l[Math.floor(Math.random() * l.length)]; if (!best || (c && c.nota > best.nota)) best = c; }
  return best || pop[0];
}
function cria() {   // cruza duas dancas boas e muda um pouquinho
  const p1 = sorteiaPai(), p2 = sorteiaPai(p1);
  const c1 = 1 + Math.floor(Math.random() * (p1.genes.length - 1)), c2 = Math.floor(Math.random() * p2.genes.length);
  let genes = p1.genes.slice(0, c1).concat(p2.genes.slice(c2)).map(g => ({ ...g }));
  for (const g of genes) {   // mutacao leve
    if (Math.random() < 0.25) g.a = lim(g.a * (0.75 + Math.random() * 0.5) * (Math.random() < 0.15 ? -1 : 1), -1, 1);
    if (Math.random() < 0.25) g.d = lim(Math.round(g.d * (0.7 + Math.random() * 0.6)), 300, 2500);
    if (Math.random() < 0.08) g.m = MOV[Math.floor(Math.random() * MOV.length)];
  }
  if (Math.random() < 0.15 && genes.length < 8) genes.splice(Math.floor(Math.random() * genes.length), 0, G(MOV[Math.floor(Math.random() * MOV.length)], 0.5, 800));
  if (genes.length > 8) genes = genes.slice(0, 8);
  if (genes.length < 3) genes.push(G('balanca', 0.4, 1000));
  novas++;
  const d = { id: 'n' + Date.now().toString(36), nome: 'Dança nova ' + novas, genes, nota: Math.round((p1.nota + p2.nota) / 4), vezes: 0, ger: novas, pais: [p1.nome, p2.nome] };
  pop.push(d);
  if (pop.length > 24) { pop.sort((a, b) => b.nota - a.nota || b.vezes - a.vezes); pop = pop.slice(0, 24); }
  salvaPop();
  return d;
}
AP.dancas = () => pop.map(d => d.nome + ' (nota ' + d.nota + ')').join(', ');

// executa um gene: o tanque so recebe comandos pequenos e repetidos (a placa para sozinha se parar de receber)
let dancando = null;
const espera = ms => new Promise(r => setTimeout(r, ms));
async function segura(x, y, ms, d) {
  const fim = Date.now() + ms;
  while (Date.now() < fim && dancando === d) { tankGet('/j?x=' + Math.round(x) + '&y=' + Math.round(y)).catch(() => {}); await espera(130); }
}
async function gene(g, d, suave) {
  const k = suave ? 0.45 : 1, a = lim(g.a, -1, 1) * k;
  if (g.m === 'gira') await segura(a * 40, 0, g.d, d);
  else if (g.m === 'roda') await segura((a >= 0 ? 1 : -1) * Math.max(0.3, Math.abs(a)) * 45, 0, g.d, d);
  else if (g.m === 'frente') await segura(0, Math.abs(a) * 35, g.d, d);
  else if (g.m === 'tras') await segura(0, -Math.abs(a) * 35, g.d, d);
  else if (g.m === 'balanca') { const n = Math.max(2, Math.round(g.d / 400)); for (let i = 0; i < n && dancando === d; i++) await segura((i % 2 ? -1 : 1) * Math.abs(a) * 40, 0, g.d / n, d); }
  else if (g.m === 'cabeca') { const n = Math.max(2, Math.round(g.d / 450)); for (let i = 0; i < n && dancando === d; i++) { tankGet('/cab?v=' + Math.round(50 + (i % 2 ? -1 : 1) * Math.abs(a) * 18)).catch(() => {}); window.rosto && (rosto.pulo = 0.5); await espera(g.d / n); } }
  else if (g.m === 'olha') { tankGet('/cab?v=' + Math.round(50 + Math.abs(a) * 22)).catch(() => {}); if (window.rosto) { rosto.alvoOlharY = -0.7; } await espera(g.d / 2); tankGet('/cab?v=' + Math.round(50 - Math.abs(a) * 12)).catch(() => {}); if (window.rosto) rosto.alvoOlharY = 0.4; await espera(g.d / 2); if (window.rosto) rosto.alvoOlharY = 0; }
  else if (g.m === 'pula') { if (window.rosto) rosto.pulo = 1; window.som && som('feliz'); await espera(g.d); }
  else await espera(g.d);   // pausa
  tankGet('/j?x=0&y=0').catch(() => {});
}
// dança: escolhe (ou cria) e executa. nova=true forca uma danca nova
AP.danca = async function (nova, nome) {
  if (window.assumeMovimento) assumeMovimento('jogo');
  const suave = !!(window.bebe && (bebe.ativo || bebe.babaOn));
  let d = nome ? pop.find(x => x.nome.toLowerCase() === String(nome).toLowerCase()) : null;
  if (!d) d = nova || (Math.random() < 0.25 && pop.length >= 4) ? cria() : AP.escolhe(pop.filter(x => x.nota > -3), x => 'danca:' + x.id);
  d.vezes++; salvaPop();
  AP.registra('danca:' + d.id, d.nome);
  dancando = d;
  window.reage && reage('rindo', 2000, false);
  window.balao && balao('💃 ' + d.nome + (d.pais ? ' (filha de ' + d.pais.join(' e ') + ')' : ''), 3000);
  let musica = null;
  try { if (window.bebe && bebe.toca && !suave) musica = bebe.toca(null); } catch (e) { }
  (async () => {
    for (let volta = 0; volta < 2 && dancando === d; volta++) for (const g of d.genes) { if (dancando !== d) break; await gene(g, d, suave); }
    if (dancando === d) { dancando = null; tankGet('/j?x=0&y=0').catch(() => {}); tankGet('/cab?v=50').catch(() => {}); window.falaX && falaX('Gostou dessa?', { balao: false }); }
    try { musica && musica.para && musica.para(); } catch (e) { }
  })();
  return 'dançando ' + d.nome + '. Se gostar, aprove (seta direita ou "muito bem"); se não gostar, reprove (seta esquerda ou "não gostei").';
};
AP.paraDanca = () => { if (dancando) { dancando = null; tankGet('/j?x=0&y=0').catch(() => {}); } };
AP.dancando = () => !!dancando;
AP.atual = () => dancando;
AP.lista = () => pop.slice();
window.FRASES_JOGOS = (window.FRASES_JOGOS || []).concat(['Gostou dessa?']);
})();
