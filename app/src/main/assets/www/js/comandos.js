// COMANDOS: a lista unica do que o amiguinho sabe fazer. A IA do XiaoZhi chama pelo MCP;
// algumas frases simples ("para!", "a arvore fica aqui", "cade a arvore?") tambem funcionam direto, sem esperar a IA.
// Faz primeiro e fala depois ("Pronto, girei 90 graus"); uma acao nova cancela a anterior.
import { VERSAO, log, simples, ouve, avisa, espera, cfg, salvaCfg, sorteia } from './nucleo.js';
import { pede, agora } from './ponte.js';
import { tanque } from './tanque.js';
import * as tq from './tanque.js';
import * as acoes from './acoes.js';
import { voz } from './voz.js';
import { visao, descreve, foto, fotoNova, aprendeCoisa, oQueEIsso, rotuloDe, aprendeRosto, coisasConhecidas, corDoMeio, quemEAgora, garanteLigada } from './visao.js';
import { memoria } from './memoria.js';
import { mapa, vaiAte } from './mapa.js';
import { segue, alvoDoTexto } from './seguir.js';
import { emocao, emocoes } from './rosto.js';
import { musica } from './musica.js';
import { tuya } from './tuya.js';
import { cuida, ensina, distancia, tocaMusiquinha, paraMusiquinha } from './baba.js';
import { procuraPessoa, estima } from './onde.js';
import { frase } from './jeito.js';
import { estatua, jokenpo } from './brincadeiras.js';
import { pessoasDaCena } from './pessoas.js';

const S = (props, req = []) => ({ type: 'object', properties: props, required: req });
const num = d => ({ type: 'number', description: d }), txt = d => ({ type: 'string', description: d });

// "pronto": o que ele diz DEPOIS de fazer (faz primeiro, fala depois)
const FIM = { perdi: 'Ih, perdi de vista.', bloqueado: 'Não consegui passar, tem coisa no caminho.', pego: 'Opa, me pegaram!',
  obstaculo: 'Parei, tem uma coisa na frente.', 'sem placa': 'Não consegui, o tanque não está conectado.', demorou: 'Não consegui terminar.' };
const lado = g => g < 0 ? 'esquerda' : 'direita';
function prontoDe(f, a, r) {
  if (r === 'cancelado' || r === 'outro movimento' || r === 'já estou fazendo isso') return '';
  if (typeof r === 'string' && FIM[r]) return FIM[r];
  return f.pronto ? f.pronto(a, r) : (typeof r === 'string' && /^(não|nao|erro)/i.test(r) ? r : 'Pronto!');
}
// PROCURAR uma coisa: gira devagar (passos de 25 graus pelo giroscopio), espera a camera firmar e olha.
// Coisa ensinada: compara com as fotos guardadas; coisa que o detector conhece (planta, bola...): pelo detector;
// outra coisa: pergunta ao servidor de visao a cada passo. Achou duas vezes seguidas: centraliza, para e avisa.
const CAMPO = 62;
async function procuraCoisa(nome, ficha) {
  const rotulo = rotuloDe(nome);
  tq.rostoMeio();
  visao.querCoisa++; visao.procurando = rotulo || nome;
  try {
    let girado = 0, visto = 0;
    // ja vi essa coisa antes? vira direto para onde estava (onde.js lembra coisas tambem)
    const est = rotulo ? estima('obj:' + rotulo) : null;
    if (est && Math.abs(est.rel) > 15) { log('procurar', nome, ': vi a', Math.round(est.rel) + '°'); await tq.gira(est.rel, () => ficha.cancelado); }
    while (!ficha.cancelado && girado <= 360) {
      await espera(rotulo ? 900 : 300);             // camera firma e o detector olha uns quadros
      if (ficha.cancelado) break;
      let x = null;
      if (rotulo) {
        const o = visao.cena.objetos.filter(o => o.rotulo === rotulo && (o.aprendida || o.score >= 0.5)).sort((a, b) => b.score - a.score)[0];
        if (o) x = o.x;
      } else {
        const r = await perguntaFoto('Tem ' + nome + ' nesta foto? Responda só com uma palavra: ESQUERDA, MEIO ou DIREITA (onde está na foto), ou NAO se não tiver.', null, 480);
        const t = simples(String(r));
        if (/esquerda/.test(t)) x = 0.2; else if (/direita/.test(t)) x = 0.8; else if (/\bmeio\b|centro/.test(t)) x = 0.5;
        if (x !== null && cfg.camEspelho) x = 1 - x;
      }
      if (x !== null) {
        if (++visto >= (rotulo ? 2 : 1)) {
          const g = Math.round((x - 0.5) * CAMPO);
          if (Math.abs(g) > 6) await tq.gira(g, () => ficha.cancelado);
          return ficha.cancelado ? 'cancelado' : 'achei';
        }
        continue;                                      // viu uma vez: olha de novo antes de dizer que achou
      }
      visto = 0;
      await tq.gira(25, () => ficha.cancelado); girado += 25;
    }
    return ficha.cancelado ? 'cancelado' : 'nao achei';
  } finally { visao.querCoisa--; visao.procurando = ''; }
}

