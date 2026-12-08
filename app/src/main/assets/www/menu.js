'use strict';
// Menu da engrenagem: a UNICA lista das funcoes do amiguinho.
// Cada funcao aparece uma vez no menu (em 5 grupos) e a mesma acao e usada pela voz (ferramenta self.app),
// pelo controle de PS3 e pelas sugestoes que ele faz sozinho. Nada de atalhos espalhados pela tela.
(() => {
const A = () => window.autonomia || {};
const B = () => window.bebe || {};

// ligar: true liga, false desliga, undefined alterna (para as coisas que ficam ligadas)
const MENU = [
  // ---- Brincar
  { g: 'Brincar', id: 'ppt', ic: '✊', nome: 'Pedra, papel e tesoura', voz: 'pedra papel tesoura', faz: () => A().joga('ppt'), ativo: () => A().jogo && A().jogo.nome === 'ppt' },
  { g: 'Brincar', id: 'estatua', ic: '🗿', nome: 'Estátua', voz: '', faz: () => A().joga('estatua'), ativo: () => A().jogo && A().jogo.nome === 'estatua' },
  { g: 'Brincar', id: 'esconde', ic: '🙈', nome: 'Esconde-esconde', voz: '', faz: () => A().joga('esconde'), ativo: () => A().jogo && A().jogo.nome === 'esconde' },
  { g: 'Brincar', id: 'pega', ic: '🏃', nome: 'Pega-pega', voz: '', faz: () => A().joga('pega'), ativo: () => A().jogo && A().jogo.nome === 'pega' },
  { g: 'Brincar', id: 'musica', ic: '🎵', nome: 'Música e dança', voz: 'cantiga do app; Spotify: self.musica', faz: () => A().musica() },
  { g: 'Brincar', id: 'danca', ic: '💃', nome: 'Dancinha', voz: 'dancinha nova', faz: () => window.aprende && aprende.danca(Math.random() < 0.4) },
  { g: 'Brincar', id: 'palmas', ic: '👏', nome: 'Dança com palmas', voz: '', liga: on => A().palmas(on), ativo: () => A().modo === 'palmas' },
  { g: 'Brincar', id: 'parar_brincadeira', ic: '⏹️', nome: 'Parar brincadeira', voz: '', faz: () => { if (A().modo === 'palmas') A().palmas(false); return A().joga('parar'); } },
  // ---- Cuidar
  { g: 'Cuidar', id: 'bebe', ic: '👶', nome: 'Modo bebê', voz: 'modo bebê', faz: (on, porVoz) => {
      const b = B(); if (!b.entra) return 'modo bebê indisponível';
      if (b.ativo || document.body.classList.contains('bebeFim')) return b.sai();
      if (porVoz) { setTimeout(() => b.entra(), 4000); return 'vou ligar o modo bebê em 4 segundos; despeça-se dizendo que vai brincar com o bebê'; }
      return b.entra();
    } },
  { g: 'Cuidar', id: 'baba', ic: '📡', nome: 'Babá eletrônica', voz: 'babá eletrônica', liga: on => {
      const r = B().baba(on);
      balao(on ? 'Babá eletrônica ligada 📡 Abra ' + (enderecoControle() ? enderecoControle().replace('/controle', '') : 'a página do tanque') + ' no seu celular' : 'Babá eletrônica desligada');
      return r;
    }, ativo: () => !!B().babaOn },
  { g: 'Cuidar', id: 'vigia', ic: '🛡️', nome: 'Vigia da casa', voz: '', liga: on => A().vigia(on), ativo: () => A().modo === 'vigia' },
  // ---- Aprender
  { g: 'Aprender', id: 'tabuada', ic: '✖️', nome: 'Tabuada', voz: '', faz: () => A().estudo('tabuada') },
  { g: 'Aprender', id: 'perguntas', ic: '❓', nome: 'Perguntas da escola', voz: '', faz: () => A().estudo('perguntas') },
  { g: 'Aprender', id: 'ler', ic: '📖', nome: 'Ler a lição', voz: 'lição pela câmera', faz: () => A().estudo('ler') },
  { g: 'Aprender', id: 'o_que_ve', ic: '🔎', nome: 'O que você vê? (coisas e cores)', semVoz: 'self.camera.o_que_vejo', faz: async () => {
      if (!window.visao) return 'câmera indisponível';
      if (!visao.ligada) { await visao.liga(); atualizaBotoesCam(); await espera(1500); }
      const d = visao.descreve();
      if (!puxaConversa('(A criança quer saber o que você está vendo. A câmera vê: ' + d + ' Conte de um jeito divertido, dizendo o nome e a cor das coisas, e pergunte se ela quer mostrar outra coisa.)', 'pedido')) balao('👀 ' + d, 5000);
      return d;
    } },
  // ---- Casa
  { g: 'Casa', id: 'previsao', ic: '☀️', nome: 'Previsão do tempo', voz: 'tempo', faz: async () => {
      const t = A().previsao ? await A().previsao() : '';
      if (!t) { falaX('Coloca a cidade nos Ajustes que eu te conto o tempo!'); return 'não sei a cidade: peça para colocarem a cidade nos Ajustes'; }
      if (!puxaConversa('(' + t + ' Conte a previsão para a família de um jeito animado, numa ou duas frases.)', 'pedido')) balao(t, 6000);
      return t;
    } },
  { g: 'Casa', id: 'recados', ic: '📝', nome: 'Recados e lembretes', semVoz: 'self.recados', faz: () => {
      const r = ferramentaRecado({ acao: 'listar' });
      if (!puxaConversa('(Pediram para ver os recados. ' + (/nenhum/.test(r) ? 'Não tem nenhum recado. Explique que é só falar, por exemplo: "manda um recado para a mamãe" ou "me lembra às 5 horas de tomar remédio".' : 'Recados guardados: ' + r + '. Leia os recados.') + ')', 'pedido')) balao(r, 6000);
      return r;
    } },
  { g: 'Casa', id: 'dormir', ic: '🌙', nome: 'Dormir / acordar', semVoz: 'self.bichinho.cuidar', faz: () => pet.dormindo ? pet.acorda(false) : pet.dorme(), ativo: () => pet.dormindo },
  { g: 'Casa', id: 'comida', ic: '🍎', nome: 'Dar comida', semVoz: 'self.bichinho.cuidar', faz: () => pet.come() },
  { g: 'Casa', id: 'caminha', ic: '🛏️', nome: 'Ir para a caminha', semVoz: 'self.bichinho.cuidar', faz: () => A().vaiPraCaminha(true) },
  { g: 'Casa', id: 'foto', ic: '📸', nome: 'Tirar foto', semVoz: 'self.camera.guardar_foto', faz: () => { const f = FERRAMENTAS.find(f => f.name === 'self.camera.guardar_foto'); return f ? f.run({}).then(r => { balao(/guardada/.test(r) ? 'Foto guardada! 📸' : r); return r; }) : 'sem câmera'; } },
  // ---- Dirigir
  { g: 'Dirigir', id: 'controle', ic: '🕹️', nome: 'Controle do tanque', voz: 'na tela', faz: () => abreControle(), ativo: () => $('sCtl').classList.contains('vis') },
  { g: 'Dirigir', id: 'camera', ic: '👀', nome: 'Câmera', voz: '', liga: on => cameraLiga(on), ativo: () => !!(window.visao && visao.ligada) },
  { g: 'Dirigir', id: 'segue', ic: '🎯', nome: 'Me seguir', semVoz: 'self.tanque.seguir_pessoa', liga: on => segueLiga(on), ativo: () => !!(window.visao && visao.seguindo) },
  { g: 'Dirigir', id: 'explorar', ic: '🧭', nome: 'Explorar a casa', voz: 'anda comentando', liga: on => A().explora(on), ativo: () => A().modo === 'explora' },
  { g: 'Dirigir', id: 'parar', ic: '✋', nome: 'Parar o tanque', semVoz: 'self.tanque.parar', faz: () => paraTanque() },
  // ---- telas (so pela voz; no menu ficam embaixo)
  { id: 'menu', voz: '', faz: () => abreMenu() },
  { id: 'ajustes', voz: '', faz: () => { fechaCfg(); abreMenu(); mostraAba('cfg'); return 'menu de ajustes aberto'; } },
  { id: 'fechar', voz: '', faz: () => { if ($('sCtl').classList.contains('vis')) fechaControle(); $('sModos').classList.remove('vis'); fechaCfg(); return 'fechado'; } },
];
const POR_ID = {}; for (const m of MENU) POR_ID[m.id] = m;
const GRUPOS = [['Brincar', '🎈'], ['Cuidar', '💙'], ['Aprender', '📚'], ['Casa', '🏠'], ['Dirigir', '🚙']];

// executa uma funcao do menu (menu, voz, controle de PS3, sugestoes)
async function menuFaz(id, ligar, porVoz) {
  const m = POR_ID[id]; if (!m) throw new Error('função desconhecida: ' + id);
  if (window.pet && pet.dormindo && !['dormir', 'ajustes', 'menu', 'fechar', 'controle', 'camera', 'parar', 'vigia', 'baba'].includes(id)) pet.acorda(false);
  log('menu:', id, ligar === undefined ? '' : ligar);
  const MEXE = { ppt: 'jogo', estatua: 'jogo', esconde: 'jogo', pega: 'jogo', musica: 'jogo', palmas: 'palmas', danca: 'danca', parar_brincadeira: 'parar', baba: 'baba', vigia: 'vigia', explorar: 'explora', caminha: 'ia', segue: 'seguir', parar: 'parar', bebe: 'bebe' };
  // uma atividade por vez: comecar uma encerra a anterior; desligar encerra; parar para tudo
  const UTIL = ['menu', 'ajustes', 'fechar', 'camera', 'controle', 'foto', 'comida', 'previsao', 'recados', 'dormir', 'o_que_ve'];
  const desligando = ligar === false || (m.liga && ligar === undefined && m.ativo && m.ativo()) || (id === 'bebe' && B().ativo);
  if (id === 'parar' || id === 'parar_brincadeira') { pararTudo('menu', true); return 'parei tudo'; }
  if (!UTIL.includes(id)) {
    if (desligando) { if (window.atividade && atividade.nome === id) encerraAtividade('desligou ' + id); }
    else comecaAtividade(id, ['tabuada', 'perguntas', 'ler'].includes(id));
  }
  if (MEXE[id] && !desligando) assumeMovimento(MEXE[id]);   // comando novo: o anterior para
  if (window.aprende && m.g !== 'Dirigir' && m.g) aprende.registra('menu:' + id, m.nome);   // a nota (setas, "gostei") vale para isso
  let r;
  try {
    if (m.liga) r = await m.liga(ligar === undefined ? !(m.ativo && m.ativo()) : !!ligar);
    else r = await m.faz(ligar, porVoz);
  } finally { setTimeout(menuAtualiza, 300); }
  return r === undefined ? 'ok' : String(r);
}
window.menuFaz = menuFaz;

// ---- desenha o menu
const grupos = $('menuGrupos');
for (const [g, ic] of GRUPOS) {
  const sec = document.createElement('div'); sec.className = 'grupo';
  sec.innerHTML = '<h3>' + ic + ' ' + g + '</h3>';
  const grade = document.createElement('div'); grade.className = 'modos';
  for (const m of MENU.filter(m => m.g === g)) {
    const b = document.createElement('button'); b.dataset.m = m.id; b.textContent = m.ic + ' ' + m.nome;
    grade.appendChild(b);
  }
  sec.appendChild(grade); grupos.appendChild(sec);
}
grupos.onclick = e => {
  const b = e.target.closest('button'); if (!b || !POR_ID[b.dataset.m]) return;
  audioSaida.inicia();
  $('sModos').classList.remove('vis');
  menuFaz(b.dataset.m).catch(er => balao(String(er.message || er)));
};
function menuAtualiza() {
  for (const b of grupos.querySelectorAll('button')) { const m = POR_ID[b.dataset.m]; let on = false; try { on = !!(m.ativo && m.ativo()); } catch (e) { } b.classList.toggle('at', on); }
}
window.menuAtualiza = menuAtualiza;
function abreMenu() { menuAtualiza(); $('sModos').classList.add('vis'); return 'menu aberto'; }
$('engr').onclick = () => { audioSaida.inicia(); abreMenu(); };
$('modosFecha').onclick = () => $('sModos').classList.remove('vis');
$('sModos').onclick = e => { if (e.target.id === 'sModos') $('sModos').classList.remove('vis'); };
$('menuCards').onclick = e => { const b = e.target.closest('[data-sec]'); if (!b) return; $('sModos').classList.remove('vis'); abreAjustes(b.dataset.sec); };
$('menuVer').textContent = 'versão ' + VERSAO;
function mostraAba(a) { for (const el of document.querySelectorAll('#sModos [data-aba]')) el.classList.toggle('on', el.dataset.aba === a); }
$('menuAbas').onclick = e => { const b = e.target.closest('[data-aba]'); if (b) mostraAba(b.dataset.aba); };
window.abreMenu = abreMenu;

// ---- controle do tanque na tela (a mesma pagina que outro celular abre em http://IP:8080/controle)
function abreControle() {
  const c = $('sCtl');
  if (!c.classList.contains('vis')) {
    c.innerHTML = '<iframe src="controle.html?app=1" allow="fullscreen"></iframe>';
    c.classList.add('vis');
    try { NV.telaDeitada && NV.telaDeitada(true); } catch (e) { }
  }
  return 'controle aberto' + (enderecoControle() ? '; em outro celular no mesmo Wi-Fi: ' + enderecoControle() : '');
}
function fechaControle() {
  const c = $('sCtl'); if (!c.classList.contains('vis')) return;
  c.classList.remove('vis'); c.innerHTML = '';
  try { NV.telaDeitada && NV.telaDeitada(false); } catch (e) { }
  tankGet('/j?x=0&y=0').catch(() => {});
  menuAtualiza();
}
window.abreControle = abreControle; window.fechaControle = fechaControle;

// ---- voz: uma ferramenta com as mesmas funcoes do menu (as que ja tem ferramenta propria ficam nela)
const PELA_VOZ = MENU.filter(m => m.voz !== undefined);
FERRAMENTAS.push({ name: 'self.app',
  description: 'Funções do menu do app. acao: ' + PELA_VOZ.map(m => m.id + (m.voz ? ' (' + m.voz + ')' : '')).join(', ') + '. ligar=false desliga.',
  inputSchema: { type: 'object', properties: { acao: { type: 'string', enum: PELA_VOZ.map(m => m.id) }, ligar: { type: 'boolean' } }, required: ['acao'] },
  run: a => menuFaz(a.acao, a.ligar, true) });

// ---- sugestoes sozinho: entediado chama para uma atividade; a noite oferece a baba eletronica
const SUGESTOES = [
  ['ppt', 'brincar de pedra, papel e tesoura com o controle'], ['estatua', 'brincar de estátua'], ['esconde', 'brincar de esconde-esconde'],
  ['pega', 'brincar de pega-pega'], ['musica', 'ouvir uma música e dançar'], ['palmas', 'dançar com palmas'], ['danca', 'ver uma dancinha nova'],
  ['tabuada', 'treinar a tabuada'], ['perguntas', 'um jogo de perguntas da escola'], ['explorar', 'explorar a casa juntos'],
];
let ultSugestao = 0, babaOferecida = '';
window.sugereAtividade = function (noite) {
  const agora = Date.now();
  if (noite && cfg.bebeNome && !B().babaOn && babaOferecida !== new Date().toDateString()) {
    babaOferecida = new Date().toDateString();
    return '(Já é noite. Ofereça ligar a babá eletrônica para cuidar da ' + cfg.bebeNome + ' quando ela for dormir: você fica de olho de longe e avisa no celular dos pais se ela acordar ou chorar. Se aceitarem, use self.app com acao=baba.)';
  }
  if (agora - ultSugestao < 15 * 60000) return '';
  ultSugestao = agora;
  const [id, txt] = window.aprende ? aprende.escolhe(SUGESTOES, x => 'menu:' + x[0]) : SUGESTOES[Math.floor(Math.random() * SUGESTOES.length)];
  return '(Você está entediado e tem alguém na sua frente. Convide, de um jeito animado e curto, para ' + txt + '. Se a pessoa topar, use self.app com acao=' + id + '.)';
};
setInterval(menuAtualiza, 3000);
})();
