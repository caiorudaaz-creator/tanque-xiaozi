// CEREBRO DE VONTADES: quando ninguem esta falando com ele, o amiguinho decide sozinho o que fazer.
// Vontades (0-100) sobem e descem com o que acontece: curiosidade, companhia, brincar e descanso.
// A vontade mais forte (acima de 60) vira uma acao, sempre anunciada antes ("fala antes, faz depois"):
//   curiosidade -> explorador da casa: visita o comodo que faz mais tempo que nao ve e percebe o que mudou
//                  (sem mapa: passeia um pouco ou olha em volta)
//   companhia   -> procurar gente: vai ate o comodo onde viu alguem pela ultima vez; se nao achar, chama
//   brincar     -> com alguem na frente: convida para uma brincadeira
//   descanso    -> cansado: tira um cochilo (bateria fraca: a caminha cuida)
// Uma acao por vez, nunca no meio de outra atividade, conversa, musica, colo ou calibracao.
// Reprovar (seta esquerda, L2, "para") logo depois faz ele evitar aquela vontade.
(() => {
if (cfg.vontades === undefined) cfg.vontades = true;
const V = window.vontades = { d: { curiosidade: 35, companhia: 20, brincar: 10, descanso: 0 }, fazendo: '', ult: {}, ondeVi: {}, visitas: {}, novidades: [] };
try { Object.assign(V, JSON.parse(localStorage.getItem('vontades') || '{}'), { fazendo: '' }); } catch (e) { }
const salva = () => { try { localStorage.setItem('vontades', JSON.stringify({ d: V.d, ondeVi: V.ondeVi, visitas: V.visitas, novidades: V.novidades.slice(-20) })); } catch (e) { } };
const lim = v => Math.max(0, Math.min(100, v));
const esp = ms => new Promise(r => setTimeout(r, ms));
const sorteia = l => l[Math.floor(Math.random() * l.length)];
const vendo = () => window.visao && visao.ligada && (visao.rostos.length > 0 || (Date.now() - (visao.ultObjetos || 0) < 2500 && (visao.corpos || []).length > 0));
const bateria = () => { try { return tqUlt && tqUlt.bat > 0 ? +tqUlt.bat : 100; } catch (e) { return 100; } };
const temMapa = () => window.mapa && mapa.ok && mapa.lugares().length > 0;
let ger = 0;

// pode agir sozinho agora?
function ocioso() {
  try {
    if (cfg.vontades === false || pet.dormindo || V.fazendo) return false;
    if ((window.bebe && (bebe.ativo || bebe.babaOn)) || (window.atividade && atividade.nome) || esperandoAcao || falando()) return false;
    if (Date.now() - ultConversa < 25000 || (window.autonomia && (autonomia.jogo || autonomia.modo || autonomia.indoCaminha))) return false;
    if ((window.visao && visao.seguindo) || (window.mapa && (mapa.navegando || mapa.passeando || mapa.mapeando))) return false;
    if ((window.musica && (musica.dancando || musica.perguntando)) || (window.calibra && calibra.aberto) || (window.estatua && estatua.jogando)) return false;
    if (!tqOk || !tqUlt || tqUlt.p || tqUlt.m || dirigindo()) return false;
    if (window.mapa && mapa.imu && (mapa.imu.pego || mapa.imu.postura)) return false;
    return true;
  } catch (e) { return false; }
}
V.ocioso = ocioso;

// ---- as vontades mudam com o tempo e com o que ele ve
let objAntes = 0;
function atualiza() {
  const d = V.d, gente = vendo(), conv = Date.now() - ultConversa < 30000;
  d.curiosidade = lim(d.curiosidade + 0.7);
  const nObj = window.visao && Date.now() - (visao.ultObjetos || 0) < 3000 ? (visao.objetos || []).length : 0;
  if (nObj > objAntes) d.curiosidade = lim(d.curiosidade + 4 * (nObj - objAntes));   // coisa nova na frente: fica curioso
  objAntes = nObj;
  if (gente || conv) d.companhia = lim(d.companhia - 4); else d.companhia = lim(d.companhia + 0.8);
  if (gente && !conv) d.brincar = lim(d.brincar + 1.2); else if (!gente) d.brincar = lim(d.brincar - 0.5);
  d.descanso = lim(100 - Math.min(pet.energia, bateria() < 30 ? bateria() * 2 : 100));
}

// ---- a decisao
const ESPERA = { curiosidade: 4 * 60000, companhia: 5 * 60000, brincar: 8 * 60000, descanso: 15 * 60000 };
function escolhe() {
  const agora = Date.now();
  const l = Object.entries(V.d).filter(([k, v]) => v >= 60 && agora - (V.ult[k] || 0) > ESPERA[k] && !(window.aprende && aprende.evitada('vontade:' + k)));
  if (!l.length) return null;
  if (l.some(([k]) => k === 'brincar') && !vendo()) return null;
  return l.sort((a, b) => b[1] - a[1])[0][0];
}
async function age(k) {
  const g = ++ger; V.fazendo = k; V.ult[k] = Date.now();
  log('vontade:', k, JSON.stringify(V.d));
  if (window.aprende && aprende.ultimaHa() > 30000) aprende.registra('vontade:' + k, 'vontade de ' + k);
  try {
    if (k === 'curiosidade') await curioso(g);
    else if (k === 'companhia') await procuraGente(g);
    else if (k === 'brincar') await convida();
    else if (k === 'descanso') await cochila();
  } catch (e) { log('vontade falhou:', String(e.message || e)); }
  if (g === ger) V.fazendo = '';
  salva();
}
V.age = age;
V.para = () => { ger++; V.fazendo = ''; };
const vivo = g => g === ger && cfg.vontades !== false;

// anuncia e espera a acao (que comeca depois da fala) terminar
function falaFaz(frase, acao) { return new Promise(res => { falaEFaz(frase, async () => { try { await acao(); } catch (e) { } res(); }); setTimeout(res, 120000); }); }

// ---- EXPLORADOR DA CASA
async function olhaEAnota(g, comodo) {   // olha em volta e compara com o que ja tinha visto ali
  const antes = new Set(comodo && window.memoria ? memoria.objetosDe(comodo) : []), viu = new Set();
  const pega = setInterval(() => { if (window.visao && Date.now() - (visao.ultObjetos || 0) < 2000) for (const o of visao.objetos || []) if (o.score > 0.55 && o.pt && o.pt !== 'pessoa') viu.add(o.pt); }, 500);
  await olhaAoRedor(); for (let i = 0; i < 24 && vivo(g) && window.atividade && atividade.nome === 'olhar'; i++) await esp(500);
  clearInterval(pega);
  if (!comodo) return [];
  const novos = [...viu].filter(o => !antes.has(o));
  if (antes.size && novos.length) { for (const o of novos) V.novidades.push({ o, comodo, t: Date.now() }); log('novidade em ' + comodo + ':', novos.join(', ')); }
  return antes.size ? novos : [];
}
async function curioso(g) {
  V.d.curiosidade = 20;
  if (temMapa() && bateria() > 30) {
    const lugares = mapa.lugares(), aqui = mapa.comodo && mapa.comodo();
    const alvo = lugares.filter(l => l !== aqui).sort((a, b) => (V.visitas[a] || 0) - (V.visitas[b] || 0))[0] || aqui;
    if (alvo && alvo !== aqui) {
      await falaFaz(sorteia(['Vou dar uma olhada ' + na(alvo) + '!', 'Deixa eu ver como está ' + o(alvo) + '!', 'Vou passear até ' + o(alvo) + '!']), async () => {
        const r = await mapa.vaiPara(alvo); log('explorador:', r);
      });
      if (!vivo(g)) return;
    }
    const onde = (mapa.comodo && mapa.comodo()) || alvo;
    V.visitas[onde] = Date.now();
    const novos = await olhaEAnota(g, onde);
    if (novos.length && vivo(g)) falaX(sorteia(['Olha! Tem ' + novos[0] + ' ' + na(onde) + '!', 'Opa, ' + novos[0] + ' ' + na(onde) + '? Isso é novidade!']), { balao: true });
    return;
  }
  if (window.mapa && !temMapa() && bateria() > 40 && Math.random() < 0.5) {   // ainda sem mapa: passeia um pouquinho
    await falaFaz(sorteia(['Vou dar uma voltinha!', 'Vou explorar um pouquinho!']), async () => { mapa.passeia(true); for (let i = 0; i < 60 && vivo(g) && mapa.passeando; i++) await esp(1000); if (mapa.passeando) mapa.passeia(false); });
    return;
  }
  await falaFaz(Math.random() < 0.4 ? sorteia(['Hum, o que será que tem por aqui?', 'Deixa eu olhar em volta!']) : '', () => olhaEAnota(g, window.mapa && mapa.comodo && mapa.comodo()));
}
const artigo = l => /a$|ade$|em$/.test(String(l).toLowerCase()) ? 'a' : 'o';
const na = l => (artigo(l) === 'a' ? 'na ' : 'no ') + l;
const o = l => artigo(l) + ' ' + l;

// ---- PROCURAR GENTE
async function procuraGente(g) {
  if (vendo()) { V.d.companhia = 0; return; }
  // quem foi visto por ultimo, e onde
  const quem = Object.entries(V.ondeVi).filter(([, x]) => x.comodo && Date.now() - x.t < 12 * 3600000).sort((a, b) => b[1].t - a[1].t)[0];
  if (quem && temMapa() && mapa.acha(quem[1].comodo) && bateria() > 25 && quem[1].comodo !== (mapa.comodo && mapa.comodo())) {
    const [nome, x] = quem;
    await falaFaz(sorteia(['Vou procurar ' + nome + ' ' + na(x.comodo) + '!', 'Cadê ' + nome + '? Vou ver ' + na(x.comodo) + '!']), async () => { log('procurando', nome, 'em', x.comodo, await mapa.vaiPara(x.comodo)); });
    if (!vivo(g)) return;
    await olhaEAnota(g, x.comodo);
    if (vendo()) { V.d.companhia = 0; return; }   // achou alguem: o reconhecimento cumprimenta pelo nome
    V.d.companhia = 40;
    falaX(sorteia(['Não achei ninguém por aqui…', nome + ', cadê você?']), { balao: true });
    return;
  }
  V.d.companhia = 35;
  window.ficaCurioso && ficaCurioso(4000);
  falaX(sorteia(['Ei! Tem alguém aí? Vem brincar comigo!', 'Tô com saudade… alguém vem aqui?', 'Psiu! Cadê todo mundo?']), { balao: true });
}
// lembra onde viu cada pessoa (comodo do mapa)
const origRec = window.aoReconhecer;
window.aoReconhecer = function (v) {
  try {
    const c = window.mapa && mapa.ok && mapa.comodo && mapa.comodo();
    for (const p of v.pessoas || []) if (p.nome) { V.ondeVi[p.nome] = { comodo: c || (V.ondeVi[p.nome] || {}).comodo || '', t: Date.now() }; }
    if ((v.pessoas || []).some(p => p.nome)) { V.d.companhia = 0; contaNovidade(); }
  } catch (e) { }
  return origRec ? origRec.apply(this, arguments) : undefined;
};
let ultNovidade = 0;
function contaNovidade() {   // achou alguem: conta o que descobriu explorando (uma de cada vez)
  const n = V.novidades.filter(x => !x.contou && Date.now() - x.t < 6 * 3600000).pop();
  if (!n || Date.now() - ultNovidade < 10 * 60000) return;
  setTimeout(() => {
    if (!window.puxaConversa) return;
    if (puxaConversa('(Explorando a casa sozinho, você descobriu que tem ' + n.o + ' ' + na(n.comodo) + ', e antes não tinha. Conte essa novidade para a criança, curioso, numa frase curta.)', 'pedido')) { n.contou = 1; ultNovidade = Date.now(); salva(); }
  }, 12000);   // depois do cumprimento
}

// ---- BRINCAR e DESCANSO
async function convida() {
  V.d.brincar = 10;
  const h = new Date().getHours(), p = window.sugereAtividade && sugereAtividade(h >= 19 && h < (cfg.horaDormir || 21));
  if (p && window.puxaConversa && puxaConversa(p)) return;
  falaX(sorteia(['Vamos brincar de alguma coisa?', 'Bora brincar? Eu sei estátua, esconde-esconde e pega-pega!']), { balao: true });
}
async function cochila() {
  if (bateria() < 30) return;   // bateria fraca: o aviso da caminha cuida
  if (pet.energia > 20 || vendo()) { V.d.descanso = 0; return; }
  await falaFaz('Que soninho… vou tirar um cochilo.', () => pet.dorme());
}

// ---- o que ele conta sobre si (IA)
V.descreve = () => {
  const d = V.d, top = Object.entries(d).sort((a, b) => b[1] - a[1])[0];
  const nov = V.novidades.filter(x => Date.now() - x.t < 6 * 3600000).slice(-3).map(x => x.o + ' ' + na(x.comodo));
  return ' Vontades agora: curiosidade ' + Math.round(d.curiosidade) + ', companhia ' + Math.round(d.companhia) + ', brincar ' + Math.round(d.brincar) + ', descanso ' + Math.round(d.descanso) + ' (mais forte: ' + top[0] + ').' + (V.fazendo ? ' Fazendo por vontade própria: ' + V.fazendo + '.' : '') + (nov.length ? ' Novidades que descobri explorando: ' + nov.join('; ') + '.' : '');
};
const fc = FERRAMENTAS.find(f => f.name === 'self.bichinho.como_estou');
if (fc) { const r0 = fc.run; fc.run = a => r0(a) + V.descreve(); }

// "para" / L2 / nova atividade: para a vontade de agora
const encOrig = window.encerraAtividade;
if (encOrig) window.encerraAtividade = function () { if (V.fazendo && !(window.atividade && /olhar/.test(atividade.nome || ''))) V.para(); return encOrig.apply(this, arguments); };
const parOrig = window.pararTudo;
if (parOrig) window.pararTudo = function () { V.para(); return parOrig.apply(this, arguments); };

window.FRASES_JOGOS = (window.FRASES_JOGOS || []).concat(['Vou dar uma voltinha!', 'Vou explorar um pouquinho!', 'Hum, o que será que tem por aqui?', 'Deixa eu olhar em volta!', 'Não achei ninguém por aqui…', 'Ei! Tem alguém aí? Vem brincar comigo!', 'Tô com saudade… alguém vem aqui?', 'Psiu! Cadê todo mundo?', 'Vamos brincar de alguma coisa?', 'Bora brincar? Eu sei estátua, esconde-esconde e pega-pega!', 'Que soninho… vou tirar um cochilo.']);

setInterval(() => {
  try {
    atualiza();
    if (!ocioso()) return;
    const k = escolhe(); if (k) age(k);
  } catch (e) { log('vontades:', String(e.message || e)); }
}, 3000);
setInterval(salva, 60000);
})();
