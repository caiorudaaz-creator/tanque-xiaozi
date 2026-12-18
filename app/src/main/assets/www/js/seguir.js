// SEGUIR: mantem o alvo no centro da camera. O rosto (servo) centraliza em cima/embaixo; o pescoco (esteiras)
// centraliza esquerda/direita e anda para ficar na distancia certa. Alvo: pessoa, parte do corpo ou uma coisa.
import { cfg, limita, espera, simples, log } from './nucleo.js';
import { visao, rotuloDe, travaAlvo, travaCentro, soltaAlvo } from './visao.js';
import { R } from './rastreio.js';
import { tanque } from './tanque.js';
import * as tq from './tanque.js';
import { olha, emocao } from './rosto.js';
import { voz } from './voz.js';
import { frase } from './jeito.js';
import { estima, procuraPessoa } from './onde.js';
import { novoRastreador } from './previsao.js';
let alvoAtual = null;
let ultimaPessoa = null;
function maisProxima(lista, anterior) {
  if (!lista.length) return null;
  if (!anterior) return [...lista].sort((a, b) => (b.h || b.w) - (a.h || a.w))[0];
  const ordenadas = [...lista].sort((a, b) => Math.hypot(a.x - anterior.x, a.y - anterior.y) - Math.hypot(b.x - anterior.x, b.y - anterior.y));
  const p = ordenadas[0];
  return Math.hypot(p.x - anterior.x, p.y - anterior.y) < 0.24 ? p : null;
}

export const PARTES = { rosto: 'rosto', cabeca: 'rosto', mao: 'maoDireita', 'mao direita': 'maoDireita', 'mao esquerda': 'maoEsquerda',
  corpo: 'corpo', barriga: 'corpo', ombro: 'ombros', ombros: 'ombros', quadril: 'quadril', pe: 'pes', pes: 'pes', perna: 'pes', pernas: 'pes' };

