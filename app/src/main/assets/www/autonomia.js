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
const tanqueLivre = () => tqOk && tqUlt && !tqUlt.m && !tqUlt.p && !movendo && !(window.visao && visao.seguindo) && !A.jogo;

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
  }
  // primeira pessoa que ele ve em cada periodo: cumprimenta conforme a hora
  if (!pet.dormindo && vendoAlguem()) {
    const chave = hoje() + periodo(h);
    if (A.cumprimentou !== chave && !A.jogo) {
      const extra = h >= 11.5 && h < 13.5 ? ' Pergunte se já almoçou.' : h >= 6 && h < 9 ? ' Pergunte se dormiu bem.' : '';
      const ok = puxaConversa('(É ' + periodo(h) + ', ' + horaTxt(h) + '. Você acabou de ver alguém pela primeira vez neste período. Dê ' + saudacao(h).replace(/[^\wÀ-ú ]/g, '').trim().toLowerCase() + ' de um jeito alegre.' + extra + ')', true);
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
    if (agora - ultAcao > 90000) {
      ultAcao = agora;
      reage('triste', 2000); som('triste');
      balao(sorteia(['Cadê todo mundo? 🥺', 'Tô sozinho…', 'Alguém quer brincar?', 'Ei! Tem alguém aí?']), 3000);
      if (tanqueLivre() && Math.random() < 0.6) procuraAlguem();
    }
    return;
  }
  // com alguem por perto e animado: convida para brincar
  if (vendoAlguem() && !conversando() && pet.alegria > 55 && pet.energia > 40 && agora - ultConvite > 8 * 60000 && estado === 'ouvindo') {
    ultConvite = agora;
    const jogo = sorteia(['estátua', 'esconde-esconde', 'pega-pega']);
    reage('feliz', 1800);
    puxaConversa('(Você está animado e tem alguém na sua frente. Convide para brincar de ' + jogo + '. Se a pessoa topar, use self.brincadeira com jogo=' + { 'estátua': 'estatua', 'esconde-esconde': 'esconde', 'pega-pega': 'pega' }[jogo] + '.)');
    return;
  }
  // cansado: boceja e as vezes cochila sozinho
  if (pet.energia < 20 && !conversando() && agora - ultAcao > 60000) {
    ultAcao = agora; reage('sono', 2200); som('bocejo'); balao('Que soninho… 🥱');
    if (pet.energia < 8 && !vendoAlguem()) setTimeout(() => { if (!conversando()) pet.dorme(); }, 3000);
    return;
  }
  // com fome: pede comida pra quem estiver olhando
  if (pet.fome < 25 && vendoAlguem() && !conversando() && agora - ultAcao > 3 * 60000) {
    ultAcao = agora; reage('triste', 1500);
    puxaConversa('(Você está com fome. Peça comida para a criança de um jeito engraçado. Ela pode te dar comida tocando no botão de comida ou pedindo para você comer.)');
  }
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
const JOGOS = {
  // ESTATUA: ele danca; quando para, todo mundo vira estatua. A camera ve quem mexeu.
  async estatua(j) {
    let pontos = 0;
    for (let r = 1; r <= 5 && j.vivo; r++) {
      balao('Dança! 💃', 1800); reage('rindo', 2500); som('risada');
      if (tanqueLivreParaJogo()) tankGet('/man?v=4').catch(() => {});
      await espera(3500 + Math.random() * 4000); if (!j.vivo) break;
      tankGet('/j?x=0&y=0').catch(() => {});
      balao('ESTÁTUA! 🗿', 2500); reage('surpresa', 1500); som('oi');
      await espera(900);
      const mexeu = await observaMovimento(3000);
      if (!j.vivo) break;
      if (mexeu === null) { balao('Não tô vendo ninguém! 🔍'); }
      else if (mexeu) { reage('rindo', 2200); som('risada'); balao('Mexeu! Te vi! 😆', 2500); }
      else { pontos++; reage('feliz', 2000); som('feliz'); balao('Muito bem! Parecia uma estátua! 👏', 2500); }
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
const tanqueLivreParaJogo = () => tqOk && tqUlt && !tqUlt.p;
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
  if (nome === 'parar' || !JOGOS[nome]) { A.jogo = null; if (window.visao) visao.para(); tankGet('/j?x=0&y=0').catch(() => {}); return Promise.resolve('brincadeira parada'); }
  if (pet.dormindo) pet.acorda(false);
  const j = A.jogo = { nome, vivo: true };
  interagiu();
  log('brincadeira:', nome);
  const p = JOGOS[nome](j).then(r => { if (A.jogo === j) A.jogo = null; pet.ganha('alegria', 15); pet.ganha('energia', -6); diario('brincou de ' + nome + ': ' + r); return r; })
    .catch(e => { if (A.jogo === j) A.jogo = null; return 'a brincadeira deu erro: ' + (e.message || e); });
  p.then(r => puxaConversa('(A brincadeira terminou: ' + r + '. Comente o resultado com a criança, animado, numa frase.)', true));
  return Promise.resolve('começou a brincadeira ' + nome + '. Explique as regras rapidinho numa frase. O app cuida do resto e avisa quando acabar.');
};

FERRAMENTAS.push({ name: 'self.brincadeira',
  description: 'Brincadeiras com a criança, usando câmera e tanque. jogo: estatua (você dança e para; quem mexer perde), esconde (você conta até 10 e procura), pega (você corre atrás e depois foge), parar.',
  inputSchema: { type: 'object', properties: { jogo: { type: 'string', enum: ['estatua', 'esconde', 'pega', 'parar'] } }, required: ['jogo'] },
  run: a => A.joga(a.jogo) });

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

setInterval(() => { try { rotina(); humor(); } catch (e) { log('autonomia:', String(e.message || e)); } }, 2000);
})();
