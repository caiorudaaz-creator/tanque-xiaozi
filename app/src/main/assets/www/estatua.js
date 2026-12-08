// JOGO DA ESTATUA: "Danca!" (o robo rebola um pouquinho) e "Estatua!" (ninguem se mexe).
// A camera ve se a crianca na frente se mexeu ("Eu ganhei, voce se mexeu!").
// As vezes o proprio robo da uma mexidinha "sem querer"; o giroscopio do tanque percebe e ele admite: "Eu me mexi, eu perdi!".
// Sem o giroscopio, quem percebe a mexida dele e a camera (a imagem inteira anda).
(() => {
const E = window.estatua = { jogando: false };
let ger = 0;
const esp = ms => new Promise(r => setTimeout(r, ms));
const vivo = g => g === ger && E.jogando;
const diz = t => window.falaX ? falaX(t, { balao: true }) : window.balao && balao(t);
const sorteia = l => l[Math.floor(Math.random() * l.length)];
const temGente = () => window.visao && (visao.rostos.length || (Date.now() - (visao.ultObjetos || 0) < 2500 && (visao.corpos || []).length));
const rumoTanque = () => window.mapa && mapa.imuOk && mapa.imuOk() ? mapa.imu.iy : null;   // graus medidos pela placa

E.para = () => { if (!E.jogando) return; E.jogando = false; ger++; tankGet('/j?x=0&y=0').catch(() => {}); };

// mexidinha "sem querer": um toquinho de giro bem curto
async function mexidinha(g) {
  const lado = Math.random() < 0.5 ? -1 : 1, fim = Date.now() + 220;
  while (Date.now() < fim && vivo(g)) { await tankGet('/j?x=' + lado * 30 + '&y=0').catch(() => {}); await esp(90); }
  await tankGet('/j?x=0&y=0').catch(() => {});
}

// uma rodada: devolve 'crianca' (ela se mexeu), 'robo' (ele se mexeu), 'ninguem' ou null (parou / sem ninguem)
async function rodada(g, n) {
  diz(sorteia(['Dança!', 'Dança, dança!', 'Mexe, mexe!']));
  const dur = 3000 + Math.random() * 4000, fim = Date.now() + dur; let lado = 1;
  while (Date.now() < fim && vivo(g)) {   // rebolando para animar
    await tankGet('/j?x=' + lado * 24 + '&y=0').catch(() => {}); await esp(260); lado = -lado;
    await tankGet('/j?x=0&y=0').catch(() => {}); await esp(240);
  }
  if (!vivo(g)) return null;
  await tankGet('/j?x=0&y=0').catch(() => {});
  diz('Estátua!'); window.reage && reage('surpresa', 1500, false);
  await esp(900);                                  // o tanque assenta e a camera se acerta
  if (!vivo(g)) return null;
  if (!temGente()) { diz('Cadê você? Fica na frente da câmera!'); await esp(3000); return temGente() ? 'denovo' : null; }
  // linha de base do movimento da imagem com todo mundo parado
  let base = 0, nb = 0; const tb = Date.now() + 500;
  while (Date.now() < tb && vivo(g)) { base += visao.mudanca || 0; nb++; await esp(80); }
  base = nb ? base / nb : 0;
  const limite = Math.max(0.035, base * 3 + 0.01);
  const vaiMexer = Math.random() < 0.4, quando = Date.now() + 1200 + Math.random() * 3000;
  let mexeu = false, ignoraAte = 0, acima = 0, rumo0 = null, fluxo0 = 0;
  const tFim = Date.now() + 6000;
  while (Date.now() < tFim && vivo(g)) {
    if (vaiMexer && !mexeu && Date.now() > quando) {
      mexeu = true; rumo0 = rumoTanque(); fluxo0 = visao.fluxoAcc || 0;
      await mexidinha(g); ignoraAte = Date.now() + 1300;
      await esp(500);
      const r1 = rumoTanque(), dRumo = rumo0 != null && r1 != null ? Math.abs(r1 - rumo0) : null, dImg = Math.abs((visao.fluxoAcc || 0) - fluxo0);
      log('estátua: mexidinha do robô — giroscópio ' + (dRumo == null ? '-' : dRumo.toFixed(1) + '°') + ', imagem ' + (dImg * 100).toFixed(1) + '%');
      if ((dRumo != null && dRumo > 1) || (dRumo == null && dImg > 0.01)) return 'robo';
      continue;
    }
    if (Date.now() > ignoraAte) {
      const m = visao.mudanca || 0;
      acima = m > limite ? acima + 1 : 0;
      if (acima >= 2) return 'crianca';
    }
    await esp(150);
  }
  return vivo(g) ? 'ninguem' : null;
}

E.joga = async function () {
  if (!window.visao) return 'sem câmera';
  if (window.comecaAtividade) comecaAtividade('app:estatua');
  const g = ++ger; E.jogando = true;
  if (window.visao && !visao.ligada && visao.liga) await visao.liga();
  diz('Vamos brincar de estátua! Quando eu disser estátua, ninguém se mexe. Nem eu!');
  await esp(4500);
  const placar = { voce: 0, eu: 0 };
  for (let n = 0; n < 5 && vivo(g); n++) {
    const r = await rodada(g, n);
    if (!vivo(g)) break;
    if (r === null) { diz('Não te achei. Vamos brincar outra hora!'); break; }
    if (r === 'denovo') { n--; continue; }
    if (r === 'crianca') { placar.eu++; window.reage && reage('rindo', 2500, false); diz(sorteia(['Eu ganhei! Você se mexeu!', 'Te peguei! Você se mexeu!'])); }
    else if (r === 'robo') { placar.voce++; window.reage && reage('triste', 2500, false); diz(sorteia(['Ops! Eu me mexi, eu perdi!', 'Eu me mexi! Ponto para você!'])); }
    else { placar.voce++; window.reage && reage('feliz', 2500, false); diz('Muito bem! Você ficou paradinho. Ponto para você!'); }
    await esp(3500);
  }
  if (vivo(g)) {
    const t = placar.voce > placar.eu ? 'Você ganhou de ' + placar.voce + ' a ' + placar.eu + '! Parabéns!' : placar.eu > placar.voce ? 'Eu ganhei de ' + placar.eu + ' a ' + placar.voce + '! Vamos de novo outra hora?' : 'Empatamos! ' + placar.eu + ' a ' + placar.voce + '!';
    diz(t); window.reage && reage(placar.voce >= placar.eu ? 'feliz' : 'rindo', 3000, false);
    E.jogando = false; if (window.encerraAtividade && window.atividade && atividade.nome === 'app:estatua') encerraAtividade('fim da estátua');
  }
  return 'estátua: você ' + placar.voce + ' x ' + placar.eu + ' eu';
};
window.FRASES_JOGOS = (window.FRASES_JOGOS || []).concat(['Dança!', 'Dança, dança!', 'Mexe, mexe!', 'Estátua!', 'Cadê você? Fica na frente da câmera!', 'Eu ganhei! Você se mexeu!', 'Te peguei! Você se mexeu!', 'Ops! Eu me mexi, eu perdi!', 'Eu me mexi! Ponto para você!', 'Muito bem! Você ficou paradinho. Ponto para você!']);
})();