export const FERRAMENTAS = [
  { nome: 'self.tanque.andar', desc: 'Anda em cm (negativo = ré). Para sozinho antes de bater.',
    params: S({ cm: num('distância em cm, -300 a 300') }, ['cm']), age: true,
    pronto: a => (+a.cm < 0 ? 'Pronto, andei ' + Math.abs(Math.round(+a.cm)) + ' centímetros de ré.' : 'Pronto, andei ' + Math.round(+a.cm) + ' centímetros.'),
    faz: a => acoes.comeca('andar', f => tq.andaCm(Math.max(-300, Math.min(300, +a.cm || 0)), 70, () => f.cancelado)) },
  { nome: 'self.tanque.girar', desc: 'Gira no lugar (graus; + direita, − esquerda; 360 = volta).',
    params: S({ graus: num('graus, -720 a 720') }, ['graus']), age: true,
    pronto: a => { const g = Math.round(+a.graus || 0), m = Math.abs(g); return 'Pronto, girei ' + m + ' graus' + (m % 360 ? ' para a ' + lado(g) : '') + '!'; },
    faz: a => acoes.comeca('girar', f => tq.gira(Math.max(-720, Math.min(720, +a.graus || 0)), () => f.cancelado)) },
  { nome: 'self.tanque.parar', desc: 'Para tudo na hora: movimento, seguir, explorar, dança.', params: S({}),
    faz: () => { acoes.para('pedido'); musica.danca(false); return 'parei'; } },
  { nome: 'self.tanque.cabeca', desc: 'Mexe a cabeça (rosto): olhar para cima, para o meio ou para baixo.',
    params: S({ para: { type: 'string', enum: ['cima', 'meio', 'baixo'] } }, ['para']), age: true,
    pronto: a => 'Pronto, estou olhando ' + (a.para === 'meio' ? 'para a frente' : 'para ' + a.para) + '.',
    faz: a => a.para === 'meio' ? tq.rostoMeio() : tq.rosto(a.para === 'cima' ? 100 : 0) },
  { nome: 'self.tanque.manobra', desc: 'Faz uma manobra divertida.',
    params: S({ nome: { type: 'string', enum: ['danca', 'sacode', 'zigue', 'treme'] } }, ['nome']), age: true,
    pronto: a => a.nome === 'danca' ? 'Pronto, dancei! Você gostou?' : a.nome === 'sacode' ? 'Pronto, me sacudi todinho!' : 'Pronto!',
    faz: a => acoes.comeca('manobra', f => tq.manobra(a.nome, () => f.cancelado)) },
  { nome: 'self.tanque.velocidade', desc: 'Muda a velocidade (pct 20-100) e/ou a distância mínima dos obstáculos (cm 8-100).', params: S({ pct: num('%'), cm: num('cm') }),
    pronto: a => a.cm ? 'Pronto, fico a ' + Math.round(+a.cm) + ' centímetros das coisas.' : 'Pronto, velocidade ' + Math.round(+a.pct) + ' por cento.',
    faz: async a => {
      const r = [];
      if (+a.pct) { await tq.velocidade(Math.max(20, Math.min(100, +a.pct))); r.push('velocidade ' + Math.round(+a.pct) + '%'); }
      if (+a.cm) { await tq.distanciaMinima(Math.max(8, Math.min(100, +a.cm))); r.push('distância mínima ' + Math.round(+a.cm) + ' cm'); }
      return r.join(', ') || 'nada mudou';
    } },
  { nome: 'self.tanque.seguir', desc: 'Segue pessoa (nome ou "eu"), parte do corpo (mão, pé) ou coisa (bola; "isso" = o do meio da câmera) até mandarem parar.',
    params: S({ alvo: txt('o que seguir') }, ['alvo']), age: true,
    continua: true, pronto: (a, r) => r === 'câmera desligada' ? 'Minha câmera está desligada.' : '', comecou: a => /^(eu|mim|me|voce|você)$/i.test(String(a.alvo).trim()) ? 'Pronto, estou te seguindo.' : 'Pronto, estou seguindo ' + a.alvo + '.',
    faz: a => { const alvo = alvoDoTexto(a.alvo, memoria.pessoas().map(p => p.nome)); return acoes.comeca('seguir', f => segue(alvo, f)); } },
  { nome: 'self.tanque.explorar', desc: 'Passeia sozinho pela casa desviando das coisas, desenhando o mapa.', params: S({}), age: true,
    continua: true, comecou: () => 'Oba, vou explorar!', pronto: () => '',
    faz: () => acoes.comeca('explorar', async f => {
      await tq.explora(); await new Promise(r => setTimeout(r, 700));
      const ate = Date.now() + 180000;   // 3 minutos e volta a ficar quieto
      while (!f.cancelado && tanque.e.mov === 'explora' && Date.now() < ate) await new Promise(r => setTimeout(r, 300));
      if (!f.cancelado) tq.para();
      return 'parou';
    }) },
  { nome: 'self.tanque.procurar', desc: 'Procura alguém (vazio/nome) ou uma coisa ("a planta"), olhando em volta.',
    params: S({ nome: txt('pessoa ou coisa (vazio = alguém)') }), age: true,
    faz: a => acoes.comeca('procurar', f => ehPessoa(a.nome) ? procuraPessoa(GENTE.test(String(a.nome || '').trim()) ? '' : a.nome, f) : procuraCoisa(a.nome, f)),
    pronto: (a, r) => ehPessoa(a.nome)
      ? (r === 'achei' ? (a.nome && !GENTE.test(String(a.nome).trim()) ? frase('acheiNome', a.nome) : frase('achei')) : a.nome && !GENTE.test(String(a.nome).trim()) ? frase('naoAcheiNome', a.nome) : frase('naoAchei'))
      : (r === 'achei' ? achouFrase(a.nome) : 'Dei uma volta inteira e não encontrei ' + a.nome + '. Me mostra onde está?') },
  { nome: 'self.tanque.estado', desc: 'Bateria, distância na frente, se está andando, onde está no mapa.', params: S({}),
    faz: () => { const e = tanque.e; if (!tanque.online) return 'a placa do tanque não está conectada';
      return `bateria ${e.bat}%; obstáculo a ${e.dok ? e.d + ' cm' : '? cm'}; ${e.mov}; ${mapa.ondeEstou() ? 'perto de ' + mapa.ondeEstou() : 'posição ' + Math.round(tanque.pose.x) + ',' + Math.round(tanque.pose.y)}; giroscópio ${e.imu ? 'ok' : 'desligado'}`; } },
  { nome: 'self.mapa.marcar', desc: 'Marca no mapa onde estou: uma coisa ("a árvore fica aqui") ou cômodo ("aqui é a sala").',
    params: S({ nome: txt('nome da coisa ou cômodo'), tipo: { type: 'string', enum: ['coisa', 'comodo'] } }, ['nome']),
    pronto: a => 'Pronto, guardei: ' + a.nome + (a.tipo === 'comodo' ? '.' : ' fica aqui.'),
    faz: a => { mapa.marcaAqui(a.nome, a.tipo === 'comodo' ? 'comodo' : 'coisa'); return 'guardei: ' + a.nome + ' fica aqui'; } },
  { nome: 'self.mapa.ir_ate', desc: 'Vai até uma coisa ou cômodo marcado no mapa ("cadê a árvore?", "vai para a cozinha").',
    params: S({ nome: txt('nome') }, ['nome']), age: true, antes: a => memoria.lugar(a.nome) ? '' : 'não sei onde fica ' + a.nome + '. Me leve até lá e diga "' + a.nome + ' fica aqui".',
    comecou: a => 'Estou indo até ' + a.nome + '.', pronto: (a, r) => r === 'cheguei' ? 'Pronto, cheguei! Aqui é ' + a.nome + '.' : 'Pronto!',
    faz: a => acoes.comeca('ir até ' + a.nome, f => vaiAte(a.nome, f)) },
  { nome: 'self.mapa.lugares', desc: 'Lista as coisas e cômodos marcados no mapa e onde estou.', params: S({}),
    faz: () => { const l = memoria.lugares(); return (l.length ? 'marcados: ' + l.map(x => x.nome + ' (' + Math.round(mapa.distancia(x) / 10) * 10 + ' cm daqui)').join(', ') : 'nada marcado ainda') + (mapa.ondeEstou() ? '. Estou perto de: ' + mapa.ondeEstou() : ''); } },
  { nome: 'self.camera.o_que_vejo', desc: 'Tira uma foto NOVA e diz o que aparece. Chame de novo a cada "o que você vê?".', params: S({}), faz: () => vendoAgora() },
  { nome: 'self.camera.coisa', desc: 'Coisas ensinadas: aprender (mostram e dizem o nome), o_que_e (o da frente), esquecer.',
    params: S({ acao: { type: 'string', enum: ['aprender', 'o_que_e', 'esquecer'] }, nome: txt('nome'), historia: txt('história') }, ['acao']), faz: a => coisaEnsinada(a.acao, a.nome, a.historia) },
  { nome: 'self.camera.cor', desc: 'Diz a cor do que está bem no meio da câmera ("que cor é essa?").', params: S({}),
    faz: () => { const c = corDoMeio(); return c ? 'a cor no meio da câmera é ' + c : 'a câmera não está mandando imagem agora'; } },
  { nome: 'self.camera.take_photo', desc: 'Tira uma foto e pergunta a um modelo de visão (para ler, cores, detalhes).',
    params: S({ question: txt('pergunta sobre a foto') }, ['question']), faz: (a, ctx) => perguntaFoto(a.question, ctx) },
  { nome: 'self.pessoas.aprender_rosto', desc: 'Grava o rosto de quem está na frente com esse nome.',
    params: S({ nome: txt('nome da pessoa') }, ['nome']),
    faz: async a => { emocao('curioso', 4000); const n = await aprendeRosto(a.nome); return 'aprendi o rosto de ' + a.nome + ' (' + n + ' fotos)'; } },
  { nome: 'self.memoria.lembrar', desc: 'Guarda para sempre algo que contaram (sobre uma pessoa ou geral).',
    params: S({ fato: txt('o que guardar'), pessoa: txt('de quem é (opcional)') }, ['fato']),
    pronto: () => 'Pronto, guardei na minha memória.',
    faz: a => { if (a.pessoa) memoria.sobre(a.pessoa, a.fato); else memoria.lembra(a.fato); return 'guardei'; } },
  { nome: 'self.memoria.buscar', desc: 'Procura na memória permanente (pessoas, fatos, lugares).', params: S({ assunto: txt('assunto ou nome') }),
    faz: a => { const r = memoria.busca(a.assunto || ''); return r.length ? r.join('\n') : 'não lembro de nada sobre isso'; } },
  { nome: 'self.rosto.emocao', desc: 'Mostra uma emoção nos olhos e nas luzes.', params: S({ emocao: { type: 'string', enum: emocoes() } }, ['emocao']),
    faz: a => emocao(a.emocao, 5000) ? 'ok' : 'não conheço essa emoção' },
  { nome: 'self.musica.tocar', desc: 'Toca uma música no Spotify (nome, artista ou estilo).', params: S({ busca: txt('o que tocar') }, ['busca']), age: true,
    pronto: (a, r) => r === 'ok' ? 'Pronto, coloquei ' + a.busca + '.' : r, faz: a => musica.toca(a.busca) },
  { nome: 'self.musica.controlar', desc: 'Controla a música e a dança: pausa, continua, próxima, anterior, mais alto, mais baixo, dançar, parar de dançar.',
    params: S({ acao: { type: 'string', enum: ['pausa', 'continua', 'proxima', 'anterior', 'mais', 'menos', 'dancar', 'parar_danca'] } }, ['acao']),
    faz: a => a.acao === 'dancar' ? musica.danca(true) : a.acao === 'parar_danca' ? musica.danca(false) : musica.controla(a.acao) },
  { nome: 'self.casa.aparelho', desc: 'Liga/desliga aparelho da casa (Tuya) pelo nome, ou lista.',
    params: S({ nome: txt('nome do aparelho (vazio para listar)'), ligar: { type: 'boolean' } }),
    faz: async a => { if (!tuya.configurada()) return 'a casa inteligente não está configurada (Menu > Configurar > Casa)';
      if (!a.nome) return 'aparelhos: ' + (await tuya.lista()).map(d => d.nome + (d.online ? '' : ' (desligado da tomada)')).join(', ');
      return tuya.liga(a.nome, a.ligar !== false); },
    pronto: (a, r) => /^(liguei|desliguei)/.test(r) ? 'Pronto, ' + r + '.' : r },
  { nome: 'self.brincar', desc: 'Brinca de estátua ou jokenpô (pedra, papel e tesoura) com a câmera.',
    params: S({ jogo: { type: 'string', enum: ['estatua', 'jokenpo'] } }, ['jogo']), age: true, continua: true, comecou: () => '', pronto: () => '',
    faz: a => a.jogo === 'jokenpo' ? acoes.comeca('jokenpô', f => jokenpo(f)) : acoes.comeca('estátua', f => estatua(f)) },
  { nome: 'self.baba.ligar', desc: 'Liga a babá eletrônica: vigia o bebê de longe, conversa, toca musiquinhas e avisa os pais.',
    params: S({ nome: txt('nome do bebê (opcional)') }), age: true, continua: true, comecou: () => 'Pronto, estou de olho em ' + (cfg.babaNome || 'neném') + '.', pronto: () => '',
    faz: a => { if (a.nome) { cfg.babaNome = a.nome; salvaCfg(); } return acoes.comeca('babá', cuida); } },
  { nome: 'self.baba.musiquinha', desc: 'Toca uma musiquinha infantil no celular (sem Spotify). Vazio = sorteia; "parar" = para.',
    params: S({ nome: txt('nome, vazio ou parar') }),
    pronto: () => '', faz: a => /^parar$/i.test(a.nome || '') ? (paraMusiquinha(), 'parei a musiquinha') : 'tocando ' + tocaMusiquinha(a.nome) },
  { nome: 'self.baba.ensinar_palavra', desc: 'Repete uma palavra para o bebê aprender (papai...). Vazio = para.',
    params: S({ palavra: txt('palavra') }), pronto: (a, r) => 'Pronto, ' + r + '.', faz: a => ensina(a.palavra) },
  { nome: 'self.baba.distancia', desc: 'Distância mínima da babá até o bebê (cm).', params: S({ cm: num('cm') }, ['cm']),
    pronto: (a, r) => 'Pronto, ' + r + '.', faz: a => distancia(a.cm) },
  { nome: 'self.audio.bluetooth', desc: 'Conecta numa caixa de som Bluetooth pareada, pelo nome ou apelido ("som da sala").',
    params: S({ nome: txt('nome ou apelido (vazio = a última)') }), pronto: (a, r) => /^conectei/.test(r) ? 'Pronto, ' + r + '!' : r,
    faz: a => musica.bluetooth(a.nome) },
  { nome: 'self.audio.volume', desc: 'Volume do celular (0 a 100).', params: S({ pct: num('volume') }, ['pct']), faz: a => 'volume ' + musica.volume(+a.pct) + '%' },
];

