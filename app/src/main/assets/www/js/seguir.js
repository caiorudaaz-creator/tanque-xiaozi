// SEGUIR: mantem o alvo no centro da camera. O rosto (servo) centraliza em cima/embaixo; o pescoco (esteiras)
// centraliza esquerda/direita e anda para ficar na distancia certa. Alvo: pessoa, parte do corpo ou uma coisa.
import { cfg, limita, espera, simples, log } from './nucleo.js';
import { visao, rotuloDe, travaAlvo, travaCentro, soltaAlvo } from './visao.js';
import { tanque } from './tanque.js';
import * as tq from './tanque.js';
import { olha, emocao } from './rosto.js';
import { voz } from './voz.js';
import { frase } from './jeito.js';
import { estima, procuraPessoa } from './onde.js';
let alvoAtual = null;

export const PARTES = { rosto: 'rosto', cabeca: 'rosto', mao: 'maoDireita', 'mao direita': 'maoDireita', 'mao esquerda': 'maoEsquerda',
  corpo: 'corpo', barriga: 'corpo', ombro: 'ombros', ombros: 'ombros', quadril: 'quadril', pe: 'pes', pes: 'pes', perna: 'pes', pernas: 'pes' };

/** acha o alvo na cena: {x, y, larg, dist?} ou null */
function acha(alvo, cena) {
  if (alvo.tipo === 'pessoa') {
    // rosto > corpo inteiro (detector) > tronco (pose) > so pernas/pes: o que estiver visivel
    const r = alvo.nome ? cena.rostos.find(f => simples(f.nome) === simples(alvo.nome)) : cena.rostos[0];
    const p = cena.objetos.filter(o => o.rotulo === 'person' && o.score >= 0.5 && (!r || Math.abs(o.x - r.x) < o.w / 2)).sort((a, b) => b.h - a.h)[0];
    if (r) {
      const d = 12 / Math.max(0.02, r.w);
      if (p && !cortado(p)) escala = escala * 0.8 + d * p.h * 0.2;   // aprende a altura desta pessoa na imagem
      return { x: r.x, y: r.y, larg: r.w, dist: d, por: 'rosto' };
    }
    if (alvo.nome && !alvo.corpoOk) return null;   // pelo nome: so depois de reconhecer o rosto uma vez
    if (p) return { x: p.x, y: Math.max(0.2, p.y - p.h * 0.3), larg: p.w, dist: distCorpo(p), por: 'corpo', soPernas: p.y - p.h / 2 < 0.03 };   // cortado em cima: o tronco saiu do quadro
    const ps = cena.pose;
    if (ps && (ps.ombros || ps.corpo)) { const c = ps.ombros || ps.corpo; return { x: c.x, y: c.y, larg: 0.3, por: 'tronco' }; }
    if (ps && (ps.pes || ps.quadril)) { const c = ps.quadril || ps.pes; return { x: c.x, y: 0.3, larg: 0.3, por: 'pernas', soPernas: true }; }
    return null;
  }
  if (alvo.tipo === 'parte') {
    const p = cena.pose && cena.pose[alvo.parte];
    return p ? { x: p.x, y: p.y, larg: 0.15 } : null;
  }
  // coisa: o rastreador de cores (todo quadro) manda; sem ele, a maior caixa do detector com esse nome
  if (cena.alvo) return { x: cena.alvo.x, y: cena.alvo.y, larg: cena.alvo.w };
  if (alvo.centro) return null;
  const alvoS = simples(alvo.nome);
  const o = cena.objetos.filter(c => (alvo.rotulo && c.rotulo === alvo.rotulo) || simples(c.nome) === alvoS || simples(c.nome).includes(alvoS)).sort((a, b) => b.w - a.w)[0];
  return o ? { x: o.x, y: o.y, larg: o.w } : null;
}

const CAMPO = 62;
let escala = 150;   // altura da pessoa (cm) * fracao da imagem: o detector ve o corpo; o rosto ensina o tamanho
const cortado = o => o.y - o.h / 2 < 0.03 || o.y + o.h / 2 > 0.97;
/** distancia pelo corpo: altura na imagem (inteiro) ou largura (cortado em cima/embaixo; ombro a ombro ~40 cm) */
function distCorpo(o) { return limita(cortado(o) ? 33 / Math.max(0.08, o.w) : escala / Math.max(0.08, o.h), 25, 600); }   // graus que a camera do celular ve de um lado ao outro

