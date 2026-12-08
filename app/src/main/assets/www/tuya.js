// CASA INTELIGENTE pela nuvem da Tuya (Smart Life): liga/desliga aparelhos por voz.
// Os codigos (Access ID e Secret) ficam so no celular (NV.guarda). Assinatura HMAC-SHA256 da Tuya OpenAPI.
(() => {
const T = window.tuya = { aparelhos: [] };
const HOST = { us: 'https://openapi.tuyaus.com', ueaz: 'https://openapi-ueaz.tuyaus.com', eu: 'https://openapi.tuyaeu.com', weaz: 'https://openapi-weaz.tuyaeu.com', in: 'https://openapi.tuyain.com', cn: 'https://openapi.tuyacn.com' };
const le = () => { try { return JSON.parse((NV.guardado && NV.guardado('tuya')) || localStorage.getItem('tuya') || '{}'); } catch (e) { return {}; } };
const grava = o => { const t = JSON.stringify(o); if (NV.guarda) NV.guarda('tuya', t); else localStorage.setItem('tuya', t); };
let conta = le(), token = null;
T.configurado = () => !!(conta.id && conta.sec);
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha256 = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
async function hmac(s, chave) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(chave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(s))).toUpperCase();
}
function caminhoOrdenado(caminho) {   // a Tuya assina a URL com a query em ordem alfabetica
  const [p, q] = caminho.split('?'); if (!q) return p;
  return p + '?' + q.split('&').filter(Boolean).sort().join('&');
}
async function chama(metodo, caminho, corpo, semToken) {
  if (!T.configurado()) throw new Error('a casa inteligente não está configurada (Ajustes > Casa inteligente)');
  if (!semToken) await pegaToken();
  const t = String(Date.now()), nonce = '', url = caminhoOrdenado(caminho), body = corpo ? JSON.stringify(corpo) : '';
  const texto = metodo + '\n' + await sha256(body) + '\n\n' + url;
  const sign = await hmac(conta.id + (semToken ? '' : token.v) + t + nonce + texto, conta.sec);
  const h = { client_id: conta.id, sign, t, sign_method: 'HMAC-SHA256', nonce, 'Content-Type': 'application/json' };
  if (!semToken) h.access_token = token.v;
  const r = await httpNet(metodo, (HOST[conta.reg] || HOST.us) + url, h, body);
  let j; try { j = JSON.parse(r.body); } catch (e) { throw new Error('Tuya respondeu ' + r.status); }
  if (!j.success) {
    if (!semToken && (j.code === 1010 || j.code === 1011)) { token = null; return chama(metodo, caminho, corpo); }   // token venceu
    throw new Error('Tuya: ' + (j.msg || j.code));
  }
  return j.result;
}
async function pegaToken() {
  if (token && Date.now() < token.ate) return token;
  const r = await chama('GET', '/v1.0/token?grant_type=1', null, true);
  token = { v: r.access_token, ate: Date.now() + (r.expire_time - 120) * 1000, uid: r.uid };
  return token;
}
// interruptor de varios botoes (switch_1, switch_2...): cada botao vira um "aparelho" com o nome dado no Smart Life
const EXTENSO = ['', 'um', 'dois', 'tres', 'quatro', 'cinco', 'seis', 'sete', 'oito'];
async function nomesBotoes(id) {
  for (const p of ['/v1.0/devices/' + id + '/multiple-names', '/v1.0/iot-03/devices/' + id + '/multiple-names']) {
    try {
      const r = await chama('GET', p), l = Array.isArray(r) ? r : (r && (r.list || r.names)) || (r && typeof r === 'object' ? Object.entries(r).map(([identifier, name]) => ({ identifier, name })) : []);
      const m = {};
      for (const x of l) { const k = String(x.identifier || x.code || x.dp_id || x.dpId || ''), nm = x.name || x.value; if (k && typeof nm === 'string' && nm.trim()) m[/^\d+$/.test(k) ? 'switch_' + k : k] = nm.trim(); }
      return m;
    } catch (e) { }
  }
  return {};
}
async function botoes(d) {
  let st = d.status;
  if (!st || !st.length) { try { st = d.status = await chama('GET', '/v1.0/iot-03/devices/' + d.id + '/status'); } catch (e) { return []; } }
  const cods = (st || []).map(x => x.code).filter(c => /^switch_\d+$/.test(c)).sort((a, b) => +a.split('_')[1] - +b.split('_')[1]);
  if (cods.length < 2) return [];
  d.canais = cods;
  const nomes = await nomesBotoes(d.id);
  return cods.map(c => {
    const n = +c.split('_')[1], proprio = nomes[c] && !/^(switch|interruptor|botao|botão|chave)\s*\d+$/i.test(nomes[c]) ? nomes[c] : '';
    const apelidos = [d.nome + ' ' + n, d.nome + ' ' + EXTENSO[n], d.nome + ' botao ' + n, 'botao ' + n + ' ' + d.nome, d.nome + ' botao ' + EXTENSO[n]];
    if (proprio) apelidos.push(proprio + ' ' + d.nome);
    return { id: d.id, nome: proprio || d.nome + ' ' + n, apelidos, codigo: c, pai: d.nome, cat: d.cat, online: d.online, status: d.status };
  });
}
// lista os aparelhos das contas do Smart Life vinculadas ao projeto
T.busca = async function () {
  let l = [];
  try {
    let ult = '';
    for (let i = 0; i < 10; i++) {
      const r = await chama('GET', '/v1.0/iot-01/associated-users/devices?size=100' + (ult ? '&last_row_key=' + ult : ''));
      l = l.concat(r.devices || []); if (!r.has_more || !r.last_row_key) break; ult = r.last_row_key;
    }
  } catch (e) {
    if (!/permission|not exist|uri path invalid|No permissions/i.test(e.message)) throw e;
    const r = await chama('GET', '/v2.0/cloud/thing/device?page_size=20'); l = Array.isArray(r) ? r : (r.list || []);
  }
  const base = l.map(d => ({ id: d.id, nome: d.name || d.customName || d.id, cat: d.category, online: d.online !== false && d.isOnline !== false, status: d.status || [] }));
  const lista = [];
  for (const d of base) { lista.push(d); try { lista.push(...await botoes(d)); } catch (e) { } }
  T.aparelhos = lista;
  localStorage.setItem('tuyaAparelhos', JSON.stringify(T.aparelhos));
  return T.aparelhos;
};
try { T.aparelhos = JSON.parse(localStorage.getItem('tuyaAparelhos') || '[]'); } catch (e) { }
// acha o aparelho pelo nome falado (sem acento, palavras em comum)
const tira = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\b(o|a|os|as|do|da|de|dos|das|no|na|tudo|todos|todas|botoes)\b/g, ' ').replace(/\s+/g, ' ').trim();
const SINONIMOS = [['televisao', 'tv'], ['televisor', 'tv'], ['ar condicionado', 'ar'], ['lampada', 'luz'], ['abajur', 'luz'], ['ventilador', 'ventilador']];
// apelidos aprendidos ("arvore" -> "Arvore de Natal"): ficam guardados no celular
let APEL = {}; try { APEL = JSON.parse(localStorage.getItem('tuyaApelidos') || '{}'); } catch (e) { }
const guardaApel = () => localStorage.setItem('tuyaApelidos', JSON.stringify(APEL));
let ambig = null;
T.acha = function (nome, semSinonimo) {
  let n = tira(nome); if (!n) return null; ambig = null;
  if (APEL[n]) { const d = T.aparelhos.find(a => tira(a.nome) === tira(APEL[n])); if (d) return d; }
  const r = achaNome(n); if (r || semSinonimo) return r;
  for (const [a, b] of SINONIMOS) { if (n.includes(a)) { const x = achaNome(n.replace(a, b)); if (x) return x; } if (new RegExp('\\b' + b + '\\b').test(n)) { const x = achaNome(n.replace(new RegExp('\\b' + b + '\\b'), a)); if (x) return x; } }
  return null;
};
function achaNome(n, lista) {
  let best = null, bs = 0; const notas = [];
  for (const d of lista || T.aparelhos) {
    const nomes = [d.nome, ...(d.apelidos || [])].map(tira);
    if (nomes.includes(n)) { ambig = null; return d; }
    const a = nomes[0], pa = a.split(' '), pn = n.split(' '), comum = pn.filter(w => pa.some(x => x === w || (w.length > 3 && (x.startsWith(w) || w.startsWith(x))))).length;
    const s = comum / Math.max(pn.length, 1) + (a.includes(n) || n.includes(a) ? 0.5 : 0);
    notas.push([s, d]);
    if (s > bs) { bs = s; best = d; }
  }
  if (bs < 0.5) return null;
  const iguais = notas.filter(([s]) => Math.abs(s - bs) < 0.01).map(([, d]) => d).filter(d => !d.pai || !notas.some(([s2, p]) => p.nome === d.pai && Math.abs(s2 - bs) < 0.01));
  ambig = iguais.length > 1 ? iguais : null;   // "liga a luz" com "Luz da Sala" e "Luz do Quarto": pergunta qual
  return best;
}
async function codigoLiga(d) {   // switch_led, switch_1, switch...
  if (d.codigo) return d.codigo;
  let st = d.status;
  if (!st || !st.length) { try { st = await chama('GET', '/v1.0/iot-03/devices/' + d.id + '/status'); d.status = st; } catch (e) { st = []; } }
  const c = (st || []).map(x => x.code);
  return ['switch_led', 'switch', 'switch_1', 'led_switch', 'power'].find(k => c.includes(k)) || c.find(k => /^switch/.test(k)) || 'switch_1';
}
T.liga = async function (nome, ligar) {
  if (!T.aparelhos.length) await T.busca();
  let d = T.acha(nome, true);
  if (!d) { await T.busca(); d = T.acha(nome); }   // pode ter mudado o nome no Smart Life: atualiza a lista e tenta de novo
  if (!d) return 'não achei "' + nome + '" na casa. Aparelhos: ' + T.aparelhos.map(a => a.nome).join(', ');
  const n = tira(nome);
  if (ambig && !APEL[n]) { T.pendente = { ligar, ops: ambig, apelido: n, ate: Date.now() + 25000 }; return 'Qual? ' + ambig.map(a => a.nome).join(' ou ') + '?'; }
  if (n !== tira(d.nome) && !(d.apelidos || []).some(a => tira(a) === n) && APEL[n] !== d.nome) { APEL[n] = d.nome; guardaApel(); }   // aprendeu o apelido
  const code = await codigoLiga(d);
  let valor = ligar;
  if (ligar === undefined) { const s = (d.status || []).find(x => x.code === code); valor = !(s && s.value); }   // alterna
  const cods = d.canais && !d.codigo ? d.canais : [code];   // o interruptor inteiro: todos os botoes
  await chama('POST', '/v1.0/iot-03/devices/' + d.id + '/commands', { commands: cods.map(c => ({ code: c, value: !!valor })) });
  for (const c of cods) { const s = (d.status || []).find(x => x.code === c); if (s) s.value = !!valor; }
  window.diario && diario((valor ? 'ligou ' : 'desligou ') + d.nome);
  return (valor ? 'liguei ' : 'desliguei ') + (d.canais && !d.codigo ? 'tudo de ' : '') + d.nome;
};
// resposta para "qual?": "a da sala" / "árvore de natal" -> faz e guarda o apelido
T.pendente = null;
T.resolve = txt => {
  const p = T.pendente; if (!p || Date.now() > p.ate) { T.pendente = null; return null; }
  const n = tira(String(txt).replace(/^(a|o|e|é|eh|na|no|da|do)\s+/i, ''));
  const d = achaNome(n, p.ops) || p.ops.find(o => tira(o.nome).split(' ').some(w => w.length > 2 && n.split(' ').includes(w) && !p.apelido.split(' ').includes(w)));
  if (!d) return null;
  T.pendente = null; APEL[p.apelido] = d.nome; guardaApel();
  return T.liga(d.nome, p.ligar);
};
T.apelidos = () => Object.entries(APEL).map(([a, n]) => a + ' = ' + n).join('; ') || 'nenhum';
T.esqueceApelidos = () => { APEL = {}; guardaApel(); };
T.estado = async function (nome) {
  const d = T.acha(nome); if (!d) return 'não achei ' + nome;
  const st = await chama('GET', '/v1.0/iot-03/devices/' + d.id + '/status'); d.status = st;
  const code = await codigoLiga(d), s = st.find(x => x.code === code);
  return d.nome + (s ? (s.value ? ' está ligado' : ' está desligado') : ': ' + st.map(x => x.code + '=' + x.value).join(', '));
};
// a lista se atualiza sozinha: ao abrir o app e a cada 30 min (pega nomes trocados no Smart Life)
T.atualiza = () => T.configurado() ? T.busca().then(l => (window.log && log('tuya: ' + l.length + ' aparelhos'), l)).catch(e => { window.log && log('tuya: ' + (e.message || e)); return T.aparelhos; }) : Promise.resolve([]);
setTimeout(T.atualiza, 8000); setInterval(T.atualiza, 30 * 60000);
T.lista = () => T.aparelhos.length ? 'aparelhos: ' + T.aparelhos.map(d => d.nome + (d.online ? '' : ' (desligado da rede)')).join(', ') : 'nenhum aparelho (configure em Ajustes > Casa inteligente)';