// ------------------------------------------------------------------ foto para o servidor de visao do XiaoZhi
async function perguntaFoto(pergunta, ctx, largura = 640) {
  const v = (ctx && ctx.url) ? ctx : voz.visao;
  const jpeg = await fotoNova(largura, 0.85);
  if (!jpeg) return 'a câmera não está mandando imagem agora';
  log('foto para a visão:', Math.round(jpeg.length * 0.75 / 1024) + ' KB');
  if (!v || !v.url) return descreve() + ' (sem servidor de visão: descrição feita pelo celular)';
  const ids = JSON.parse(agora('ids')), cab = { 'Device-Id': ids.mac, 'Client-Id': ids.uuid };
  if (v.token) cab.Authorization = 'Bearer ' + v.token;
  emocao('curioso', 3000);
  const r = await pede('foto', { url: v.url, cab, pergunta: pergunta || 'O que você vê?', jpeg });
  return r.status === 200 ? r.texto : 'não consegui mandar a foto (' + r.status + '). Pelo celular: ' + descreve();
}

async function coisaEnsinada(acao, nome, historia = '') {
  nome = String(nome || '').trim().replace(/^(o|a|um|uma) /i, '');
  if (acao === 'aprender') {
    if (!nome) return 'preciso do nome da coisa';
    emocao('curioso', 5000);
    try { await aprendeCoisa(nome, historia); } catch (e) { return 'não consegui aprender: ' + (e.message || e); }
    if (historia) memoria.lembra(nome + ': ' + historia);
    emocao('feliz', 3000);
    return 'aprendi: isso é ' + nome;
  }
  if (acao === 'esquecer') return memoria.esqueceCoisa(nome) ? 'esqueci ' + nome : 'não conheço ' + nome;
  const q = await oQueEIsso();
  if (q) return 'é ' + q.nome + ' (me ensinaram)';
  return vendoAgora();
}
const GENTE = /^(alguem|alguém|gente|uma pessoa|pessoa|eu|mim|voce|você)$/i;
const ehPessoa = nome => !nome || GENTE.test(String(nome).trim()) || memoria.pessoas().some(p => p.rostos.length && simples(p.nome) === simples(nome));
function achouFrase(nome) {
  const c = memoria.coisa(nome), n = c ? c.nome : String(nome).replace(/^(o|a|os|as|um|uma) /i, '');
  const art = /^(minha|meu|sua|seu)\b/i.test(n) ? '' : (/a$|agem$|ade$/i.test(n.split(' ')[0]) ? 'a ' : 'o ');
  return sorteia(['Ó, encontrei ' + art + doRobo(n) + '! Está bem na minha frente.', 'Achei! ' + (art ? art.trim().toUpperCase() + ' ' : '') + doRobo(n) + ' está bem aqui na minha frente!']);
}
/** "o que voce esta vendo?": sempre um quadro novo da camera, analisado agora (servidor de visao), mais quem o celular reconhece */
const PERGUNTA_VER = 'Descreva em português do Brasil, em 2 ou 3 frases curtas, o que aparece nesta foto agora: pessoas (o que estão fazendo), ' +
  'objetos e animais com cor e onde estão (na frente, ao lado, no fundo) e que lugar parece ser. Seja específico, não invente.';
