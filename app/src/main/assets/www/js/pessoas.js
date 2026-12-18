// PESSOAS: junta tudo o que a camera ve de cada pessoa num so "corpo": rosto (detector de rostos + quem e),
// corpo inteiro (detector de coisas, "person") e as partes pela pose (cabeca, ombros, bracos, quadril, pernas, pes).
// Se o corpo inteiro nao aparece, sobra a parte que aparecer: ainda da para seguir por ela.
// Cada pessoa vira uma observacao: {x (meio do corpo, para virar as esteiras), y (onde a cabeca do robo deve mirar),
// dist (cm, se der para estimar), parte (o que estou vendo), nome, w}. Sem rastreador de cor: so forma do corpo.
import { simples, limita } from './nucleo.js';

const PRIORIDADE = ['corpo', 'tronco', 'cabeça', 'braços', 'pernas', 'pés'];

/** observacao a partir da pose (uma pessoa) */
function daPose(p) {
  const tem = k => p[k] && p[k].x !== undefined;
  // mira da cabeca do robo: o rosto se aparece; senao, acima da parte mais alta que aparece (o rosto esta mais em cima)
  let y, parte;
  if (tem('rosto') && tem('quadril')) { parte = 'corpo'; y = p.rosto.y; }
  else if (tem('rosto')) { parte = tem('ombros') ? 'tronco' : 'cabeça'; y = p.rosto.y; }
  else if (tem('ombros')) { parte = 'tronco'; y = p.ombros.y - 0.15; }
  else if (tem('cotovelos') || tem('bracos')) { parte = 'braços'; y = (p.cotovelos || p.bracos).y - 0.3; }
  else if (tem('quadril') || tem('joelhos')) { parte = 'pernas'; y = (p.quadril || p.joelhos).y - 0.45; }
  else if (tem('pes')) { parte = 'pés'; y = p.pes.y - 0.6; }
  else return null;
  // de lado: o meio do tronco; sem tronco, o meio do que aparece
  const x = (p.corpo || p.ombros || p.quadril || p.caixa).x;
  // distancia pelo tamanho de partes que variam pouco: ombros (~36 cm), quadril (~30 cm), canela (~42 cm)
  let dist = 0;
  if (p.larguraOmbros > 0.03) dist = 36 / (p.larguraOmbros * 1.2);
  else if (p.larguraQuadril > 0.03) dist = 30 / (p.larguraQuadril * 1.2);
  else if (p.canela > 0.05) dist = 42 / (p.canela * 0.89);
  return { x, y: limita(y, -0.4, 1), dist: dist ? limita(dist, 25, 600) : 0, parte, w: Math.max(0.1, p.caixa.w), nome: '', pose: p };
}

/** todas as pessoas da cena, uma observacao por pessoa (rosto + corpo + pose juntos) */
export function pessoasDaCena(cena) {
  const obs = [];
  const perto = (a, b, folga) => Math.abs(a.x - b.x) < folga;
  for (const p of cena.poses || (cena.pose ? [cena.pose] : [])) { const o = daPose(p); if (o) obs.push(o); }
  // corpo inteiro do detector: completa (distancia) ou acrescenta quem a pose nao pegou
  for (const b of cena.objetos.filter(o => o.rotulo === 'person' && o.score >= 0.5)) {
    const o = obs.find(q => perto(q, b, Math.max(0.12, b.w / 2)));
    const cortado = b.y - b.h / 2 < 0.03 || b.y + b.h / 2 > 0.97;
    const d = cortado ? 33 / Math.max(0.08, b.w) : 150 / Math.max(0.08, b.h);
    if (o) { if (!o.dist) o.dist = limita(d, 25, 600); o.caixa = b; continue; }
    const topoCortado = b.y - b.h / 2 < 0.03;
    obs.push({ x: b.x, y: topoCortado ? 0.05 : b.y - b.h * 0.35, dist: limita(d, 25, 600), parte: topoCortado ? (b.y > 0.6 ? 'pernas' : 'tronco') : 'corpo', w: b.w, nome: '', caixa: b });
  }
  // rosto: o mais preciso para mirar a cabeca e para a distancia; e onde vem o nome
  for (const f of cena.rostos) {
    const o = obs.find(q => perto(q, f, Math.max(0.12, (q.w || 0.2) / 2)));
    const d = limita(12 / Math.max(0.02, f.w), 25, 600);
    if (o) { o.y = f.y; o.dist = d; o.nome = f.nome || o.nome; if (o.parte !== 'corpo') o.parte = o.parte === 'cabeça' ? 'cabeça' : 'tronco'; o.rosto = f; continue; }
    obs.push({ x: f.x, y: f.y, dist: d, parte: 'cabeça', w: f.w * 3, nome: f.nome || '', rosto: f });
  }
  return obs;
}

/** escolhe a pessoa que estou seguindo: a do nome; senao a mais perto de onde previ (sem pular para outra pessoa) */
export function escolhe(obs, { nome = '', xPrevisto = null, folga = 0.3 } = {}) {
  if (!obs.length) return null;
  if (nome) { const n = simples(nome), o = obs.find(q => simples(q.nome) === n); if (o) return o; }
  if (xPrevisto !== null) {
    const cand = obs.filter(q => !nome || !q.nome || simples(q.nome) === simples(nome)).map(q => ({ q, d: Math.abs(q.x - xPrevisto) })).sort((a, b) => a.d - b.d)[0];
    return cand && cand.d < folga ? cand.q : null;
  }
  if (nome) return null;
  // sem previsao: a mais perto (maior/mais completa)
  return obs.slice().sort((a, b) => (a.dist || 999) - (b.dist || 999) || PRIORIDADE.indexOf(a.parte) - PRIORIDADE.indexOf(b.parte))[0];
}
