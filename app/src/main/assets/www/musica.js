// MUSICA (Spotify): "toca X" -> cara feliz, pergunta "Quer que eu dance?" e so depois toca.
// Sim: dança no ritmo (as batidas vem do som do celular) sem parar ate: "para", L2 do controle,
// tirar do chao (giroscopio) ou tocar na tela. Parar a dança nao para a musica ("pausa a musica" para).
// Nao precisa de login nem chave: o app pede para o Spotify buscar e tocar; pausa/proxima vao por teclas de midia.
(() => {
const MU = window.musica = { tocando: false, dancando: false, perguntando: null, busca: '' };
const nv = () => window.Android || window.__mockAndroid;
const temNativo = () => !!(nv() && nv().spotify);
const sp = (a, t) => { try { return String(nv().spotify(a, t || '')); } catch (e) { return 'erro'; } };
const diz = t => window.falaX ? falaX(t, { balao: true }) : window.balao && balao(t);
const esp = ms => new Promise(r => setTimeout(r, ms));
let ger = 0, n = 0, ultBat = 0, intervalo = 520, feliz = 0, paradoVezes = 0, reserva = 0;

MU.tem = () => temNativo() && sp('tem') === 'sim';

// pede uma musica: pergunta antes se quer que ele dance (pergunta=false: a IA pergunta por ele)
MU.toca = (busca, o = {}) => {
  busca = String(busca || '').replace(/\b(no|do|pelo) spotify\b/g, '').trim();
  if (!temNativo()) return 'este app ainda não sabe tocar música';
  if (!MU.tem()) { diz('Não achei o Spotify neste celular.'); return 'o Spotify não está instalado no celular'; }
  MU.busca = busca || 'músicas infantis';
  ficaFeliz(true);
  clearTimeout(MU.perguntando && MU.perguntando.timer);
  MU.perguntando = { t: Date.now(), timer: setTimeout(() => { if (MU.perguntando) { MU.perguntando = null; comeca(false); } }, o.espera || 10000) };
  if (o.pergunta !== false) diz('Vou tocar ' + (busca || 'uma música') + '! Quer que eu dance?');
  return 'perguntei se quer que eu dance; a resposta eu mesmo entendo';
};

// resposta da pergunta (chamado no comeco do comandoVoz)
MU.responde = t => {
  if (!MU.perguntando) return false;
  const sim = /\b(sim|quero|pode|dan[cç]a|bora|vamos|claro|uhum|aham|isso|ok|t[aá] bom|yes)\b/.test(t);
  const nao = /\b(n[aã]o|nem|s[oó] (toca|a m[uú]sica)|sem dan[cç]ar)\b/.test(t);
  if (!sim && !nao) return false;
  clearTimeout(MU.perguntando.timer); MU.perguntando = null;
  try { ultCmdVoz = { k: 'musica:dancar', t: Date.now() }; } catch (e) { }
  comeca(sim && !nao);
  return true;
};

function comeca(dancar) {
  sp('toca', MU.busca); MU.tocando = true; paradoVezes = 0;
  window.log && log('música: ' + MU.busca + (dancar ? ' (dançando)' : ''));
  window.balao && balao('🎵 ' + MU.busca, 4000);
  window.diario && diario('tocou ' + MU.busca + (dancar ? ' e dançou' : ''));
  if (dancar) setTimeout(() => MU.danca(), 2600);   // espera o Spotify comecar e o rosto voltar
  else window.falaX && falaX('Tá bom, só a música!', { balao: false, soGuardada: true });
}

function ficaFeliz(tanque) { feliz = Date.now(); window.reage && reage('feliz', 4500, !!tanque); }
setInterval(() => {   // enquanto toca: cara feliz; percebe se pausaram por fora
  if (!MU.tocando || !temNativo()) return;
  if (sp('tocando') === 'sim') { paradoVezes = 0; if (Date.now() - feliz > 3500) { ficaFeliz(false); if (window.rosto && !MU.dancando) rosto.pulo = 0.3; } }
  else if (++paradoVezes >= 3) { MU.tocando = false; if (MU.dancando) MU.paraDanca(); }
}, 3000);

// ---- a dança: cada batida e um passo (sem batida medida, segue ~115 bpm)
MU.danca = () => {
  if (MU.dancando) return 'já estou dançando';
  if (window.comecaAtividade) comecaAtividade('app:musica');
  if (window.assumeMovimento) assumeMovimento('jogo');
  MU.dancando = true; const g = ++ger; n = 0; ultBat = 0;
  const r = temNativo() ? sp('ritmo') : 'sem';
  window.log && log('ritmo da música: ' + r);
  window.reage && reage('rindo', 2500, true);
  reserva = setInterval(() => { if (MU.dancando && g === ger && Date.now() - ultBat > 1400) passo(0.6, true); }, 520);
  return 'dançando no ritmo até mandarem parar';
};
MU.batida = forca => {   // chamado pelo Android a cada batida dos graves
  if (!MU.dancando) return;
  const agora = Date.now();
  if (ultBat && agora - ultBat < 1500) intervalo = intervalo * 0.8 + (agora - ultBat) * 0.2;
  ultBat = agora;
  passo(forca, false);
};
const PASSOS = ['esq', 'dir', 'esq', 'dir', 'frente', 'tras', 'cabeca', 'pulinho'];
async function passo(forca, reservaRitmo) {
  const g = ger; n++;
  if (window.rosto) rosto.pulo = Math.min(1, 0.35 + forca * 0.6);
  if (n % 2 === 0) tankGet('/cab?v=' + (n % 4 === 0 ? 62 : 40)).catch(() => {});   // a placa respeita os limites do servo
  if (n % 32 === 0) { tankGet('/sacode?n=6&f=70&ms=80').catch(() => {}); return; }
  if (n % 16 === 8) { tankGet('/gira?g=' + (n % 32 < 16 ? 25 : -25)).catch(() => {}); return; }
  const p = PASSOS[Math.floor(n / 2) % PASSOS.length], f = 0.6 + Math.min(1, forca) * 0.4;
  const x = p === 'esq' ? -45 * f : p === 'dir' ? 45 * f : 0, y = p === 'frente' ? 32 * f : p === 'tras' ? -32 * f : 0;
  if (!x && !y) return;
  const dura = Math.max(160, Math.min(420, intervalo * 0.6)), fim = Date.now() + dura;
  while (Date.now() < fim && MU.dancando && g === ger) { tankGet('/j?x=' + Math.round(x) + '&y=' + Math.round(y)).catch(() => {}); await esp(130); }
  if (g === ger) tankGet('/j?x=0&y=0').catch(() => {});
}
MU.paraDanca = () => {
  if (!MU.dancando) return;
  MU.dancando = false; ger++; clearInterval(reserva);
  if (temNativo()) sp('semritmo');
  tankGet('/j?x=0&y=0').catch(() => {}); tankGet('/cab?v=50').catch(() => {});
};

// ---- controles
MU.pausa = () => { MU.paraDanca(); sp('pausa'); MU.tocando = false; return 'pausei a música'; };
MU.continua = () => { sp('continua'); MU.tocando = true; ficaFeliz(false); return 'continuando a música'; };
MU.proxima = () => { sp('proxima'); MU.tocando = true; return 'próxima música'; };
MU.anterior = () => { sp('anterior'); MU.tocando = true; return 'música anterior'; };
MU.volume = mais => { sp(mais ? 'mais' : 'menos'); return mais ? 'aumentei o volume' : 'abaixei o volume'; };
MU.erro = e => { MU.tocando = false; diz('Não consegui abrir o Spotify.'); window.log && log('spotify: ' + e); };

// tocar na tela durante a dança: para de dançar (a música continua)
window.addEventListener('pointerdown', () => {
  if (!MU.dancando) return;
  if (window.pararTudo) pararTudo('toque na tela', true, { semFala: true }); else MU.paraDanca();
  window.falaX && falaX('Parei de dançar!', { balao: true, soGuardada: true });
}, true);

window.FRASES_JOGOS = (window.FRASES_JOGOS || []).concat(['Não achei o Spotify neste celular.', 'Tá bom, só a música!', 'Parei de dançar!', 'Não consegui abrir o Spotify.']);

// ferramenta da IA: pedindo musica, quem pergunta "quer que eu dance?" e a propria IA
FERRAMENTAS.push({ name: 'self.musica',
  description: 'Spotify. tocar+busca: depois só pergunte "Quer que eu dance?". dancar, pausar, continuar, proxima, anterior.',
  inputSchema: { type: 'object', properties: { acao: { type: 'string', enum: ['tocar', 'dancar', 'pausar', 'continuar', 'proxima', 'anterior'] }, busca: { type: 'string' } }, required: ['acao'] },
  run: a => {
    switch (a.acao) {
      case 'tocar': return MU.toca(a.busca, { pergunta: false, espera: 15000 });
      case 'dancar': if (MU.perguntando) { clearTimeout(MU.perguntando.timer); MU.perguntando = null; comeca(true); return 'tocando e dançando'; } return MU.danca();
      case 'pausar': return MU.pausa();
      case 'continuar': return MU.continua();
      case 'proxima': return MU.proxima();
      case 'anterior': return MU.anterior();
      case 'mais_alto': return MU.volume(true);
      case 'mais_baixo': return MU.volume(false);
    }
    return 'ação desconhecida';
  } });
})();
