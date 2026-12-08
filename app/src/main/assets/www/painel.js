'use strict';
// Secoes do menu de ajustes que mostram coisas vivas: mapa, memoria, Spotify e resumo da calibracao.
// Cada secao se atualiza quando e aberta (evento 'secao' do mostraSecao).
(() => {
const el = id => document.getElementById(id);
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const quando = t => { const d = (Date.now() - t) / 60000; return d < 2 ? 'agora' : d < 60 ? Math.round(d) + ' min' : d < 1440 ? Math.round(d / 60) + ' h' : Math.round(d / 1440) + ' dias'; };
const item = (txt, bot, fn) => { const d = document.createElement('div'); d.className = 'item'; d.innerHTML = '<span>' + txt + '</span>'; if (bot) { const b = document.createElement('button'); b.textContent = bot; b.onclick = () => fn(b); d.appendChild(b); } return d; };
const confirma = (b, txt, fn) => { if (!b.dataset.ok) { b.dataset.ok = 1; const t = b.textContent; b.textContent = txt; setTimeout(() => { delete b.dataset.ok; b.textContent = t; }, 4000); return; } fn(); };
let vivoT = 0;

// ---- mapa
function secMapa() {
  const M = window.mapa; if (!M) return;
  M.desenha(el('mapaCv'));
  el('mapaTxt').textContent = M.resumo();
  const l = el('mapaLista'); l.innerHTML = '';
  for (const n of M.lugares().concat(M.coisas())) l.appendChild(item((M.coisas().includes(n) ? '★ ' : '📍 ') + esc(n), 'Ir até lá', () => { voltaFace(); window.falaEFaz ? falaEFaz('Vou para ' + n + '!', () => M.levaAte(n).then(r => balao(r, 5000))) : M.levaAte(n); }));
  if (window.memoria) for (const o of window.memoria.posicoes()) l.appendChild(item('• ' + esc(o.nome) + ' <small style="display:inline;color:var(--mut)">(objeto que vi)</small>'));
}
function voltaFace() { fechaCfg(); }
el('mapaMapear').onclick = () => { voltaFace(); comandoVoz('mapeia a casa'); };
el('mapaEsquece').onclick = e => confirma(e.target, 'Toque de novo para esquecer', () => { balao(window.mapa.esquece(), 3000); secMapa(); });

// ---- memoria
function secMemoria() {
  const MEM = window.memoria; if (!MEM) return;
  const c = MEM.conta(), tudo = MEM.tudo();
  el('memResumo').innerHTML = '🧠 <b>' + c.fatos + '</b> lembranças · <b>' + c.objetos + '</b> coisas vistas · <b>' + c.falas + '</b> frases ouvidas' + (window.mapa ? ' · <b>' + window.mapa.lugares().length + '</b> cômodos e <b>' + window.mapa.coisas().length + '</b> coisas no mapa' : '');
  const ce = MEM.copiaEm(); el('memCopiaTxt').textContent = 'Fica tudo guardado no celular, mesmo fechando ou atualizando o app. ' + (ce ? 'Última cópia de segurança: há ' + quando(ce) + ' (Downloads/Amiguinho).' : 'Ainda não fiz cópia de segurança.') + ' Se reinstalar o app, use "Restaurar".';
  const f = el('memFatos'); f.innerHTML = '';
  const fatos = tudo.fatos.slice(-40).reverse();
  if (!fatos.length) f.appendChild(item('Nada ainda. Diga "lembra que…" e eu guardo.'));
  for (const x of fatos) f.appendChild(item(esc(x.txt) + ' <small style="display:inline;color:var(--mut)">· ' + quando(x.t) + (x.quem ? ' · ' + esc(x.quem) : '') + '</small>', 'Esquecer', () => { MEM.apagaFato(x.t); secMemoria(); }));
  const o = el('memObjs'); o.innerHTML = '';
  const objs = Object.entries(tudo.objetos).sort((a, b) => b[1].t - a[1].t).slice(0, 40);
  if (!objs.length) o.appendChild(item('Nada ainda. Com o mapa feito, o que a câmera reconhece entra aqui com o cômodo.'));
  for (const [n, x] of objs) o.appendChild(item(esc(n) + ' <small style="display:inline;color:var(--mut)">· ' + esc(x.ult || '') + ' · ' + quando(x.t) + '</small>', 'Esquecer', () => { MEM.apagaObjeto(n); secMemoria(); }));
  window.listaPessoas && listaPessoas();
}
el('memCopia').onclick = () => { const r = window.memoria && memoria_().salvaCopia(); balao(r ? 'Cópia salva em ' + r + ' 💾' : 'Não consegui salvar a cópia', 4000); secMemoria(); };
const memoria_ = () => window.memoria;
el('memRestBot').onclick = () => el('memRestaura').click();
el('memRestaura').onchange = async e => {
  const f = e.target.files && e.target.files[0]; if (!f) return;
  try { const n = memoria_().restaura(await f.text()); balao('Memória restaurada (' + n + ' partes). Reiniciando…', 3000); setTimeout(() => location.reload(), 1500); }
  catch (er) { balao(String(er.message || er), 5000); }
  e.target.value = '';
};
el('memApaga').onclick = e => confirma(e.target, 'Toque de novo: apaga lembranças e coisas vistas', () => { memoria_().salvaCopia(); memoria_().apagaTudo(); balao('Apaguei a memória (guardei uma cópia antes)', 4000); secMemoria(); });

// ---- spotify
function secSpotify() {
  const M = window.musica; if (!M) return;
  el('spSt').innerHTML = M.tem() ? '🎵 Spotify encontrado' + (M.tocando ? ' · tocando' : '') + (M.dancando ? ' · dançando 💃' : '') : '⚠️ Não achei o Spotify neste celular. Instale e entre na sua conta.';
}
el('spToca').onclick = () => { const b = el('spBusca').value.trim(); voltaFace(); balao(window.musica.toca(b) || '', 3000); };
el('spPausa').onclick = () => { balao(window.musica.pausa(), 2000); secSpotify(); };
el('spCont').onclick = () => { balao(window.musica.continua(), 2000); secSpotify(); };
el('spProx').onclick = () => { balao(window.musica.proxima(), 2000); secSpotify(); };
el('spDanca').onclick = () => { voltaFace(); window.musica.danca(); };

// ---- calibracao: o que esta salvo na placa
async function secCalibrar() {
  const C = window.calibra; if (!C) return;
  el('calResumo').textContent = 'Lendo a placa…';
  try { await C.le(); } catch (e) { }
  el('calResumo').textContent = C.resumo();
}

document.addEventListener('secao', e => {
  clearInterval(vivoT);
  const f = { mapa: secMapa, memoria: secMemoria, spotify: secSpotify, calibrar: secCalibrar }[e.detail]; if (!f) return;
  f(); if (e.detail === 'mapa' || e.detail === 'spotify') vivoT = setInterval(() => { if (el('sCfg').classList.contains('vis')) f(); else clearInterval(vivoT); }, 2000);
});
})();
