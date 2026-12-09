// CASA INTELIGENTE (Tuya / Smart Life): liga e desliga aparelhos por voz.
// Usa a nuvem da Tuya (Access ID + Access Secret de um projeto em iot.tuya.com, com o app Smart Life ligado ao projeto).
import { pede } from './ponte.js';
import { guarda, guardado, simples, log } from './nucleo.js';

const SERVIDOR = { america: 'https://openapi.tuyaus.com', europa: 'https://openapi.tuyaeu.com', india: 'https://openapi.tuyain.com', china: 'https://openapi.tuyacn.com' };
let conta = guardado('tuya', {}), token = null, aparelhos = [];
if (conta.sec && !conta.segredo) {   // configurada no app 1.x
  conta = { id: conta.id, segredo: conta.sec, regiao: { us: 'america', ueaz: 'america', eu: 'europa', weaz: 'europa', in: 'india', cn: 'china' }[conta.reg] || 'america' };
  guarda('tuya', conta);
}

const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha256 = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
async function hmac(texto, segredo) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(texto))).toUpperCase();
}
const ordena = c => { const [p, q] = c.split('?'); return q ? p + '?' + q.split('&').sort().join('&') : p; };

async function chama(metodo, caminho, corpo, semToken = false) {
  if (!tuya.configurada()) throw new Error('a casa inteligente não está configurada');
  if (!semToken && (!token || Date.now() > token.ate)) await entra();
  const t = String(Date.now()), url = ordena(caminho), body = corpo ? JSON.stringify(corpo) : '';
  const assinar = metodo + '\n' + await sha256(body) + '\n\n' + url;
  const cab = { client_id: conta.id, t, sign_method: 'HMAC-SHA256', nonce: '', 'Content-Type': 'application/json',
    sign: await hmac(conta.id + (semToken ? '' : token.v) + t + assinar, conta.segredo) };
  if (!semToken) cab.access_token = token.v;
  const r = await pede('http', { metodo, url: (SERVIDOR[conta.regiao] || SERVIDOR.america) + url, cab, corpo: body });
  let j; try { j = JSON.parse(r.texto); } catch (e) { throw new Error('a Tuya não respondeu (' + r.status + ')'); }
  if (!j.success) {
    if (!semToken && (j.code === 1010 || j.code === 1011)) { token = null; return chama(metodo, caminho, corpo); }
    throw new Error('Tuya: ' + (j.msg || j.code));
  }
  return j.result;
}
async function entra() {
  const r = await chama('GET', '/v1.0/token?grant_type=1', null, true);
  token = { v: r.access_token, uid: r.uid, ate: Date.now() + (r.expire_time - 120) * 1000 };
}
// interruptor de varios botoes (switch_1, switch_2...): cada botao vira um "aparelho" com o nome dado no Smart Life
// (ex.: "Ventilador", "Luz da escada", "Luz"). Igual ao app 1.x.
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
    return { id: d.id, nome: proprio || d.nome + ' ' + n, apelidos, codigo: c, pai: d.nome, online: d.online, status: d.status };
  });
}
// nome falado -> aparelho (sem acento, sem artigos, palavras em comum)
const tira = t => simples(t).replace(/\b(o|a|os|as|do|da|de|dos|das|no|na|tudo|todos|todas|botoes)\b/g, ' ').replace(/\s+/g, ' ').trim();
const SINONIMOS = [['televisao', 'tv'], ['televisor', 'tv'], ['ar condicionado', 'ar'], ['lampada', 'luz'], ['abajur', 'luz']];
let APEL = guardado('tuyaApelidos', {});   // apelidos aprendidos ("arvore" -> "Arvore de Natal")
const guardaApel = () => guarda('tuyaApelidos', APEL);
let ambig = null;
function achaNome(n, lista = aparelhos) {
  let best = null, bs = 0; const notas = [];
  for (const d of lista) {
    const nomes = [d.nome, ...(d.apelidos || [])].map(tira);
    if (nomes.includes(n)) { ambig = null; return d; }
    const a = nomes[0], pa = a.split(' '), pn = n.split(' '), comum = pn.filter(w => pa.some(x => x === w || (w.length > 3 && (x.startsWith(w) || w.startsWith(x))))).length;
    const sc = comum / Math.max(pn.length, 1) + (a.includes(n) || n.includes(a) ? 0.5 : 0);
    notas.push([sc, d]);
    if (sc > bs) { bs = sc; best = d; }
  }
  if (bs < 0.5) return null;
  // empate entre aparelhos diferentes ("luz" com "Luz" e "Luz da escada"): o nome exato ganha; senao pergunta qual
  const iguais = notas.filter(([x]) => Math.abs(x - bs) < 0.01).map(([, d]) => d).filter(d => !d.pai || !notas.some(([s2, p]) => p.nome === d.pai && Math.abs(s2 - bs) < 0.01));
  ambig = iguais.length > 1 ? iguais : null;
  return best;
}
function acha(nome, semSinonimo) {
  const n = tira(nome); if (!n) return null; ambig = null;
  if (APEL[n]) { const d = aparelhos.find(a => tira(a.nome) === tira(APEL[n])); if (d) return d; }
  const r = achaNome(n); if (r || semSinonimo) return r;
  for (const [a, b] of SINONIMOS) {
    if (n.includes(a)) { const x = achaNome(n.replace(a, b)); if (x) return x; }
    if (new RegExp('\\b' + b + '\\b').test(n)) { const x = achaNome(n.replace(new RegExp('\\b' + b + '\\b'), a)); if (x) return x; }
  }
  return null;
}
function codigoLiga(d) {
  if (d.codigo) return d.codigo;
  const c = (d.status || []).map(x => x.code);
  return ['switch_led', 'switch', 'switch_1', 'led_switch', 'power'].find(k => c.includes(k)) || c.find(k => /^switch/.test(k)) || 'switch_1';
}
try { aparelhos = guardado('tuyaAparelhos', []); } catch (e) { }