async function vendoAgora(foco = '') {
  if (!visao.ligada) { await garanteLigada(); await espera(800); }   // camera desligada nos ajustes: liga para olhar
  const local = descreve();
  const v = voz.visao;
  if (!v || !v.url) return local;
  const r = await perguntaFoto(PERGUNTA_VER + (foco ? ' ' + foco : ''), null, 480);
  if (/^não consegui/.test(r)) return local;
  let txt = r;
  try { const j = JSON.parse(r); txt = j.response || j.text || j.message || j.result || r; } catch (e) { }
  const nomes = visao.cena.rostos.map(x => x.nome).filter(Boolean).concat(visao.cena.objetos.filter(o => o.aprendida).map(o => o.nome));
  return String(txt) + (nomes.length ? ' (Reconheci: ' + [...new Set(nomes)].join(', ') + '.)' : '');
}
let vendo = false;
async function contaOQueVe(foco = '') {
  if (vendo) return; vendo = true;
  emocao('curioso', 4000);
  try {
    const d = await vendoAgora(foco);
    if (!voz.conectado()) { voz.diz('Estou vendo ' + d.replace(/^vejo /, ''), { forca: true }); return; }
    voz.conta('(Agora mesmo a câmera tirou uma foto nova. O que ela mostra: ' + d + ' Conte para a criança o que você está vendo, em 1 ou 2 frases curtas e animadas, em primeira pessoa.)');
  } finally { vendo = false; }
}

// ------------------------------------------------------------------ executar (vale para MCP, voz direta, menu)
// Faz primeiro, fala depois: a acao roda na hora; quando termina vem o "Pronto, girei 90 graus".
//   fala 'ia': a resposta volta para a IA, que confirma com a voz dela
//   fala 'eu': o proprio app fala o "pronto" (frases diretas, sem esperar a IA)
const LIMITE_IA = 25000;
let ultimo = { k: '', fim: 0, resp: '' }, emCurso = '';
export async function executa(nome, args = {}, ctx, { fala = '' } = {}) {
  const f = FERRAMENTAS.find(x => x.nome === nome);
  if (!f) throw new Error('não conheço ' + nome);
  const k = nome + simples(JSON.stringify(args));
  if (f.age && emCurso === k) return 'já estou fazendo isso';
  if (f.age && ultimo.k === k && Date.now() - ultimo.fim < 6000) return ultimo.resp;   // a IA pediu de novo o que eu acabei de fazer
  log('comando', nome, args, fala ? '(' + fala + ')' : '');
  if (f.antes) { const recusa = f.antes(args); if (recusa) { if (fala === 'eu') voz.diz(recusa, { forca: true }); return recusa; } }
  const diz = t => { if (fala === 'eu' && t) voz.diz(t, { forca: true }); };
  if (!f.age) {
    const r = await f.faz(args, ctx), t = typeof r === 'string' ? r : 'ok';
    const p = f.pronto ? prontoDe(f, args, t) : '';
    diz(p);
    return fala === 'ia' && p ? t + '. Confirme numa frase curta: "' + p + '"' : t;
  }
  emCurso = k;
  const tarefa = Promise.resolve().then(() => f.faz(args, ctx));
  const acaba = r => { if (emCurso === k) emCurso = ''; const p = prontoDe(f, args, r); ultimo = { k, fim: Date.now(), resp: 'feito. ' + (p || 'ok') }; return p; };
  const TEMPO = {};
  const r = await Promise.race([tarefa, espera(f.continua ? 1200 : LIMITE_IA).then(() => TEMPO)]).catch(e => 'não deu: ' + (e.message || e));
  if (r !== TEMPO) {   // terminou
    const p = acaba(r);
    diz(p);
    if (fala === 'ia') return p ? 'Terminei. Confirme agora numa frase curta, do seu jeito: "' + p + '"' : 'parei';
    return p || String(r);
  }
  // ainda fazendo (seguir, explorar, caminho longo): avisa que comecou e fala o "pronto" quando acabar
  tarefa.then(r2 => { const p = acaba(r2); if (p && fala) voz.diz(p, { forca: true }); }, () => acaba('cancelado'));
  const c = f.comecou ? f.comecou(args) : 'Comecei.';
  diz(c);
  return fala === 'ia' ? 'Já comecei e continua até mandarem parar. Confirme numa frase curta: "' + c + '"' : c;
}