/** acha o alvo na cena: {x, y, larg, dist?} ou null */
function acha(alvo, cena) {
  if (alvo.tipo === 'pessoa') {
    // rosto > corpo inteiro (detector) > tronco (pose) > so pernas/pes: o que estiver visivel
    const r = alvo.nome ? cena.rostos.find(f => simples(f.nome) === simples(alvo.nome)) : maisProxima(cena.rostos, ultimaPessoa);
    const corpos = cena.objetos.filter(o => o.rotulo === 'person' && o.score >= 0.5 && (!r || Math.abs(o.x - r.x) < o.w / 2));
    const p = maisProxima(corpos, ultimaPessoa) || (!ultimaPessoa ? maisProxima(corpos, null) : null);
    if (r) {
      ultimaPessoa = { x: r.x, y: r.y };
      const d = 12 / Math.max(0.02, r.w);
      if (p && !cortado(p)) escala = escala * 0.8 + d * p.h * 0.2;   // aprende a altura desta pessoa na imagem
      return { x: r.x, y: r.y, larg: r.w, dist: d, por: 'rosto' };
    }
    if (alvo.nome && !alvo.corpoOk) return null;   // pelo nome: so depois de reconhecer o rosto uma vez
    // rastreador de aparencia (todo quadro, ~30/s) travado no corpo; o detector confirma de tempos em tempos
    if (cena.alvo && R.ativo && R.nome === 'person' && (!ultimaPessoa || Math.hypot(cena.alvo.x - ultimaPessoa.x, cena.alvo.y - ultimaPessoa.y) < 0.3)) { ultimaPessoa = { x: cena.alvo.x, y: cena.alvo.y }; return { x: cena.alvo.x, y: Math.max(0.2, cena.alvo.y - cena.alvo.h * 0.3), larg: cena.alvo.w, dist: p ? distCorpo(p) : 0, por: 'corpo', soPernas: cena.alvo.y - cena.alvo.h / 2 < 0.03 }; }
    if (p) { ultimaPessoa = { x: p.x, y: p.y }; return { x: p.x, y: Math.max(0.2, p.y - p.h * 0.3), larg: p.w, dist: distCorpo(p), por: 'corpo', soPernas: p.y - p.h / 2 < 0.03 }; }   // cortado em cima: o tronco saiu do quadro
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
function estimaParaOnde(rastro, prev) {
  const u = rastro[rastro.length - 1];
  if (!u || !prev || !prev.ok) {   // nao vi agora ha pouco: usa onde vi por ultimo (onde.js: pessoas e coisas)
    const s = alvoAtual ? estima(alvoAtual.tipo === 'pessoa' ? alvoAtual.nome : 'obj:' + (alvoAtual.rotulo || alvoAtual.nome)) : null, rumo = tanque.e.rumo || 0;
    return { lado: s ? s.lado : 1, alvoAng: s ? rumo + s.rel : null, cabeca: null, passos: 0, girado: 0, trocou: false, rumo0: rumo };
  }
  // previsao do filtro: onde deve estar daqui a 0,8 s (a velocidade vai sumindo: gente para)
  const p = prev.preve(0.8), rumo = tanque.e.rumo || 0, rel = ((p.az - rumo) % 360 + 540) % 360 - 180;
  const lado = Math.abs(prev.vAz) > 8 ? Math.sign(prev.vAz) : Math.sign(rel || 1);
  log('seguir: perdeu; previsto a', Math.round(rel) + '° (indo a', Math.round(prev.vAz) + '°/s), cabeça', Math.round(p.el), '-> procura para a', lado > 0 ? 'direita' : 'esquerda');
  return { lado, alvoAng: p.az, cabeca: limita(p.el, 0, 100), passos: 0, girado: 0, trocou: false, rumo0: rumo };
}
/** um passo da busca: primeiro vira direto para onde estimou; depois varre para aquele lado e, se nao achar, para o outro */
async function procuraPasso(pr, ficha, ve = () => false) {
  pr.passos++;
  if (pr.passos === 1) {
    if (pr.cabeca !== null) tq.rosto(Math.round(pr.cabeca));
    const g = pr.alvoAng === null ? 0 : ((pr.alvoAng - (tanque.e.rumo || 0)) % 360 + 540) % 360 - 180;
    const salto = limita(Math.abs(g) < 12 ? pr.lado * 30 : g, -150, 150);
    olha(Math.sign(salto) * 0.8, 0, 1200);
    const ini = Date.now();
    await tq.gira(salto, () => ficha.cancelado || (Date.now() - ini > 250 && ve()));   // viu no meio do giro: para ali
    await espera(250);   // deixa a camera olhar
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
  const prev = novoRastreador();   // previsao: onde o alvo vai estar (lado, altura, distancia)
  visao.querPose++;   // corpo ajuda quando o rosto sai do quadro
  if (alvo.tipo === 'coisa') { visao.querCoisa++; if (alvo.centro) travaCentro(); else travaAlvo(alvo.rotulo); }
  else { visao.querCoisa++; travaAlvo('person'); }   // pessoa: detector de corpo rapido + rastreador de aparencia em todo quadro
  alvoAtual = alvo; ultimaPessoa = null; escala = 150; alvo.corpoOk = false;
  try {
    if (alvo.tipo === 'pessoa') {   // nao estou vendo: busca rapida primeiro (vira para onde viu por ultimo)
      await espera(400);
      if (!acha(alvo, visao.cena) && await procuraPessoa(alvo.nome || '', ficha) !== 'achei' && !ficha.cancelado) return 'perdi';
    }
    let ultT = 0;
    while (!ficha.cancelado) {
      await espera(25);   // a cada quadro novo da camera (ate 30 por segundo)
      if (!visao.ligada) return 'câmera desligada';
      const cena = visao.cena;
      if (cena.t === ultT) continue;
      ultT = cena.t;
      if (Date.now() - cena.t > 1500) continue;
      const a = acha(alvo, cena);
      if (!a) {
        if (Date.now() - ultimoVisto < 350) {   // piscou: continua virando para onde ele ia
          if (prev.ok) { const c = prev.comando(0.25, 45); tq.dirige(0, c.giro); }
          continue;
        }
        if (!procura) procura = estimaParaOnde(rastro, prev);
        const r = await procuraPasso(procura, ficha, () => Date.now() - visao.cena.t < 300 && !!acha(alvo, visao.cena));
        if (r === 'perdi') return 'perdi';
        continue;
      }
      if (procura && procura.passos > 2) { voz.diz(frase('voltou'), { forca: true }); emocao('feliz', 2500); }   // tinha sumido e voltou
      ultimoVisto = Date.now(); procura = null;
      if (a.por === 'rosto') alvo.corpoOk = true;
      const ex = a.x - 0.5, ey = a.y - 0.5;
      // distancia: sonar quando o alvo esta na frente; senao, pelo tamanho na imagem
      let dist = a.dist;
      if (Math.abs(ex) < 0.15 && tanque.e.dok) dist = tanque.e.d;
      prev.mede(a.x, a.y, dist, cena.t);
      rastro.push({ t: Date.now(), ang: prev.az, ey, larg: a.larg });
      while (rastro.length > 40 || (rastro.length && Date.now() - rastro[0].t > 1500)) rastro.shift();
      olha(ex * 2, ey * 2, 400);
      // previsao: onde vai estar daqui a ~0,18 s (atraso da camera + motor). Esteiras e cabeca miram ali.
      const c = prev.comando(0.18, 60);
      // cabeca (servo): vai para a altura prevista; so manda se mudou (o servo tem velocidade limitada na placa)
      let alvoCab = c.cabeca;
      if (a.soPernas) alvoCab = Math.max(alvoCab, rostoPos + 8);   // so pernas: levanta para achar o tronco
      if (Math.abs(alvoCab - rostoPos) > 3) { rostoPos = limita(Math.round(alvoCab), 0, 100); tq.rosto(rostoPos); }
      let frente = 0;
      const d = c.dist || dist;
      if (d) {
        // dentro do limite: nunca mais perto que distSeguir - 15 (recua); longe, anda mais rapido.
        // vindo na minha direcao (velocidade negativa): ja comeca a recuar antes
        const erro = d - cfg.distSeguir + Math.min(0, prev.vDist) * 0.4;
        if (erro < -15) frente = limita(erro / 40, -0.6, 0) * cfg.velSeguir;
        else if (erro > 10) frente = limita(erro / 50, 0, 1) * cfg.velSeguir;
      } else if (alvo.tipo === 'coisa') frente = a.larg < 0.22 ? cfg.velSeguir * 0.6 : a.larg > 0.5 ? -cfg.velSeguir * 0.4 : 0;   // longe anda, perto demais recua
      if (a.soPernas && !dist) frente = Math.min(frente, 0);   // sem distancia (so a pose das pernas): nao avanca
      if (Math.abs(c.erro) > 18) frente *= 0.3;   // primeiro vira, depois anda
      tq.dirige(frente, c.giro);
    }
    return 'cancelado';
  } finally {
    visao.querPose--; visao.querCoisa--; alvoAtual = null; ultimaPessoa = null;
    soltaAlvo();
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