export const tuya = {
  configurada: () => !!(conta.id && conta.segredo),
  configura(id, segredo, regiao) { conta = { id: id.trim(), segredo: segredo.trim(), regiao }; token = null; aparelhos = []; guarda('tuya', conta); },
  esquece() { conta = {}; token = null; aparelhos = []; guarda('tuya', {}); },
  pendente: null,
  /** lista os aparelhos (cada botao de um interruptor de varios botoes vira um aparelho) */
  async lista() {
    let l = [];
    try {
      let ult = '';
      for (let i = 0; i < 10; i++) {
        const r = await chama('GET', '/v1.0/iot-01/associated-users/devices?size=100' + (ult ? '&last_row_key=' + ult : ''));
        l = l.concat(r.devices || []); if (!r.has_more || !r.last_row_key) break; ult = r.last_row_key;
      }
    } catch (e) { l = await chama('GET', '/v1.0/users/' + token.uid + '/devices'); }
    const base = (l || []).map(d => ({ id: d.id, nome: d.name || d.customName || d.id, online: d.online !== false && d.isOnline !== false, status: d.status || [] }));
    const lista = [];
    for (const d of base) { lista.push(d); try { lista.push(...await botoes(d)); } catch (e) { } }
    aparelhos = lista; guarda('tuyaAparelhos', aparelhos);
    log('tuya:', aparelhos.length, 'aparelhos');
    return aparelhos;
  },
  async acha(nome) { if (!aparelhos.length) await this.lista(); return acha(nome); },
  /** acha na lista ja carregada (sem rede), para as frases diretas */
  achaJa(nome) { return aparelhos.length ? acha(nome) : null; },
  async liga(nome, ligar) {
    if (!aparelhos.length) await this.lista();
    let d = acha(nome, true);
    if (!d) { await this.lista(); d = acha(nome); }   // pode ter mudado o nome no Smart Life
    if (!d) return 'não achei "' + nome + '". Tenho: ' + aparelhos.map(a => a.nome).join(', ');
    const n = tira(nome);
    if (ambig && !APEL[n]) { this.pendente = { ligar, ops: ambig, apelido: n, ate: Date.now() + 25000 }; return 'Qual? ' + ambig.map(a => a.nome).join(' ou ') + '?'; }
    if (n !== tira(d.nome) && !(d.apelidos || []).some(a => tira(a) === n) && APEL[n] !== d.nome) { APEL[n] = d.nome; guardaApel(); }   // aprendeu o apelido
    const cods = d.canais && !d.codigo ? d.canais : [codigoLiga(d)];   // o interruptor inteiro: todos os botoes
    await chama('POST', '/v1.0/iot-03/devices/' + d.id + '/commands', { commands: cods.map(c => ({ code: c, value: !!ligar })) });
    for (const c of cods) { const x = (d.status || []).find(y => y.code === c); if (x) x.value = !!ligar; }
    return (ligar ? 'liguei ' : 'desliguei ') + (d.canais && !d.codigo ? 'tudo de ' : '') + d.nome;
  },
  /** resposta para "qual?": "a da escada" -> faz e guarda o apelido */
  resolve(txt) {
    const p = this.pendente; if (!p || Date.now() > p.ate) { this.pendente = null; return null; }
    const n = tira(String(txt).replace(/^(a|o|e|é|na|no|da|do)\s+/i, ''));
    const d = achaNome(n, p.ops) || p.ops.find(o => tira(o.nome).split(' ').some(w => w.length > 2 && n.split(' ').includes(w) && !p.apelido.split(' ').includes(w)));
    if (!d) return null;
    this.pendente = null; APEL[p.apelido] = d.nome; guardaApel();
    return this.liga(d.nome, p.ligar);
  },
};