/** para onde o alvo foi: lado e angulo previsto pelo movimento dele no ultimo segundo e meio */
function estimaParaOnde(rastro) {
  const u = rastro[rastro.length - 1], p = rastro[0];
  if (!u) {   // nao vi agora ha pouco: usa onde vi a pessoa por ultimo (onde.js)
    const s = alvoAtual && alvoAtual.tipo === 'pessoa' ? estima(alvoAtual.nome) : null, rumo = tanque.e.rumo || 0;
    return { lado: s ? s.lado : 1, alvoAng: s ? rumo + s.rel : null, cima: 0, passos: 0, girado: 0, trocou: false, rumo0: rumo };
  }
  const dt = Math.max(0.2, (u.t - p.t) / 1000), vAng = (u.ang - p.ang) / dt, vY = (u.ey - p.ey) / dt;
  const rumo = tanque.e.rumo || 0, rel = u.ang - rumo;   // onde estava em relacao a frente
  // saiu pela borda: segue o lado da borda; senao, o lado para onde estava indo
  const lado = Math.abs(rel) > CAMPO * 0.3 ? Math.sign(rel) : Math.sign(vAng || rel || 1);
  const previsto = u.ang + limita(vAng * 1.0, -70, 70);   // onde deve estar daqui a 1 s
  const cima = u.ey < -0.3 || vY < -0.4 ? 1 : u.ey > 0.3 || vY > 0.4 ? -1 : 0;
  log('seguir: perdeu; estava a', Math.round(rel) + '°, indo a', Math.round(vAng) + '°/s -> procura para a', lado > 0 ? 'direita' : 'esquerda');
  return { lado, alvoAng: previsto, cima, passos: 0, girado: 0, trocou: false, rumo0: rumo };
}
/** um passo da busca: primeiro vira direto para onde estimou; depois varre para aquele lado e, se nao achar, para o outro */
async function procuraPasso(pr, ficha) {
  pr.passos++;
  if (pr.passos === 1) {
    tq.rosto(pr.cima > 0 ? 80 : pr.cima < 0 ? 25 : 55);
    const g = pr.alvoAng === null ? 0 : pr.alvoAng - (tanque.e.rumo || 0);
    const salto = limita(Math.abs(g) < 25 ? pr.lado * 35 : g, -120, 120);
    olha(Math.sign(salto) * 0.8, -pr.cima * 0.5, 1200);
    await tq.gira(salto, () => ficha.cancelado);
    await espera(350);   // deixa a camera olhar
    return '';
  }
  const girou = Math.abs((tanque.e.rumo || 0) - pr.rumo0);
  if (!pr.trocou && girou > 160) { pr.trocou = true; pr.lado = -pr.lado; pr.rumo0 = tanque.e.rumo || 0; tq.rostoMeio(); }   // nao estava desse lado: o outro
  else if (pr.trocou && girou > 300) { tq.para(); return 'perdi'; }
  olha(pr.lado * 0.7, 0, 500);
  tq.dirige(0, 40 * pr.lado);
  return '';
}