// ------------------------------------------------------------------ MCP (o XiaoZhi chama as ferramentas por aqui)
const MCP_NOVO = '2026-07-28', MCP_ANTIGO = '2024-11-05', INFO = { name: 'amiguinho', version: VERSAO };
const SEM_AVISO = ' Faça antes de falar.';
export function listaMcp() { return FERRAMENTAS.map(f => ({ name: f.nome, description: f.desc + (f.age || f.pronto ? SEM_AVISO : ''), inputSchema: f.params })); }
export async function mcp(p) {
  if (!p || p.jsonrpc !== '2.0' || p.id === undefined || p.id === null) return null;   // notificacao: sem resposta
  const prm = p.params || {}, versao = prm._meta && prm._meta['io.modelcontextprotocol/protocolVersion'];
  const res = result => ({ jsonrpc: '2.0', id: p.id, result: versao ? Object.assign({ resultType: 'complete' }, result, { _meta: { 'io.modelcontextprotocol/serverInfo': INFO } }) : result });
  const erro = (code, message, data) => ({ jsonrpc: '2.0', id: p.id, error: { code, message, data } });
  if (versao && versao !== MCP_NOVO) return erro(-32022, 'Unsupported protocol version', { supported: [MCP_NOVO, MCP_ANTIGO], requested: versao });
  switch (p.method) {
    case 'initialize': {
      const v = prm.capabilities && prm.capabilities.vision;
      if (v && v.url) { voz.visao = { url: v.url, token: v.token || '' }; log('servidor de visão disponível'); }
      return { jsonrpc: '2.0', id: p.id, result: { protocolVersion: MCP_ANTIGO, capabilities: { tools: {} }, serverInfo: INFO } };
    }
    case 'server/discover':
      if (!versao) return erro(-32602, 'Missing protocol metadata');
      return res({ supportedVersions: [MCP_NOVO, MCP_ANTIGO], capabilities: { tools: {}, extensions: { 'me.xiaozhi/vision': {} } }, ttlMs: 60000, cacheScope: 'private' });
    case 'tools/list': {
      const tools = listaMcp();
      return res(versao ? { tools, ttlMs: 60000, cacheScope: 'private' } : { tools });
    }
    case 'tools/call': {
      const ctxVisao = prm.extensions && prm.extensions['me.xiaozhi/vision'] || (prm._meta && prm._meta['me.xiaozhi/vision']);
      try {
        const texto = await executa(prm.name, prm.arguments || {}, ctxVisao, { fala: 'ia' });
        return res({ content: [{ type: 'text', text: String(texto) }], isError: false });
      } catch (e) {
        if (!FERRAMENTAS.find(x => x.nome === prm.name)) return erro(-32602, 'Unknown tool: ' + prm.name);
        return res({ content: [{ type: 'text', text: 'erro: ' + (e.message || e) }], isError: true });
      }
    }
    case 'ping': return res({});
    default: return erro(-32601, 'Method not found');
  }
}

// ------------------------------------------------------------------ frases que funcionam direto (sem esperar a IA)
// (os nomes saem com acento, do jeito que foram ditos)
const PARA = /^(para|pare|parar|chega|stop|fica parado|para tudo)$/;
const FICA_AQUI = /^(?:o |a |os |as )?(.+?) (?:fica|ficam|est[aá]|est[aã]o|mora) aqui$/;
const AQUI_E = /^aqui [eé] (?:o |a )?(.+)$/;
const CADE = /^(?:cad[eê]|onde (?:est[aá]|fica)|vai at[eé]|vai para|vai pra|me leva (?:at[eé]|para|pra)) (?:o |a |os |as )?(.+?)$/;
const COMODOS = /^(sala|cozinha|quarto|banheiro|varanda|corredor|escrit[oó]rio|lavanderia|garagem|quintal)\b/;
// sem acento (comparadas com simples(t))
// numeros falados: "360", "trezentos e sessenta", "noventa", "um metro e meio"
const UN = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13,
  quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60,
  setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700,
  oitocentos: 800, novecentos: 900, mil: 1000, meia: 0.5, meio: 0.5 };