// ferramenta para o XiaoZhi
FERRAMENTAS.push({ name: 'self.casa.aparelho',
  description: 'Aparelhos da casa (Tuya/Smart Life): luz, tomada, botão de interruptor... acao=ligar|desligar|estado|listar, nome = como está no Smart Life.',
  inputSchema: { type: 'object', properties: { acao: { type: 'string', enum: ['ligar', 'desligar', 'estado', 'listar'] }, nome: { type: 'string' } }, required: ['acao'] },
  run: a => a.acao === 'listar' ? (T.aparelhos.length ? T.lista() : T.busca().then(T.lista)) : a.acao === 'estado' ? T.estado(a.nome) : T.liga(a.nome, a.acao === 'ligar') });

// tela de ajustes
const $ = id => document.getElementById(id);
function mostra(txt) { if ($('tuSt')) $('tuSt').textContent = txt; if ($('tuLista')) $('tuLista').innerHTML = T.aparelhos.map(d => '<div class="wfst">' + (d.pai ? '&nbsp;&nbsp;↳ ' : '') + (d.online ? '🟢 ' : '⚪ ') + d.nome.replace(/</g, '&lt;') + ' <small>(' + (d.cat || '') + ')</small></div>').join(''); }
function preenche() { if (!$('tuId')) return; $('tuId').value = conta.id || ''; $('tuSec').value = conta.sec ? '••••••••' : ''; $('tuReg').value = conta.reg || 'us'; mostra(T.configurado() ? T.aparelhos.filter(d => !d.pai).length + ' aparelho(s)' : 'Não configurado.'); }
setTimeout(() => {
  preenche();
  if ($('tuSalva')) $('tuSalva').onclick = async () => {
    const id = $('tuId').value.trim(), sec = $('tuSec').value.trim();
    conta = { id, sec: /^•+$/.test(sec) ? conta.sec : sec, reg: $('tuReg').value }; token = null; grava(conta);
    mostra('Conectando na Tuya…');
    try { const l = await T.busca(); const bt = l.filter(d => d.pai).length; mostra('Pronto! ' + (l.length - bt) + ' aparelho(s)' + (bt ? ' e ' + bt + ' botões de interruptor' : '') + '. Fale: "liga a ' + (l[0] ? l[0].nome : 'luz') + '"'); }
    catch (e) { mostra('Não deu: ' + (e.message || e)); }
  };
  if ($('tuApaga')) $('tuApaga').onclick = () => { conta = {}; token = null; grava(conta); T.aparelhos = []; localStorage.removeItem('tuyaAparelhos'); preenche(); };
}, 0);
T._teste = { chama, caminhoOrdenado, hmac, sha256, conta: () => conta, pegaToken };
})();
