// Autonomia do amiguinho: humor guiando o comportamento, ficar carente, rotina do dia e brincadeiras.
// Roda depois do app.js e usa as funcoes dele (pet, reage, balao, som, puxaConversa, visao, tankGet...).
// Os olhos continuam no padrao quadrado: o humor aparece em reacoes rapidas e no que ele faz.

(() => {
const A = window.autonomia = { ultInteracao: Date.now(), jogo: null, carente: false, cumprimentou: '' };
const agoraH = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; };
const hoje = () => new Date().toDateString();
const horaTxt = h => { const hh = Math.floor(h), mm = Math.round((h - hh) * 60); return hh + 'h' + (mm ? String(mm).padStart(2, '0') : ''); };
function interagiu() { A.ultInteracao = Date.now(); if (A.carente) { A.carente = false; reage('amor', 2200); som('feliz'); balao('Você voltou! 🥰'); pet.ganha('alegria', 10); } }
document.addEventListener('pointerdown', interagiu, true);
const vendoAlguem = () => window.visao && visao.ligada && visao.rostos.length > 0;
const conversando = () => estado === 'falando' || Date.now() - ultConversa < 20000;
const tanqueLivre = () => !dirigindo() && tqOk && tqUlt && !tqUlt.m && !tqUlt.p && !movendo && !(window.visao && visao.seguindo) && !A.jogo;

// ------------------------------------------------------------ rotina do dia
function periodo(h) { return h < 5 ? 'madrugada' : h < 12 ? 'manhã' : h < 18 ? 'tarde' : 'noite'; }
function saudacao(h) { return h < 5 ? 'Psiu, é madrugada…' : h < 12 ? 'Bom dia! ☀️' : h < 18 ? 'Boa tarde! 🌤️' : 'Boa noite! 🌙'; }
function rotina() {
  if (!cfg.rotina) return;
  const h = agoraH(), dormir = cfg.horaDormir, acordar = cfg.horaAcordar;
  const ehNoite = dormir > acordar ? (h >= dormir || h < acordar) : (h >= dormir && h < acordar);
  // hora de dormir: avisa uns minutos antes e vai dormir se ninguem estiver conversando
  if (ehNoite && !pet.dormindo && !conversando() && !A.jogo) {
    if (localStorage.getItem('dormiuNoite') !== hoje()) {
      localStorage.setItem('dormiuNoite', hoje());
      balao('Já é hora de dormir… 😴'); reage('sono', 2500); som('bocejo');
      if (!puxaConversa('(Já são ' + horaTxt(h) + ', hora de dormir. Diga boa noite para a criança de um jeito carinhoso e sonolento, numa frase curta.)', true)) setTimeout(() => pet.dorme(), 2500);
      else setTimeout(() => { if (!conversando()) pet.dorme(); }, 15000);
    }
    return;
  }
  // de manha acorda sozinho
  if (!ehNoite && pet.dormindo && h >= acordar && h < acordar + 3 && localStorage.getItem('acordouDia') !== hoje()) {
    localStorage.setItem('acordouDia', hoje());
    pet.acorda(false); reage('feliz', 2500); som('oi'); balao('Bom dia! ☀️ Dormi bem!');
    if (cfg.despertar !== false) { falaX('Bom dia! Hora de acordar!', { balao: false }); setTimeout(() => window.bebe && bebe.toca && bebe.toca('brilha'), 3500); }
  }
  // primeira pessoa que ele ve em cada periodo: cumprimenta conforme a hora
  if (!pet.dormindo && vendoAlguem()) {
    const chave = hoje() + periodo(h);
    if (A.cumprimentou !== chave && !A.jogo && Date.now() - (window.cumprimentouEm || 0) > 90000) {
      const extra = (h >= 11.5 && h < 13.5 ? ' Pergunte se já almoçou.' : h >= 6 && h < 9 ? ' Pergunte se dormiu bem.' : '') + (h >= 5 && h < 12 && A.previsaoTxt ? ' Conte a previsão do tempo: ' + A.previsaoTxt : '');
      const ok = puxaConversa('(É ' + periodo(h) + ', ' + horaTxt(h) + '. Você acabou de ver alguém pela primeira vez neste período. Dê ' + saudacao(h).replace(/[^\wÀ-ú ]/g, '').trim().toLowerCase() + ' de um jeito alegre.' + extra + ')', true);
      if (ok) window.cumprimentouEm = Date.now();
      if (ok || !ws.aberto || estado === 'parado') { A.cumprimentou = chave; reage('feliz', 2200); balao(saudacao(h)); }   // se nao deu agora, tenta de novo daqui a pouco
    }
  }
}

// ------------------------------------------------------------ humor guiando o comportamento + ficar carente
let ultAcao = 0, ultConvite = 0;
function humor() {
  if (!cfg.autonomo || pet.dormindo || A.jogo) return;
  const agora = Date.now();
  if (vendoAlguem() || conversando()) A.ultInteracao = Math.max(A.ultInteracao, agora - (conversando() ? 0 : 5000));
  const sozinho = (agora - A.ultInteracao) / 60000;
  // carente: sem ninguem por um tempo, a alegria cai e ele chama atencao
  if (sozinho > cfg.carenteMin) {
    pet.alegria = lim(pet.alegria - 0.3);
    if (!A.carente) { A.carente = true; log('ficou carente'); }
    if (cfg.vontades === false && agora - ultAcao > (cfg.puxaConversa ? 90000 : 600000)) {   // (com o cerebro de vontades, quem chama e a vontade de companhia) quieto: so de vez em quando, sem som e sem chamar para brincar
      ultAcao = agora;
      reage('triste', 2000);
      if (cfg.puxaConversa) { som('triste'); balao(sorteia(['Cadê todo mundo? 🥺', 'Tô sozinho…', 'Alguém quer brincar?', 'Ei! Tem alguém aí?']), 3000); }
      // calmo: so os olhos procuram (o tanque nao sai girando sozinho)
      window.ficaCurioso && ficaCurioso(4000);
    }
    return;
  }
  // com alguem por perto e animado: convida para brincar
  if (cfg.vontades === false && vendoAlguem() && !conversando() && !A.modo && pet.alegria > 40 && pet.energia > 30 && agora - ultConvite > 8 * 60000 && agora - ultConversa > 3 * 60000 && estado === 'ouvindo') {
    const h = agoraH(), p = window.sugereAtividade && sugereAtividade(h >= 19 && h < cfg.horaDormir);   // sugestoes do menu (inclusive a baba a noite)
    if (p) { ultConvite = agora; reage('feliz', 1800); puxaConversa(p); return; }
  }
  // cansado: boceja e as vezes cochila sozinho
  if (pet.energia < 20 && !conversando() && agora - ultAcao > 60000) {
    ultAcao = agora; reage('sono', 2200); som('bocejo'); balao('Que soninho… 🥱');
    if (pet.energia < 8 && !vendoAlguem()) setTimeout(() => { if (!conversando()) pet.dorme(); }, 3000);
    return;
  }
  // com fome: pede comida pra quem estiver olhando
  // (1.27: a 'fome' agora e a bateria de verdade; quem avisa de bateria fraca e o aviso da caminha)
}
// gira devagar olhando em volta, procurando um rosto
async function procuraAlguem() {
  if (!window.visao) return;
  if (!visao.ligada) { if (!await visao.liga()) return; atualizaBotoesCam(); }
  movendo++;
  try {
    for (let i = 0; i < 10 && !vendoAlguem(); i++) {
      for (let k = 0; k < 3; k++) { await tankGet('/j?x=40&y=0').catch(() => {}); await espera(110); }
      await tankGet('/j?x=0&y=0').catch(() => {}); await espera(900);
    }
    if (vendoAlguem()) { interagiu(); }
  } finally { movendo--; }
}
A.procuraAlguem = procuraAlguem;

// ------------------------------------------------------------ brincadeiras
// pedra, papel e tesoura pelo controle de PS3: X = tesoura, quadrado = papel, triangulo = pedra
const PPT = { pedra: '✊', papel: '✋', tesoura: '✌️' };
const BOTAO_PPT = { falar: 'tesoura', bebe: 'papel', buzina: 'pedra' };    // eventos que o tanque manda: X, quadrado, triangulo
const GANHA_DE = { pedra: 'tesoura', papel: 'pedra', tesoura: 'papel' };
const FR_PPT = { conta: 'Pedra, papel e tesoura! Três... dois... um... já!', ganhou: ['Você ganhou! Parabéns!', 'Uau, você ganhou! Muito bem!'], perdi: ['Eu ganhei! Uhuu!', 'Ganhei! Ganhei!'],
  empate: 'Empate! Vamos de novo!', comeca: 'Vamos jogar pedra, papel e tesoura! X é tesoura, quadrado é papel e triângulo é pedra.', demorou: 'Você não escolheu! Vamos de novo.',
  fimVoce: 'Acabou! Você foi o campeão! Parabéns!', fimEu: 'Acabou! Eu fui o campeão! Foi muito divertido!', fimEmpate: 'Acabou empatado! Foi muito divertido!' };
window.FRASES_JOGOS = (window.FRASES_JOGOS || []).concat(Object.values(FR_PPT).flat(), ['Dança!', 'Estátua!', 'Não tô vendo ninguém!', 'Mexeu! Te vi!', 'Muito bem! Parecia uma estátua!']);
let pptEspera = null;   // resolve com a escolha da pessoa quando ela aperta o botao
A.botaoPad = e => { if (!pptEspera || !BOTAO_PPT[e]) return !!(A.jogo && A.jogo.nome === 'ppt' && BOTAO_PPT[e]); const r = pptEspera; pptEspera = null; r(BOTAO_PPT[e]); return true; };
function placarPpt(txt) {
  let el = document.getElementById('pptTela');
  if (!el) { el = document.createElement('div'); el.id = 'pptTela'; el.style.cssText = 'position:fixed;left:0;right:0;bottom:12%;text-align:center;font-size:44px;color:#fff;text-shadow:0 2px 8px #000;z-index:4;pointer-events:none;font-weight:700'; document.body.appendChild(el); }
  el.innerHTML = txt || ''; el.style.display = txt ? 'block' : 'none';
}
async function esperaFala() { await espera(400); for (let i = 0; i < 80 && (estado === 'falando' || Date.now() < vozLocalAte); i++) await espera(100); }
const JOGOS = {
  async ppt(j) {
    let eu = 0, voce = 0, semResposta = 0;
    falaX(FR_PPT.comeca, { balao: false }); reage('feliz', 2000); await esperaFala();
    for (let r = 1; r <= 5 && j.vivo; r++) {
      placarPpt('Você ' + voce + ' × ' + eu + ' Eu');
      falaX(FR_PPT.conta, { balao: false }); reage('curioso', 4000);
      const escolha = await new Promise(res => { pptEspera = res; setTimeout(() => { if (pptEspera === res) { pptEspera = null; res(null); } }, 12000); });
      if (!j.vivo) break;
      if (!escolha) { semResposta++; if (semResposta >= 2) { falaX('Tudo bem, a gente joga depois!', { balao: false }); break; } falaX(FR_PPT.demorou, { balao: false }); await esperaFala(); r--; continue; }
      semResposta = 0;
      const minha = ['pedra', 'papel', 'tesoura'][Math.floor(Math.random() * 3)];
      placarPpt('Você ' + PPT[escolha] + '  ×  ' + PPT[minha] + ' Eu');
      await espera(700);
      if (escolha === minha) { reage('surpresa', 2000); falaX(FR_PPT.empate, { balao: false }); }
      else if (GANHA_DE[escolha] === minha) { voce++; reage('surpresa', 2500); som('feliz'); falaX(sorteia(FR_PPT.ganhou), { balao: false }); }
      else { eu++; reage('rindo', 2500); som('risada'); falaX(sorteia(FR_PPT.perdi), { balao: false }); }
      await esperaFala(); await espera(1200);
    }
    placarPpt('Você ' + voce + ' × ' + eu + ' Eu');
    if (j.vivo) { falaX(voce > eu ? FR_PPT.fimVoce : eu > voce ? FR_PPT.fimEu : FR_PPT.fimEmpate, { balao: false }); reage(voce >= eu ? 'feliz' : 'rindo', 3000); await esperaFala(); }
    setTimeout(() => placarPpt(''), 4000);
    return 'pedra, papel e tesoura: a criança fez ' + voce + ' e você ' + eu;
  },
  // ESTATUA: ele danca; quando para, todo mundo vira estatua. A camera ve quem mexeu.
  async estatua(j) {
    let pontos = 0;
    for (let r = 1; r <= 5 && j.vivo; r++) {
      falaX('Dança!', { ms: 1800 }); reage('rindo', 2500); som('risada');
      if (tanqueLivreParaJogo()) tankGet('/man?v=4').catch(() => {});
      await espera(3500 + Math.random() * 4000); if (!j.vivo) break;
      tankGet('/j?x=0&y=0').catch(() => {});
      falaX('Estátua!', { ms: 2500 }); reage('surpresa', 1500); som('oi');
      await espera(900);
      const mexeu = await observaMovimento(3000);
      if (!j.vivo) break;
      if (mexeu === null) { falaX('Não tô vendo ninguém!'); }
      else if (mexeu) { reage('rindo', 2200); som('risada'); falaX('Mexeu! Te vi!', { ms: 2500 }); }
      else { pontos++; reage('feliz', 2000); som('feliz'); falaX('Muito bem! Parecia uma estátua!', { ms: 2500 }); }
      await espera(2000);
    }
    return 'acabou a estátua: a criança ficou parada em ' + pontos + ' de 5 rodadas';
  },
  // ESCONDE-ESCONDE: ele fecha os olhos e conta; depois gira procurando um rosto
  async esconde(j) {
    mostra('dormindo'); balao('Vou contar até 10! Se esconde! 🙈', 3000);
    for (let i = 1; i <= 10 && j.vivo; i++) { balao(i + '…', 900); await espera(1000); }
    if (!j.vivo) return 'parou';
    mostra('normal'); reage('curioso', 2000); balao('Lá vou eu! 👀'); som('oi');
    const ini = Date.now();
    while (j.vivo && Date.now() - ini < 60000) {
      if (vendoAlguem()) {
        tankGet('/j?x=0&y=0').catch(() => {});
        reage('rindo', 2500); som('risada'); balao('ACHEI! 😆', 3000);
        return 'achou a criança em ' + Math.round((Date.now() - ini) / 1000) + ' segundos';
      }
      if (tanqueLivreParaJogo()) { for (let k = 0; k < 3; k++) { await tankGet('/j?x=40&y=0').catch(() => {}); await espera(110); } await tankGet('/j?x=0&y=0').catch(() => {}); }
      await espera(1100);
    }
    reage('triste', 2000); balao('Não te achei… você ganhou! 🏆');
    return 'não achou a criança em 1 minuto; a criança ganhou';
  },
  // PEGA-PEGA: ele corre atras (seguindo o rosto) e quando chega perto "pega"; depois foge
  async pega(j) {
    if (!window.visao) return 'sem câmera';
    balao('Vou te pegar! 😈', 2500); reage('bravo', 1500); som('risada');
    const velAntes = cfg.velSegue, distAntes = cfg.distMin;
    cfg.velSegue = Math.max(velAntes, 75); cfg.distMin = 25;
    await visao.segue();
    const ini = Date.now(); let pegou = false;
    while (j.vivo && Date.now() - ini < 30000) {
      await espera(300);
      if (visao.dist > 0 && visao.dist < 30 && visao.alvo) { pegou = true; break; }
    }
    visao.para(); cfg.velSegue = velAntes; cfg.distMin = distAntes;
    if (!j.vivo) return 'parou';
    if (pegou) {
      reage('rindo', 2500); som('risada'); balao('TE PEGUEI! 😆 Agora me pega!', 3000);
      await espera(1500);
      if (tanqueLivreParaJogo()) { await tankGet('/m?v=5').catch(() => {}); mantemVivo(); await espera(12000); paraVivo(); await tankGet('/m?v=0').catch(() => {}); }
      return 'pegou a criança e depois fugiu dela';
    }
    reage('cansado', 2000); balao('Ufa, você é rápido! 😮‍💨');
    return 'não conseguiu pegar a criança em 30 segundos';
  },
};
const tanqueLivreParaJogo = () => !dirigindo() && tqOk && tqUlt && !tqUlt.p;
// olha os rostos por um tempo: true = alguem mexeu, false = ficou parado, null = ninguem na camera
async function observaMovimento(ms) {
  if (!window.visao) return null;
  if (!visao.ligada) { await visao.liga(); atualizaBotoesCam(); await espera(800); }
  const ini = Date.now(); let ref = null, mexeu = false, viu = false;
  while (Date.now() - ini < ms) {
    const f = visao.rostos[0];
    if (f) {
      viu = true;
      if (!ref) ref = { x: f.x, y: f.y, w: f.w };
      else if (Math.abs(f.x - ref.x) > 0.06 || Math.abs(f.y - ref.y) > 0.06 || Math.abs(f.w - ref.w) > 0.05) mexeu = true;
    }
    await espera(120);
  }
  return viu ? mexeu : null;
}
A.joga = function (nome) {
  if (A.jogo) A.jogo.vivo = false;
  pptEspera = null;
  if (nome === 'parar' || !JOGOS[nome]) { A.jogo = null; placarPpt(''); if (window.visao) visao.para(); tankGet('/j?x=0&y=0').catch(() => {}); return Promise.resolve('brincadeira parada'); }
  if (pet.dormindo) pet.acorda(false);
  const j = A.jogo = { nome, vivo: true };
  interagiu();
  log('brincadeira:', nome);
  const p = JOGOS[nome](j).then(r => { if (A.jogo === j) A.jogo = null; pet.ganha('alegria', 15); pet.ganha('energia', -6); diario('brincou de ' + nome + ': ' + r); return r; })
    .catch(e => { if (A.jogo === j) A.jogo = null; return 'a brincadeira deu erro: ' + (e.message || e); });
  if (nome !== 'ppt') p.then(r => puxaConversa('(A brincadeira terminou: ' + r + '. Comente o resultado com a criança, animado, numa frase.)', 'pedido'));
  return Promise.resolve('começou a brincadeira ' + nome + '. Explique as regras rapidinho numa frase. O app cuida do resto e avisa quando acabar.');
};


// ------------------------------------------------------------ diario (o que aconteceu hoje)
function diario(txt) {
  try {
    const d = JSON.parse(localStorage.getItem('diario') || '{}');
    if (d.dia !== hoje()) { d.dia = hoje(); d.l = []; }
    const h = new Date();
    d.l.push(String(h.getHours()).padStart(2, '0') + ':' + String(h.getMinutes()).padStart(2, '0') + ' ' + txt);
    d.l = d.l.slice(-60);
    localStorage.setItem('diario', JSON.stringify(d));
  } catch (e) { }
}
window.diario = diario;
A.leDiario = () => { try { const d = JSON.parse(localStorage.getItem('diario') || '{}'); return d.dia === hoje() ? d.l : []; } catch (e) { return []; } };

// ------------------------------------------------------------ caminha: com bateria fraca vai ate a marca colorida e dorme
let ultCaminha = 0;
async function vaiPraCaminha(pedido) {
  if (!window.visao) return 'sem câmera';
  if (A.indoCaminha) return 'já estou indo pra caminha';
  if (!tqOk) return 'o tanque não está conectado';
  A.indoCaminha = true; ultCaminha = Date.now();
  try {
    if (!visao.ligada) { if (!await visao.liga()) return 'não consegui ligar a câmera'; atualizaBotoesCam(); await espera(800); }
    balao('Vou pra minha caminha… 🛏️', 3000); reage('cansado', 2000); som('bocejo');
    // procura a marca girando aos pouquinhos
    movendo++;
    try {
      for (let i = 0; i < 14 && !visao.marca; i++) {
        for (let k = 0; k < 3; k++) { await tankGet('/j?x=40&y=0').catch(() => {}); await espera(110); }
        await tankGet('/j?x=0&y=0').catch(() => {}); await espera(800);
      }
    } finally { movendo--; }
    if (!visao.marca) { reage('triste', 2000); balao('Não achei minha caminha 😢'); diario('procurou a caminha e não achou'); return 'não achei a marca ' + cfg.corCaminha + ' da caminha'; }
    await visao.segue('caminha');
    const ini = Date.now(); let chegou = false;
    while (Date.now() - ini < 45000 && visao.seguindo) {
      await espera(300);
      const m = visao.marca;
      if ((m && m.area > 0.22) || (visao.sensorOk && visao.dist > 0 && visao.dist < 14 && m)) { chegou = true; break; }
    }
    visao.para(); atualizaBotoesCam();
    if (!chegou) { balao('Me perdi no caminho… 😵'); return 'não consegui chegar na caminha'; }
    reage('amor', 2000); balao('Cheguei na caminha! 😴'); diario('foi pra caminha' + (tqUlt && tqUlt.bat ? ' (bateria ' + tqUlt.bat + '%)' : ''));
    setTimeout(() => pet.dorme(), 2500);
    return 'cheguei na caminha e vou dormir';
  } finally { A.indoCaminha = false; }
}
A.vaiPraCaminha = vaiPraCaminha;
function caminha() {
  if (!cfg.caminha || A.indoCaminha || pet.dormindo || A.jogo || !tqUlt) return;
  const bat = +tqUlt.bat;
  if (!(bat > 0) || bat >= cfg.batCaminha) return;
  if (conversando() || !tanqueLivre() || Date.now() - ultCaminha < 10 * 60000) return;
  log('bateria do tanque', bat + '%: pede para ir pra caminha (so vai se mandarem)');
  ultCaminha = Date.now();
  puxaConversa('(A bateria do tanque está em ' + bat + '%. Avise que está cansado e pergunte se pode ir para a caminha. Se mandarem, use self.bichinho.cuidar com acao=ir_pra_caminha.)', 'pedido') || falaX('Minha bateria está fraquinha.', { balao: false });
}

// ------------------------------------------------------------ guarda noturno: dormindo, vigia a camera
let ultAlarme = 0, mexidas = 0;
function guarda() {
  if (!cfg.guarda || !pet.dormindo || !window.visao) return;
  if (!visao.ligada) { if (!visao.ligando) visao.liga().then(atualizaBotoesCam); return; }
  const viu = visao.rostos.length > 0, mexeu = visao.movimento > 0.06;
  mexidas = (viu || mexeu) ? mexidas + 1 : 0;
  if (mexidas < 2 || Date.now() - ultAlarme < 60000) return;
  ultAlarme = Date.now();
  mostra('surpresa'); setTimeout(() => { if (pet.dormindo) mostra('dormindo'); }, 4000);
  som('oi'); balao(viu ? 'Quem está aí? 👀' : 'Ouvi… quer dizer, vi alguma coisa! 👀', 3000);
  const foto = visao.foto(800, 0.8), onde = foto && NV.salvaFoto ? NV.salvaFoto(foto, 'guarda') : '';
  diario('guarda noturno: ' + (viu ? 'viu alguém' : 'viu movimento') + (onde ? ' (foto salva)' : ''));
  log('guarda noturno:', viu ? 'rosto' : 'movimento', onde);
}

// ------------------------------------------------------------ fotografo de sorrisos
let ultSorriso = 0;
function flash() { const d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:99;opacity:.9;transition:opacity .4s'; document.body.appendChild(d); setTimeout(() => { d.style.opacity = 0; }, 60); setTimeout(() => d.remove(), 500); }
async function guardaFoto(motivo, contagem) {
  if (!window.visao) throw new Error('sem câmera');
  if (!visao.ligada) { await visao.liga(); atualizaBotoesCam(); await espera(1200); }
  if (contagem) for (const n of ['3', '2', '1', '📸']) { balao(n, 800); await espera(800); }
  const f = visao.foto(1280, 0.9);
  if (!f) throw new Error('a câmera ainda não tem imagem');
  if (!(window.bebe && bebe.ativo)) { flash(); som('oi'); }
  const onde = NV.salvaFoto ? NV.salvaFoto(f, motivo || 'foto') : '';
  diario('tirou uma foto' + (motivo ? ' (' + motivo + ')' : ''));
  return onde ? 'foto guardada em ' + onde : 'não consegui guardar a foto';
}
function sorriso(v) {
  if (!cfg.fotoSorriso || pet.dormindo || A.jogo || Date.now() - ultSorriso < 3 * 60000) return;
  const p = v.pessoas.find(p => p.feliz > 0.92 && p.w > 0.15);
  if (!p) return;
  const d = JSON.parse(localStorage.getItem('sorrisos') || '{}');
  if (d.dia !== hoje()) { d.dia = hoje(); d.n = 0; }
  if (d.n >= 20) return;
  ultSorriso = Date.now(); d.n++; localStorage.setItem('sorrisos', JSON.stringify(d));
  reage('feliz', 2000); balao('Que sorriso lindo! 📸');
  guardaFoto('sorriso' + (p.nome ? '_' + p.nome : '')).then(r => log('fotógrafo de sorrisos:', r)).catch(() => {});
}
const aoReconhecerApp = window.aoReconhecer;
window.aoReconhecer = v => { aoReconhecerApp && aoReconhecerApp(v); try { sorriso(v); } catch (e) { } };
FERRAMENTAS.push({ name: 'self.camera.guardar_foto',
  description: 'Foto de lembrança (conta 3, 2, 1) na galeria. Quando pedirem "tira uma foto minha".',
  inputSchema: { type: 'object', properties: {}, required: [] },
  run: () => guardaFoto('lembranca', true) });

// ------------------------------------------------------------ dancar com musica (pelo microfone)
const env = [];            // nivel de cada quadro de 60 ms (ultimos ~6 s)
let musica = 0, dancando = false, batida = 0, ultBatida = 0, ultDancinha = 0;
window.aoQuadroMic = m => {
  env.push(m); if (env.length > 100) env.shift();
  ouvePalma(m);
  window.bebe && bebe.ouve && bebe.ouve(m);
  if (dancando && batida && performance.now() - ultBatida > batida * 0.95) { ultBatida = performance.now(); rosto.pulo = 0.6; }
};
function ouveMusica() {
  if (!cfg.danca || env.length < 100 || pet.dormindo || estado === 'falando' || A.jogo) { if (dancando) paraDanca(); return; }
  const n = env.length, media = env.reduce((a, b) => a + b, 0) / n;
  const continuo = env.filter(x => x > media * 0.45).length / n;     // musica quase nao tem silencio (fala tem)
  const on = env.map((x, i) => i ? Math.max(0, x - env[i - 1]) : 0);  // ataques (batidas)
  const mo = on.reduce((a, b) => a + b, 0) / n;
  let melhor = 0, lag = 0, e0 = 0;
  for (let i = 0; i < n; i++) e0 += (on[i] - mo) * (on[i] - mo);
  for (let L = 5; L <= 17; L++) {                                      // 0,3 a 1 s entre batidas (60 a 200 bpm)
    let c = 0; for (let i = L; i < n; i++) c += (on[i] - mo) * (on[i - L] - mo);
    c /= e0 || 1; if (c > melhor) { melhor = c; lag = L; }
  }
  const eh = media > 0.03 && continuo > 0.8 && melhor > 0.25;
  musica = eh ? Math.min(3, musica + 1) : Math.max(0, musica - 1);
  if (musica >= 2 && !dancando) {
    dancando = true; batida = lag * 60; log('música! batida ~' + Math.round(60000 / batida) + ' bpm');
    reage('rindo', 2500); balao(sorteia(['🎵 Que música boa!', '🎶 Bora dançar!', '💃 Uhuu, música!']), 2500); diario('dançou com música');
  }
  if (dancando) {
    batida = lag ? lag * 60 : batida;
    if (musica === 0) paraDanca();
    else if (Date.now() - ultDancinha > 12000) { ultDancinha = Date.now(); rosto.pulo = 0.8; }   // so os olhos dancam (o tanque so com comando)
  }
}
function paraDanca() { dancando = false; batida = 0; }

// ------------------------------------------------------------ procurar quem falou (o celular nao sabe de que lado veio a voz: gira ate achar um rosto)
let ultProcuraVoz = 0;
window.aoOuvirFala = () => {
  interagiu();
  // calmo: nao gira o tanque procurando quem falou (so a voz comanda o movimento); os olhos ficam atentos
  if (!vendoAlguem() && Date.now() - ultProcuraVoz > 30000) { ultProcuraVoz = Date.now(); window.ficaCurioso && ficaCurioso(2500); }
};

// ------------------------------------------------------------ mapa de obstaculos pela bussola do celular
const mapa = Array.from({ length: 12 }, () => null);   // 12 setores de 30 graus: {d, t}
let rumo = null;
window.rumoBussola = () => window.mapa && window.mapa.imuOk && window.mapa.imuOk() ? window.mapa.rumo() : rumo;   // giroscopio do tanque se ligado   // usado pela busca do seguir (volta de 360)
function bussola(a, b, g) {   // rumo da bussola a partir da orientacao do celular (formula do W3C)
  const r = Math.PI / 180, cA = Math.cos(a * r), sA = Math.sin(a * r), sB = Math.sin(b * r), cG = Math.cos(g * r), sG = Math.sin(g * r);
  const Vx = -cA * sG - sA * sB * cG, Vy = -sA * sG + cA * sB * cG;
  let h = Math.atan(Vx / Vy); if (Vy < 0) h += Math.PI; else if (Vx < 0) h += 2 * Math.PI;
  return h / r;
}
const aoGirar = e => { if (e.alpha != null && (e.absolute || e.type === 'deviceorientationabsolute')) rumo = bussola(e.alpha, e.beta, e.gamma); };
addEventListener('deviceorientationabsolute', aoGirar);
addEventListener('deviceorientation', e => { if (e.absolute) aoGirar(e); });
setInterval(() => {   // guarda a distancia do sensor no setor para onde o tanque esta virado
  if (rumo == null || !tqUlt || !tqUlt.s || !(tqUlt.d > 0)) return;
  mapa[Math.round(rumo / 30) % 12] = { d: Math.min(300, tqUlt.d), t: Date.now() };
}, 500);
const NOMES_LADO = ['frente', 'frente-direita', 'direita', 'atrás-direita', 'atrás-direita', 'atrás', 'atrás', 'atrás-esquerda', 'atrás-esquerda', 'esquerda', 'frente-esquerda', 'frente-esquerda'];
function descreveMapa() {
  const novo = window.mapa && mapa.arredores && mapa.arredores(); if (novo) return novo;
  if (rumo == null) return 'não tenho bússola no celular, então não sei para que lado estou virado';
  const aqui = Math.round(rumo / 30) % 12, l = [];
  for (let k = 0; k < 12; k++) {
    const m = mapa[(aqui + k) % 12];
    if (m && Date.now() - m.t < 10 * 60000) l.push(NOMES_LADO[k] + ': ' + (m.d < 40 ? 'obstáculo a ' + Math.round(m.d) + ' cm' : 'livre (' + Math.round(m.d) + ' cm)'));
  }
  return l.length ? 'O que eu lembro em volta: ' + l.join('; ') + '.' : 'ainda não conheço os lados daqui; preciso girar um pouco para olhar em volta';
}
async function vaiProLivre() {
  if (rumo == null) return descreveMapa();
  if (!tanqueLivre()) return 'o tanque está ocupado';
  movendo++;
  try {
    // da uma volta olhando em volta se o mapa estiver vazio
    if (mapa.filter(m => m && Date.now() - m.t < 10 * 60000).length < 6)
      for (let i = 0; i < 16; i++) { await tankGet('/j?x=45&y=0').catch(() => {}); await espera(220); }
    await tankGet('/j?x=0&y=0').catch(() => {});
    let best = -1, bd = 0;
    mapa.forEach((m, i) => { if (m && m.d > bd) { bd = m.d; best = i; } });
    if (best < 0) return 'não consegui ler o sensor';
    for (let i = 0; i < 30; i++) {           // gira ate o rumo do setor mais livre
      const dif = ((best * 30 - rumo + 540) % 360) - 180;
      if (Math.abs(dif) < 18) break;
      await tankGet('/j?x=' + (dif > 0 ? 45 : -45) + '&y=0').catch(() => {}); await espera(150);
    }
    for (let i = 0; i < 8; i++) { const j = await tankGet('/j?x=0&y=55').catch(() => null); if (j && j.d > 0 && j.d < 35) break; await espera(130); }
    await tankGet('/j?x=0&y=0').catch(() => {});
    diario('explorou e foi para o lado mais livre');
    return 'fui para o lado mais livre (' + Math.round(bd) + ' cm). ' + descreveMapa();
  } finally { movendo--; }
}
FERRAMENTAS.push({ name: 'self.tanque.mapa',
  description: 'Mapa: ver=obstáculos; lugares; onde; ensinar+lugar (cômodo ou coisa); ir+lugar (também coisa: "cadê a árvore"); passear; mapear (explora sozinho).',
  inputSchema: { type: 'object', properties: { acao: { type: 'string', enum: ['ver', 'ir_livre', 'lugares', 'onde', 'ensinar', 'ir', 'passear', 'mapear'] }, lugar: { type: 'string' } }, required: ['acao'] },
  run: async a => {
    const M = window.mapa;
    if (a.acao === 'ir_livre') return vaiProLivre();
    if (!M || a.acao === 'ver') return descreveMapa();
    if (a.acao === 'lugares') return M.resumo();
    if (a.acao === 'onde') { const r = await M.ondeEstou(true); return r ? 'estou ' + r.nome : 'não reconheci o lugar. ' + M.resumo(); }
    if (a.acao === 'ensinar') return M.ensina(a.lugar);
    if (a.acao === 'passear') { comecaAtividade('passear'); return M.passeia(true); }
    if (a.acao === 'mapear') { comecaAtividade('mapear'); M.mapeia().then(r => { balao(r, 8000); log(r); }); return 'comecei a mapear a casa sozinho (aviso quando terminar)'; }
    if (a.acao === 'ir') { const o = M.onde(a.lugar); if (!o) return 'não sei onde fica ' + a.lugar + '. ' + M.resumo() + ' Peça para me levarem até lá e dizerem "' + a.lugar + ' fica aqui".'; comecaAtividade('ir'); M.levaAte(a.lugar).then(r => { balao(r, 5000); log(r); }); return o.txt + '; indo até lá (aviso quando chegar)'; }
    return 'ação inválida';
  } });

// ============================================================ modos do menu (engrenagem)
window.avisaPais = (texto, foto) => { try { NV.aviso && NV.aviso(texto, foto || ''); } catch (e) { } log('aviso para os pais:', texto); };
const FR_MODOS = { vigiaLiga: 'Modo vigia ligado. Vou cuidar da casa!', vigiaDesliga: 'Modo vigia desligado.', exploraLiga: 'Vou explorar a casa!', exploraDesliga: 'Cansei de explorar!',
  musica: 'Música! Bora dançar!', gostou: 'Gostou da minha dança?', palmasLiga: 'Bate palmas que eu danço!', palmasDesliga: 'Parei de dançar.', estudo: 'Hora de estudar!' };
window.FRASES_JOGOS = (window.FRASES_JOGOS || []).concat(Object.values(FR_MODOS), ['Bom dia! Hora de acordar!']);
A.modo = null;   // 'vigia' | 'explora' | 'palmas'
A.paraModo = () => paraModoMenu();
function paraModoMenu() {
  if (A.modo === 'vigia' || A.modo === 'explora') { if (window.mapa) mapa.para(); tankGet('/j?x=0&y=0').catch(() => {}); paraVivo(); }
  clearInterval(A.modoT); A.modo = null;
}
// ---- VIGIA DA CASA: patrulha (anda um pouco, para e olha), foto de quem nao conhece e aviso no celular dos pais
let vigiaFase = 0, ultAvisoVigia = {};
A.vigia = async on => {
  paraModoMenu();
  if (!on) { falaX(FR_MODOS.vigiaDesliga, { balao: false }); return 'vigia desligado'; }
  A.modo = 'vigia'; vigiaFase = Date.now();
  if (window.visao && !visao.ligada) { await visao.liga(); atualizaBotoesCam(); }
  falaX(FR_MODOS.vigiaLiga, { balao: false }); avisaPais('Modo vigia ligado');
  A.modoT = setInterval(() => {
    if (A.modo !== 'vigia' || !window.visao) return;
    const t = Date.now(), ciclo = (t - vigiaFase) % 100000;           // 30 s andando, 70 s parado olhando
    if (ciclo < 2000 && tanqueLivreParaJogo() && window.mapa && !mapa.passeando) mapa.passeia(true);   // patrulha devagar, desviando
    else if (ciclo > 30000 && ciclo < 32500 && window.mapa && mapa.passeando) mapa.para();
    const recentes = t - (visao.ultPessoas || 0) < 3000 ? visao.pessoas : [];
    const quem = recentes.find(p => p.nome), estranho = recentes.find(p => !p.nome && p.w > 0.08);
    const chave = estranho ? '?' : quem ? quem.nome : (ciclo > 33000 && visao.movimento > 0.08 ? 'mov' : '');
    if (!chave || t - (ultAvisoVigia[chave] || 0) < (chave === '?' ? 60000 : 300000)) return;
    ultAvisoVigia[chave] = t;
    const foto = visao.foto(640, 0.7);
    if (chave === '?') { avisaPais('Pessoa que eu não conheço na frente do tanque!', foto); NV.salvaFoto && foto && NV.salvaFoto(foto, 'vigia'); reage('surpresa', 2000); }
    else if (chave === 'mov') avisaPais('Vi movimento perto do tanque.', foto);
    else avisaPais('Vi ' + chave + '.', foto);
  }, 1500);
  return 'vigia ligado: patrulho a casa e aviso no celular dos pais (página do tanque, porta 8080)';
};
// ---- EXPLORAR comentando o que ve
A.explora = async on => {
  paraModoMenu();
  if (!on) { falaX(FR_MODOS.exploraDesliga, { balao: false }); return 'parei de explorar'; }
  A.modo = 'explora';
  if (window.visao && !visao.ligada) { await visao.liga(); atualizaBotoesCam(); }
  falaX(FR_MODOS.exploraLiga, { balao: false });
  if (tanqueLivreParaJogo() && window.mapa) mapa.passeia(true);   // anda devagar pela casa desviando (velocidade do R1/R2)
  let ultComentario = Date.now();
  A.modoT = setInterval(() => {
    if (A.modo !== 'explora' || !window.visao) return;
    if (Date.now() - ultComentario > 25000 && (visao.objetos.length || visao.rostos.length || visao.corpos.length)) {
      if (puxaConversa('(Você está explorando a casa sozinho com o tanque. A câmera vê: ' + visao.descreve() + ' Comente o que achou numa frase curta e curiosa.)', 'pedido')) ultComentario = Date.now();
    }
    if (Date.now() - ultComentario > 180000) A.explora(false);    // 3 min sem nada: cansa
  }, 3000);
  return 'explorando';
};
// ---- MUSICA: toca uma musica e danca no ritmo
let musicaT = [];
A.paraMusica = () => { musicaT.forEach(clearTimeout); musicaT = []; if (window.bebe && bebe.paraMusicas) bebe.paraMusicas(); };
A.musica = () => {
  if (!window.bebe || !bebe.toca) return 'sem músicas';
  A.paraMusica();
  falaX(FR_MODOS.musica, { balao: false }); reage('rindo', 2500);
  musicaT.push(setTimeout(() => {
    let lado = 1;
    const m = bebe.toca(null, i => { rosto.pulo = 0.7; if (i % 4 === 0 && tanqueLivreParaJogo()) { lado = -lado; anda(30 * lado, 0, 250); } });
    musicaT.push(setTimeout(() => { musicaT = []; falaX(FR_MODOS.gostou, { balao: false }); }, m.fim + 400));
  }, 2500));
  return 'tocando música';
};
// ---- DANCAR COM PALMAS: cada palma = um passinho
let ultPalma = 0, ladoPalma = 1;
A.palmas = on => {
  paraModoMenu();
  if (!on) { falaX(FR_MODOS.palmasDesliga, { balao: false }); return 'parei'; }
  A.modo = 'palmas'; falaX(FR_MODOS.palmasLiga, { balao: false });
  A.modoT = setInterval(() => { if (Date.now() - ultPalma > 120000 && A.modo === 'palmas') A.palmas(false); }, 10000);
  ultPalma = Date.now();
  return 'dançando com palmas';
};
function ouvePalma(m) {
  if (A.modo !== 'palmas' || estado === 'falando' || Date.now() < vozLocalAte) return;
  const n = env.length; if (n < 10) return;
  const media = env.slice(-30).reduce((a, b) => a + b, 0) / Math.min(30, n);
  if (m > 0.12 && m > media * 3 && performance.now() - (ouvePalma.t || 0) > 250) {
    ouvePalma.t = performance.now(); ultPalma = Date.now();
    rosto.pulo = 0.8; ladoPalma = -ladoPalma;
    if (tanqueLivreParaJogo()) anda(50 * ladoPalma, 0, 220);
  }
}
// ---- ESTUDO: tabuada, perguntas e ler o que mostrarem para a camera (a IA conduz)
A.estudo = tipo => {
  falaX(FR_MODOS.estudo, { balao: false });
  const t = { tabuada: 'Comece um treino de tabuada com a criança: pergunte uma conta de cada vez (ex.: quanto é 7 vezes 8?), espere a resposta, diga se acertou com carinho e explique se errou. Faça 10 contas e no fim diga quantas acertou.',
    perguntas: 'Comece um jogo de perguntas de escola para criança (ciências, português, geografia, animais): uma pergunta por vez, espere a resposta, explique a resposta certa numa frase. Faça 8 perguntas e diga o placar.',
    ler: 'Peça para a criança mostrar para a câmera o texto ou a lição. Quando ela mostrar, use self.camera.take_photo com a pergunta "leia o texto da foto" e leia em voz alta devagar; depois ajude a entender.' }[tipo] || '';
  setTimeout(() => { if (!puxaConversa('(' + t + ')', 'pedido')) msg({ type: 'listen', state: 'detect', text: '(' + t + ')' }); }, 2500);
  return 'estudo: ' + tipo;
};
// ---- ROTINA: previsao do tempo (Open-Meteo, sem chave) para o bom dia
const TEMPO = { 0: 'céu limpo', 1: 'quase sem nuvens', 2: 'algumas nuvens', 3: 'nublado', 45: 'neblina', 48: 'neblina', 51: 'garoa', 53: 'garoa', 55: 'garoa forte', 61: 'chuva fraca', 63: 'chuva', 65: 'chuva forte', 80: 'pancadas de chuva', 81: 'pancadas de chuva', 82: 'chuva muito forte', 95: 'trovoadas', 96: 'trovoadas', 99: 'trovoadas' };
A.previsao = async () => {
  const cid = String(cfg.cidade || '').trim(); if (!cid) return '';
  try {
    let g = JSON.parse(localStorage.getItem('geoCidade') || 'null');
    if (!g || g.nome !== cid) {
      const r = await (await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=pt&name=' + encodeURIComponent(cid))).json();
      const x = r.results && r.results[0]; if (!x) return '';
      g = { nome: cid, lat: x.latitude, lon: x.longitude }; localStorage.setItem('geoCidade', JSON.stringify(g));
    }
    const f = await (await fetch('https://api.open-meteo.com/v1/forecast?timezone=auto&forecast_days=1&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&latitude=' + g.lat + '&longitude=' + g.lon)).json();
    const d = f.daily; if (!d) return '';
    return 'Previsão de hoje em ' + cid + ': ' + (TEMPO[d.weather_code[0]] || 'tempo variado') + ', mínima de ' + Math.round(d.temperature_2m_min[0]) + ' e máxima de ' + Math.round(d.temperature_2m_max[0]) + ' graus' + (d.precipitation_probability_max[0] >= 40 ? ', com ' + d.precipitation_probability_max[0] + '% de chance de chuva' : '') + '.';
  } catch (e) { log('previsão do tempo falhou:', String(e.message || e)); return ''; }
};
A.previsaoTxt = ''; A.previsaoDia = '';
setInterval(() => { if (cfg.cidade && A.previsaoDia !== hoje()) A.previsao().then(t => { if (t) { A.previsaoTxt = t; A.previsaoDia = hoje(); } }); }, 60000);

setInterval(() => { if (window.bebe && bebe.ativo) return; try { rotina(); humor(); caminha(); guarda(); ouveMusica(); } catch (e) { log('autonomia:', String(e.message || e)); } }, 2000);
})();