export function numero(txt) {
  const t = String(txt || '').trim();
  if (/^\d+([.,]\d+)?$/.test(t)) return parseFloat(t.replace(',', '.'));
  let n = 0, achou = false;
  for (const p of t.split(/\s+/)) { if (p === 'e') continue; if (!(p in UN)) return NaN; n += UN[p]; achou = true; }
  return achou ? n : NaN;
}
// movimentos com numero: comecam na hora (o app corta o anuncio da IA e fala o "pronto" no fim)
const GIRO = /^(?:gira|gire|girar|vira|vire|virar|roda|rode|rodar)(?: (.+?))?(?: graus?)?(?: (?:pra|para|a) (?:a )?(direita|esquerda))?$/;
const ANDA = /^(?:anda|ande|andar|vai|va|ir)(?: (?:pra|para) (frente|tras))? (.+?) (centimetros?|cm|metros?)(?: (?:pra|para) (frente|tras))?$/;
function movimento(st) {
  let m;
  if ((m = GIRO.exec(st)) && (m[1] || m[2])) {
    let g = m[1] ? numero(m[1].replace(/^(uns|umas|mais) /, '')) : 90;
    if (m[1] && /^(uma )?volta( completa| inteira)?$/.test(m[1])) g = 360;
    if (!isFinite(g) || g <= 0 || g > 720) return false;
    executa('self.tanque.girar', { graus: m[2] === 'esquerda' ? -g : g }, null, { fala: 'eu' }); return true;
  }
  if ((m = ANDA.exec(st))) {
    let n = numero(m[2]); if (!isFinite(n) || n <= 0) return false;
    if (/^metro/.test(m[3])) n *= 100;
    const tras = (m[1] || m[4]) === 'tras';
    executa('self.tanque.andar', { cm: Math.min(300, Math.round(n)) * (tras ? -1 : 1) }, null, { fala: 'eu' }); return true;
  }
  if (/^(?:inventa|invente|cria|crie|faz|faca) (?:uma )?(?:danca|dancinha) (?:nova|inventada|diferente)$|^(?:inventa|invente) (?:uma )?(?:danca|dancinha)$/.test(st)) { voz.corta(); avisa('pedido:dancaNova'); return true; }
  if (/^(?:faz|faca|faz ai|mostra) (?:uma |a )?danc(?:a|inha)|^danc(?:a|ar|e)(?: (?:uma )?(?:dancinha|pra mim|um pouco))?$|^(?:uma )?dancinha$/.test(st)) {
    executa('self.tanque.manobra', { nome: 'danca' }, null, { fala: 'eu' }); return true;
  }
  if (/sacode|cachorrinho/.test(st) && st.split(' ').length <= 5) { executa('self.tanque.manobra', { nome: 'sacode' }, null, { fala: 'eu' }); return true; }
  if (/^(?:faz (?:um )?)?zigue[ -]?zague$/.test(st)) { executa('self.tanque.manobra', { nome: 'zigue' }, null, { fala: 'eu' }); return true; }
  if (/^(?:olha|olhe) (?:pra|para) (cima|baixo|frente)$/.test(st)) { const p = /cima/.test(st) ? 'cima' : /baixo/.test(st) ? 'baixo' : 'meio'; executa('self.tanque.cabeca', { para: p }, null, { fala: 'eu' }); return true; }
  return false;
}
const RAPIDAS = [
  [/^(?:vamos |bora |quero )?(?:brincar|jogar)(?: de| d[ao])? estatua$|^estatua$/, () => executa('self.brincar', { jogo: 'estatua' }, null, { fala: 'eu' })],
  [/^(?:vamos |bora |quero )?(?:brincar|jogar)?(?: de| d[ao])? ?(?:jokenpo|jo ken po|pedra papel(?: e)? tesoura)$/, () => executa('self.brincar', { jogo: 'jokenpo' }, null, { fala: 'eu' })],
  [/^(?:me (?:procura|procure|acha|ache|encontra|encontre)|vem me (?:procurar|achar|encontrar)|cade eu)$/, () => executa('self.tanque.procurar', {}, null, { fala: 'eu' })],
  [/^(me segue|me siga|vem comigo|segue eu)$/, () => executa('self.tanque.seguir', { alvo: 'eu' }, null, { fala: 'eu' })],
  [/^(?:segue|siga|vai atras d[aoe]) (.+)$/, m => executa('self.tanque.seguir', { alvo: m[1] }, null, { fala: 'eu' })],
  [/^vira (?:pra |para |a )?(?:a )?direita$/, () => executa('self.tanque.girar', { graus: 90 }, null, { fala: 'eu' })],
  [/^vira (?:pra |para |a )?(?:a )?esquerda$/, () => executa('self.tanque.girar', { graus: -90 }, null, { fala: 'eu' })],
  [/^(da |faz )?meia volta$/, () => executa('self.tanque.girar', { graus: 180 }, null, { fala: 'eu' })],
  [/^(da uma volta|gira 360|da uma volta completa)$/, () => executa('self.tanque.girar', { graus: 360 }, null, { fala: 'eu' })],
  [/^(vai |anda )?(pra|para) (a )?frente$/, () => executa('self.tanque.andar', { cm: 50 }, null, { fala: 'eu' })],
  [/^(vai |anda )?(pra|para) tras$|^(da )?(uma )?re$/, () => executa('self.tanque.andar', { cm: -30 }, null, { fala: 'eu' })],
  [/^(anda |vai )?(mais )?devagar(zinho)?$/, () => executa('self.tanque.velocidade', { pct: 35 }, null, { fala: 'eu' })],
  [/^(anda |vai )?(mais )?rapido$/, () => executa('self.tanque.velocidade', { pct: 90 }, null, { fala: 'eu' })],
  [/^(?:fica|fique|para|pare|mantenha distancia)(?: sempre)? a (.+?) (centimetros?|cm|metros?) (?:das coisas|dos obstaculos|da parede|de distancia)$|^distancia minima (?:de )?(.+?) (centimetros?|cm|metros?)$/, m => {
    const n = numero(m[1] || m[3]), un = m[2] || m[4]; const cm = /metro/.test(un) ? n * 100 : n;
    if (!isFinite(cm) || cm < 5) return false;
    executa('self.tanque.velocidade', { cm: Math.round(cm) }, null, { fala: 'eu' });
  }],
  [/^(?:conecta|conecte|liga|ligue)(?: o| no| na)? (?:bluetooth|som|caixa de som|caixinha)(?: (?:d[aoe]|no|na) (.+))?$/, m => executa('self.audio.bluetooth', { nome: m[1] || '' }, null, { fala: 'eu' })],
  [/^(?:liga |ativa |modo )?(?:a )?baba(?: eletronica)?$|^(?:cuida|cuide|olha|olhe|vigia) (?:d[ao] |a )?(?:bebe|nenem|neném|livia)$/, () => executa('self.baba.ligar', {}, null, { fala: 'eu' })],
  [/^(?:toca|toque|canta|cante) (?:uma )?musiquinha(?: (.+))?$/, m => executa('self.baba.musiquinha', { nome: m[1] || '' }, null, { fala: 'eu' })],
  [/^(?:para|pare) a musiquinha$/, () => executa('self.baba.musiquinha', { nome: 'parar' }, null, { fala: 'eu' })],
  [/^ensina (?:ela |a [a-z]+ )?a falar (.+)$/, (m, t) => executa('self.baba.ensinar_palavra', { palavra: (/a falar (.+)$/.exec(t) || m)[1] }, null, { fala: 'eu' })],
  [/^velocidade normal$/, () => executa('self.tanque.velocidade', { pct: 60 }, null, { fala: 'eu' })],
  [/^(?:e )?(?:o )?que (?:que )?(?:(?:voce|vc|tu) )?(?:esta|ta|tas|estas) (?:vendo|enxergando)(?: agora| ai| ali| aqui| ai agora)?$|^(?:e )?(?:o )?que (?:que )?(?:voce|vc|tu) (?:ve|ves|enxerga)(?: agora| ai| ali| aqui)?$|^(?:me )?(?:diz|fala|conta|descreve|descreva) o que (?:voce|vc) (?:esta |ta )?(?:vendo|ve)(?: agora| ai)?$|^(?:voce|vc) (?:esta|ta) vendo o que$|^olha (?:ai|aqui) e (?:me )?(?:diz|fala) o que (?:voce|vc) (?:ve|esta vendo)$/, () => contaOQueVe()],
  [/^(que|qual (e )?a) cor (e )?(essa|esse|isso|dessa|desse)$/, () => { const c = corDoMeio(); if (c) voz.diz('É ' + c + '!', { forca: true }); }],
];
// ensinar coisas: "isso é a minha caneca", "essa aqui se chama Dudu", "aprende que isso é uma girafa"
const ENSINA = /^(?:aprend[ae](?: que)? |grav[ae](?: que)? |olha |ó )?(?:isso|isto|esse|essa|este|esta)(?: aqui)? (?:e|se chama|chama) (?:o |a |um |uma )?((?:meu |minha |nosso |nossa |d[aoe] )?[a-zà-ú0-9-]+(?: (?!que )(?:d[aoe] |[a-zà-ú0-9-]+)){0,3}?)(?: (que .+))?$/;
const doRobo = n => String(n).replace(/\bminha\b/g, 'sua').replace(/\bmeu\b/g, 'seu').replace(/\bnossa\b/g, 'nossa');
const ENSINA_T = new RegExp(ENSINA.source.replace('(?:e|se chama|chama)', '(?:e|é|se chama|chama)'));
const NAO_E_NOME = /^(que|quem|qual|pra|para|so|o que|um pouco|muito|bem|bom|boa|legal|lindo|linda|feio|feia|nada|tudo|certo|errado|verdade|mentira|assim|isso|demais|chato|chata|ruim|otimo|engracado|estranho|incrivel|meu deus)\b/;
const O_QUE_E = /^(?:e )?(?:o )?que (?:que )?(?:e|eh) (?:isso|isto|esse|essa|este|esta)(?: aqui| ai)?$|^(?:voce )?sabe o que (?:e|eh) (?:isso|isto)(?: aqui)?$|^(?:isso|isto) (?:e|eh) o que$/;
const ACHA = /^(?:encontr[ae]|ach[ae]|procur[ae]|busc[ae]|vai procurar|vai achar|tenta achar|tente achar)(?: (?:pra mim|para mim))? (?:o |a |os |as |meu |minha |o meu |a minha )?(.+?)(?: pra mim| para mim)?$/;
const ESQUECE_COISA = /^(?:esquece|esqueca) (?:o |a |do |da )?(?:objeto |coisa )?(.+)$/;
const CTRL_MUSICA = [
  [/^(?:(?:a )?proxima(?: musica)?|pula(?: (?:essa|a musica|essa musica))?|passa(?: (?:essa|a musica))?|troca(?: de| a)? musica|outra musica|muda(?: de| a)? musica)$/, 'proxima'],
  [/^(?:(?:a )?musica anterior|volta(?: a| uma)? musica|a anterior)$/, 'anterior'],
  [/^(?:pausa|pausar|pause|(?:para|pare|desliga|desligue)(?: a)? musica|silencio)$/, 'pausa'],
  [/^(?:continua(?: a musica)?|volta a tocar|play|solta(?: a)? musica|despausa)$/, 'continua'],
  [/^(?:(?:mais )?alto|aumenta(?: o)?(?: volume| som)?|mais volume)$/, 'mais'],
  [/^(?:(?:mais )?baixo|abaixa(?: o)?(?: volume| som)?|menos volume)$/, 'menos'],
];
const TOCA = /^(?:toca|toque|coloca|coloque|bota|bote|poe|ponha|quero ouvir|tocar)(?: a| o| uma| um)?(?: musica| musicas| cancao)?(?: d[aoe]| d[ao]s)? (.+)$/;
function comandoDeMusica(st, t) {
  for (const [re, acao] of CTRL_MUSICA) if (re.test(st)) return () => executa('self.musica.controlar', { acao }, null, {});
  const m = TOCA.exec(st);
  if (m && !/musiquinha|^aqui$|^ai$|^isso$/.test(m[1]) && m[1].split(' ').length <= 6) {
    const n = m[1].split(' ').length, busca = t.split(' ').slice(-n).join(' ');   // com acentos, como foi dito
    return () => executa('self.musica.tocar', { busca }, null, { fala: 'eu' });
  }
  return null;
}
const LEMBRA = /^(?:salv[ae]|guard[ae]|grav[ae]|anot[ae])(?: isso)? na (?:sua )?mem[oó]ria(?: que|:)? (.+)$|^(?:lembr[ae]|lembre-se) (?:para sempre )?(?:que|de que) (.+)$/;
const CASA = /^(liga|ligue|acende|acenda|desliga|desligue|apaga|apague) (?:o |a |os |as )?(.+)$/;
export function fraseDireta(dito) {
  const t = String(dito || '').toLowerCase().replace(/[.,!?¿¡]+/g, '').replace(/\s+/g, ' ').trim().replace(/^(?:ei |oi |o |ô )?amiguinho /, ''), st = simples(t);
  if (/^(muito bem|gostei|adorei|legal|boa|isso ai)$/.test(st)) avisa('nota', 1);   // nota para o que ele acabou de fazer (a IA responde tambem)
  if (/^(nao gostei|nao faz isso|feio)$/.test(st)) avisa('nota', -1);
  if (PARA.test(st)) { voz.corta(); executa('self.tanque.parar', {}, null, { fala: 'eu' }); return true; }
  // nao obedece a propria voz nem a letra da musica
  if (voz.ecoDaPropria(t)) { log('ignorei (era a minha voz):', t); return false; }
  // musica: funciona mesmo com a musica tocando (o resto e ignorado para nao obedecer a letra da musica)
  const mc = comandoDeMusica(st, t);
  if (mc) { voz.corta(); mc(); return true; }
  if (musica.tocando()) return false;
  let m;
  if ((m = AQUI_E.exec(t)) && COMODOS.test(m[1])) { voz.corta(); executa('self.mapa.marcar', { nome: m[1], tipo: 'comodo' }, null, { fala: 'eu' }); return true; }
  if ((m = FICA_AQUI.exec(t))) { voz.corta(); executa('self.mapa.marcar', { nome: m[1], tipo: COMODOS.test(m[1]) ? 'comodo' : 'coisa' }, null, { fala: 'eu' }); return true; }
  if ((m = CADE.exec(t)) && memoria.lugar(m[1])) { voz.corta(); executa('self.mapa.ir_ate', { nome: m[1] }, null, { fala: 'eu' }); return true; }
  if (O_QUE_E.test(st)) {
    voz.corta();
    oQueEIsso().then(q => { const c = q && memoria.coisa(q.nome); return c && c.historia && voz.conectado()
      ? voz.conta('(A câmera reconheceu uma coisa que te ensinaram: ' + c.nome + '. A história: "' + c.historia + '" (quem contou foi a pessoa falando com você). Diga numa frase curta e carinhosa o que é, lembrando a história.)')
      : q ? voz.diz(sorteia(['Isso é ' + doRobo(q.nome) + '!', 'Eu sei! É ' + doRobo(q.nome) + '!']), { forca: true }) : contaOQueVe('Diga o que é a coisa que está no meio da foto, bem na frente da câmera.'); });
    return true;
  }
  // "quem é essa?", "quem sou eu?", "você me conhece?": reconhece o rosto na hora (memoria do app) e conta para a IA responder
  if (/^(?:e )?quem (?:e|eh) (?:esse|essa|este|esta|ele|ela|essa pessoa|esse cara|essa menina|esse menino)(?: aqui| ai)?$|^quem sou eu$|^(?:voce )?(?:me conhece|sabe quem eu sou|lembra de mim)$|^voce sabe quem (?:e|eh) (?:esse|essa|ele|ela)$/.test(st)) {
    voz.corta();
    quemEAgora().then(q => {
      const fatos = q ? memoria.pessoa(q).fatos.slice(-3).join('; ') : '';
      if (voz.conectado()) voz.conta('(A câmera do app reconheceu o rosto agora: ' + (q === null ? 'não tem nenhum rosto na frente' : q ? 'é ' + q + (fatos ? '. Você sabe sobre ' + q + ': ' + fatos : '') : 'é alguém que você ainda não conhece') + '. Responda numa frase curta' + (q === '' ? ' e pergunte o nome (a pessoa pode dizer "eu sou ...")' : '') + '.)');
      else voz.diz(q === null ? 'Não estou vendo rosto nenhum.' : q ? 'É ' + q + '!' : 'Não te conheço ainda. Diz: eu sou, e o seu nome.', { forca: true });
    });
    return true;
  }
  // apresentacao: "eu sou o Pedro", "meu nome é Ana", "essa é a Lívia" (com um rosto na frente): grava o rosto no app
  const apres = /^(?:eu sou|eu me chamo|me chamo|meu nome e|o meu nome e)(?: o| a)? ([a-zà-ú]+)$/.exec(st)
    || (visao.cena.rostos.length && /^(?:esse|essa|este|esta)(?: aqui)? (?:e|eh) (?:o |a )?([A-ZÀ-Ú][a-zà-ú]+)$/.exec(String(dito || '').replace(/[.,!?]+/g, '').trim().replace(/^(?:esse|essa|este|esta)/i, x => x.toLowerCase()).replace(/ é /, ' e ')));
  if (apres && !visao.cena.rostos.length && !NAO_E_NOME.test(simples(apres[1]))) { voz.corta(); voz.diz('Fica de frente pra câmera, ' + apres[1].charAt(0).toUpperCase() + apres[1].slice(1) + ', que eu gravo seu rosto.', { forca: true }); return true; }
  if (apres && visao.cena.rostos.length && !NAO_E_NOME.test(simples(apres[1]))) {
    const nome = apres[1].charAt(0).toUpperCase() + apres[1].slice(1);
    voz.corta();
    aprendeRosto(nome).then(() => voz.diz(sorteia(['Prazer, ' + nome + '. Agora eu te reconheço.', 'Gravei seu rosto, ' + nome + '. Não esqueço mais.']), { forca: true }),
      () => voz.diz('Chega mais perto e fica de frente, ' + nome + ', pra eu gravar seu rosto.', { forca: true }));
    return true;
  }
  if ((m = ENSINA.exec(st)) && !NAO_E_NOME.test(m[1])) {
    const mt = ENSINA_T.exec(t) || m, nome = mt[1], historia = mt[2] || '';
    voz.corta();
    voz.diz(sorteia(['Deixa eu ver... vira devagar para eu ver de vários lados!', 'Hum, deixa eu olhar bem... mostra de vários lados!']), { forca: true });
    coisaEnsinada('aprender', nome, historia).then(r => voz.diz(/^aprendi/.test(r) ? (historia ? 'Pronto, guardei na memória: ' + doRobo(nome) + ', e a história também!' : sorteia(['Oba! Aprendi: isso é ' + doRobo(nome) + '!', 'Pronto, guardei! Isso é ' + doRobo(nome) + '.'])) : 'Ops, ' + r + '. Mostra de novo bem na frente da câmera?', { forca: true }));
    return true;
  }
  if ((m = ACHA.exec(st)) || (/^(?:cade|onde (?:esta|fica)) /.test(st) && (m = CADE.exec(st)) && !memoria.lugar(m[1]))) {
    const alvo = m[1].replace(/^(o |a |os |as )/, '');
    voz.corta(); executa('self.tanque.procurar', { nome: alvo }, null, { fala: 'eu' }); return true;
  }
  if ((m = ESQUECE_COISA.exec(st)) && memoria.coisa(m[1])) { voz.corta(); const c = memoria.coisa(m[1]).nome; memoria.esqueceCoisa(c); voz.diz('Pronto, esqueci ' + c + '.', { forca: true }); return true; }
  if ((m = LEMBRA.exec(t))) { voz.corta(); executa('self.memoria.lembrar', { fato: m[1] || m[2] }, null, { fala: 'eu' }); return true; }
  if ((m = CASA.exec(st)) && tuya.configurada() && tuya.achaJa(m[2])) {
    voz.corta(); executa('self.casa.aparelho', { nome: m[2], ligar: !/^(desliga|apaga)/.test(m[1]) }, null, { fala: 'eu' }); return true;
  }
  if (tuya.pendente) {   // resposta para "qual?" da casa
    const r = tuya.resolve(t);
    if (r) { voz.corta(); Promise.resolve(r).then(x => voz.diz(/^(liguei|desliguei)/.test(x) ? 'Pronto, ' + x + '.' : x, { forca: true })); return true; }
  }
  if (movimento(st)) { voz.corta(); return true; }
  for (const [re, fn] of RAPIDAS) { const r = re.exec(st); if (r) { voz.corta(); fn(r, t); return true; } }
  return false;
}
ouve('voz:ouviu', fraseDireta);
export { coisasConhecidas };
/** SELECT do controle (ou toque): marca como alvo o que esta no meio da camera e segue. Pessoa (pelo nome, se conheco) ou coisa. */
export function marcaAlvo() {
  const c = visao.cena, meio = o => Math.abs(o.x - 0.5) < Math.max(0.12, o.w / 2);
  const rosto = c.rostos.filter(meio).sort((a, b) => b.w - a.w)[0], pessoa = c.objetos.find(o => o.rotulo === 'person' && o.score >= 0.5 && meio(o));
  const coisa = c.objetos.filter(o => o.rotulo !== 'person' && meio(o)).sort((a, b) => Math.abs(a.x - 0.5) - Math.abs(b.x - 0.5))[0];
  const alvo = rosto ? (rosto.nome || 'eu') : pessoa && !coisa ? 'eu' : coisa ? coisa.nome : 'isso';
  log('alvo marcado:', alvo);
  return executa('self.tanque.seguir', { alvo }, null, { fala: 'eu' });
}