/** segue ate cancelar (ficha.cancelado). Devolve o motivo do fim. */
export async function segue(alvo, ficha) {
  let rostoPos = tanque.e.rosto ?? 50, ultimoVisto = Date.now(), procura = null;
  const rastro = [];   // onde o alvo estava no mundo: {t, ang (graus, rumo do tanque + posicao na imagem), ey, larg}
  visao.querPose++;   // corpo ajuda quando o rosto sai do quadro
  if (alvo.tipo === 'coisa') { visao.querCoisa++; if (alvo.centro) travaCentro(); else travaAlvo(alvo.rotulo); }
  else visao.querCoisa++;   // pessoa: corpo pelo detector em todo quadro (pernas e corpo quando o rosto sai)
  alvoAtual = alvo; escala = 150; alvo.corpoOk = false;
  try {
    if (alvo.tipo === 'pessoa') {   // nao estou vendo: busca rapida primeiro (vira para onde viu por ultimo)
      await espera(400);
      if (!acha(alvo, visao.cena) && await procuraPessoa(alvo.nome || '', ficha) !== 'achei' && !ficha.cancelado) return 'perdi';
    }
    while (!ficha.cancelado) {
      await espera(120);
      if (!visao.ligada) return 'câmera desligada';
      const cena = visao.cena;
      if (Date.now() - cena.t > 1500) continue;
      const a = acha(alvo, cena);
      if (!a) {
        if (Date.now() - ultimoVisto < 450) { tq.dirige(0, 0); continue; }   // piscou: espera um tiquinho
        if (!procura) procura = estimaParaOnde(rastro);
        const r = await procuraPasso(procura, ficha);
        if (r === 'perdi') return 'perdi';
        continue;
      }
      if (procura && procura.passos > 2) { voz.diz(frase('voltou'), { forca: true }); emocao('feliz', 2500); }   // tinha sumido e voltou
      ultimoVisto = Date.now(); procura = null;
      if (a.por === 'rosto') alvo.corpoOk = true;
      const ex = a.x - 0.5, ey = a.y - 0.5;
      rastro.push({ t: Date.now(), ang: (tanque.e.rumo || 0) + ex * CAMPO, ey, larg: a.larg });
      while (rastro.length > 12 || (rastro.length && Date.now() - rastro[0].t > 1500)) rastro.shift();
      olha(ex * 2, ey * 2, 400);
      // rosto (servo): y pequeno = alvo em cima -> levanta
      if (Math.abs(ey) > 0.07) { rostoPos = limita(rostoPos - ey * 30, 0, 100); tq.rosto(rostoPos); }
      // pescoco (esteiras): gira para centralizar
      const giro = Math.abs(ex) < 0.06 ? 0 : limita(ex * 140, -60, 60);
      // distancia: sonar quando o alvo esta na frente; senao, pelo tamanho do rosto
      let dist = a.dist;
      if (Math.abs(ex) < 0.15 && tanque.e.dok) dist = tanque.e.d;
      let frente = 0;
      if (dist) {
        // dentro do limite: nunca mais perto que distSeguir - 15 (recua); longe, anda mais rapido
        const erro = dist - cfg.distSeguir;
        if (erro < -15) frente = limita(erro / 40, -0.6, 0) * cfg.velSeguir;
        else if (erro > 10) frente = limita(erro / 50, 0, 1) * cfg.velSeguir;
      } else if (alvo.tipo === 'coisa') frente = a.larg < 0.22 ? cfg.velSeguir * 0.6 : a.larg > 0.5 ? -cfg.velSeguir * 0.4 : 0;   // longe anda, perto demais recua
      if (a.soPernas) {   // so pernas: esta perto; levanta o rosto para achar o tronco e nao avanca
        rostoPos = limita(rostoPos + 6, 0, 100); tq.rosto(rostoPos);
        if (!dist) frente = Math.min(frente, 0);   // sem distancia (so a pose das pernas): nao avanca
      }
      if (Math.abs(ex) > 0.3) frente *= 0.3;   // primeiro vira, depois anda
      tq.dirige(frente, giro);
    }
    return 'cancelado';
  } finally {
    visao.querPose--; visao.querCoisa--; alvoAtual = null;
    if (alvo.tipo === 'coisa') soltaAlvo();
    if (!ficha.cancelado) tq.para();   // cancelado: quem cancelou ja parou
    log('seguir terminou');
  }
}

/** entende o que seguir a partir do que foi dito: "minha mao", "a bola", "o Pedro", "eu" */
export function alvoDoTexto(texto, conhecidos = []) {
  const t = simples(texto).replace(/^(a |o |os |as |minha |meu |sua |seu |na |no |da |do )+/, '');
  if (!t || /^(eu|mim|me|voce|pessoa|alguem|gente)$/.test(t)) return { tipo: 'pessoa' };
  for (const [k, parte] of Object.entries(PARTES).sort((a, b) => b[0].length - a[0].length)) if (t === k || t.startsWith(k + ' ') || t.endsWith(' ' + k)) return { tipo: 'parte', parte };
  const nome = conhecidos.find(n => simples(n) === t);
  if (nome) return { tipo: 'pessoa', nome };
  if (/^(isso|isto|esse|essa|este|esta|esse objeto|essa coisa|este objeto|isso aqui|o que eu (estou )?mostr\w*)$/.test(t)) return { tipo: 'coisa', nome: 'isso', centro: true };
  const rotulo = rotuloDe(t);
  return rotulo ? { tipo: 'coisa', nome: t, rotulo } : { tipo: 'coisa', nome: t, centro: true };   // a camera nao conhece: segue o que esta no meio
}
