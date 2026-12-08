// WEB: a pagina do amiguinho em outro celular ou PC (http://IP-DO-CELULAR:8080, servida pelo Android).
// Manda a camera ao vivo (so enquanto alguem assiste) e o estado; recebe os comandos da pagina,
// que usam os mesmos caminhos da voz (as ferramentas self.*).
import { cfg, salvaCfg, log, VERSAO } from './nucleo.js';
import { agora, aoEvento } from './ponte.js';
import { tanque } from './tanque.js';
import * as tq from './tanque.js';
import * as acoes from './acoes.js';
import { voz } from './voz.js';
import { foto } from './visao.js';
import { executa, fraseDireta } from './comandos.js';
import { baba, marcaAlvo, desmarca } from './baba.js';
import { listaMusicas, musiquinhaTocando, paraMusiquinha } from './musiquinhas.js';

export const web = { endereco: () => agora('webEndereco') || '' };

const CONFIG = { babaNome: 'texto', babaAproxima: 'sim', babaConversa: 'sim' };

async function comando(nome, args) {
  if (nome.startsWith('self.')) return String(await executa(nome, args, null));
  switch (nome) {
    case 'alvo': return marcaAlvo(+args.x, +args.y);
    case 'desmarca': desmarca(); return 'ok';
    case 'pedir': { const t = String(args.texto || '').slice(0, 200); if (!t) return 'escreva o pedido'; if (fraseDireta(t)) return 'ok, fazendo'; return voz.pede(t) ? 'pedi ao amiguinho' : 'o amiguinho não está conectado'; }
    case 'fala': return voz.diz(String(args.texto || '').slice(0, 200), { forca: true }) ? 'falei' : 'não consegui falar agora';
    case 'dirige': tq.dirige(+args.f || 0, +args.g || 0); return 'ok';
    case 'rosto': tq.rosto(+args.pos); return 'ok';
    case 'para': acoes.para('página'); paraMusiquinha(); return 'parei';
    case 'musicas': return JSON.stringify(listaMusicas());
    case 'config':
      if (!CONFIG[args.k]) return 'não posso mudar isso';
      cfg[args.k] = CONFIG[args.k] === 'sim' ? !!args.v : String(args.v).slice(0, 40); salvaCfg(); return 'ok';
    default: return 'não conheço ' + nome;
  }
}
aoEvento('web:cmd', async dados => {
  let id = 0, texto;
  try {
    const c = JSON.parse(dados); id = c.id;
    log('página:', c.nome);
    texto = await comando(c.nome, c.args ? JSON.parse(c.args) : {});
  } catch (e) { texto = 'erro: ' + (e.message || e); }
  agora('webResposta', { id, texto });
});

// estado para a pagina (a cada segundo)
setInterval(() => {
  const e = tanque.e;
  agora('webEstado', { json: JSON.stringify({
    versao: VERSAO, tanque: tanque.online, bat: e.bat || 0, dist: e.dok ? e.d : null, voz: voz.estado, atividade: acoes.atividade.nome,
    baba: baba.ativa, vendo: baba.vendo, marcado: baba.marcado, ensinando: baba.ensinando, musica: musiquinhaTocando(),
    babaNome: cfg.babaNome, babaDist: cfg.babaDist, babaAproxima: cfg.babaAproxima, babaConversa: cfg.babaConversa,
  }) });
}, 1000);

// camera ao vivo: ~6 quadros por segundo, so quando a pagina esta aberta
let assistindo = 0;
setInterval(() => { assistindo = +agora('webAssistindo') || 0; }, 1000);
setInterval(() => {
  if (!assistindo) return;
  const jpeg = foto(400, 0.55);
  if (jpeg) agora('webQuadro', { jpeg });
}, 160);