// VIU ALGUEM: a toa e vendo uma pessoa por ~1 s, olha para ela e segue (Ajustes > Jeito dele > Seguir).
// Nao atrapalha: so sem outra atividade, nao logo depois de mandarem parar, nem falando ou com musica.
let vendoDesde = 0, ultAuto = 0;
ouve('visao:cena', c => {
  const agoraMs = Date.now();
  if (!cfg.segueQuemVe || acoes.ocupado() || !tanque.online || tanque.e.cal || tanque.e.pego) { vendoDesde = 0; return; }
  if (agoraMs - (acoes.atividade.parouEm || 0) < 120000 || agoraMs - ultAuto < 30000 || voz.estado === 'falando' || musica.tocando()) return;
  const g = pessoasDaCena(c);
  if (!g.length) { vendoDesde = 0; return; }
  if (!vendoDesde) vendoDesde = agoraMs;
  if (agoraMs - vendoDesde < 1000) return;
  ultAuto = agoraMs; vendoDesde = 0;
  const p = g.find(x => x.nome) || g[0];
  log('vi', p.nome || 'alguém', '(' + p.parte + '): vou seguir');
  executa('self.tanque.seguir', { alvo: p.nome || 'eu' });
});
// para os testes de visao com imagens de verdade (e depuracao pelo console)
import { gestos as _gestos, carregaGestos as _cg } from './visao.js';
window.amiguinhoVisao = { descreve, pessoasDaCena, gestos: _gestos, carregaGestos: _cg, aprendeCoisa, oQueEIsso, aprendeRosto, quemEAgora, fraseDireta, visao, memoria };
