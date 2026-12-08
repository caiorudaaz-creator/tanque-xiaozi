// SEGUIR: mantem o alvo no centro da camera. O rosto (servo) centraliza em cima/embaixo; o pescoco (esteiras)
// centraliza esquerda/direita e anda para ficar na distancia certa. Alvo: pessoa, parte do corpo ou uma coisa.
import { cfg, limita, espera, simples, log } from './nucleo.js';
import { visao } from './visao.js';
import { tanque } from './tanque.js';
import * as tq from './tanque.js';
import { olha } from './rosto.js';

export const PARTES = { rosto: 'rosto', cabeca: 'rosto', mao: 'maoDireita', 'mao direita': 'maoDireita', 'mao esquerda': 'maoEsquerda',
  corpo: 'corpo', barriga: 'corpo', ombro: 'ombros', ombros: 'ombros', quadril: 'quadril', pe: 'pes', pes: 'pes', perna: 'pes', pernas: 'pes' };

/** acha o alvo na cena: {x, y, larg, dist?} ou null */
function acha(alvo, cena) {
  if (alvo.tipo === 'pessoa') {
    const r = alvo.nome ? cena.rostos.find(f => simples(f.nome) === simples(alvo.nome)) : cena.rostos[0];
    if (r) return { x: r.x, y: r.y, larg: r.w, dist: 12 / Math.max(0.02, r.w) };
    if (!alvo.nome && cena.pose && cena.pose.corpo) return { x: cena.pose.corpo.x, y: cena.pose.ombros ? cena.pose.ombros.y : cena.pose.corpo.y, larg: 0.3 };
    const p = cena.objetos.find(o => o.rotulo === 'person');
    return !alvo.nome && p ? { x: p.x, y: Math.max(0.2, p.y - p.h * 0.3), larg: p.w } : null;
  }
  if (alvo.tipo === 'parte') {
    const p = cena.pose && cena.pose[alvo.parte];
    return p ? { x: p.x, y: p.y, larg: 0.15 } : null;
  }
  const alvoS = simples(alvo.nome);
  const o = cena.objetos.filter(c => simples(c.nome) === alvoS || simples(c.rotulo) === alvoS || simples(c.nome).includes(alvoS)).sort((a, b) => b.w - a.w)[0];
  return o ? { x: o.x, y: o.y, larg: o.w } : null;
}

/** segue ate cancelar (ficha.cancelado). Devolve o motivo do fim. */
export async function segue(alvo, ficha) {
  let rostoPos = tanque.e.rosto ?? 50, ultimoVisto = Date.now(), ladoPerdido = 1, procurando = 0;
  if (alvo.tipo === 'parte') visao.querPose++;
  try {
    while (!ficha.cancelado) {
      await espera(120);
      if (!visao.ligada) return 'câmera desligada';
      const cena = visao.cena;
      if (Date.now() - cena.t > 1500) continue;
      const a = acha(alvo, cena);
      if (!a) {
        if (Date.now() - ultimoVisto < 1200) { tq.dirige(0, 0); continue; }   // perdeu agora: espera um pouco parado
        // procura: gira devagar para o lado em que sumiu, com o rosto no meio
        if (procurando === 0) { tq.rostoMeio(); rostoPos = 50; }
        if (++procurando > 60) { tq.para(); return 'perdi'; }
        tq.dirige(0, 35 * ladoPerdido);
        continue;
      }
      ultimoVisto = Date.now(); procurando = 0;
      const ex = a.x - 0.5, ey = a.y - 0.5;
      ladoPerdido = ex >= 0 ? 1 : -1;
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
        const erro = dist - cfg.distSeguir;
        if (Math.abs(erro) > 10) frente = limita(erro / 50, -0.4, 1) * cfg.velSeguir;
      } else if (alvo.tipo === 'coisa') frente = a.larg < 0.25 ? cfg.velSeguir * 0.6 : 0;
      if (Math.abs(ex) > 0.3) frente *= 0.3;   // primeiro vira, depois anda
      tq.dirige(frente, giro);
    }
    return 'cancelado';
  } finally {
    if (alvo.tipo === 'parte') visao.querPose--;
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
  return { tipo: 'coisa', nome: t };
}
