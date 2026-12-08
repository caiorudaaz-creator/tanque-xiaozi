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
const interruptor = d => { const s = (d.status || []).find(x => /^switch(_led|_1)?$/.test(x.code)); return s ? s.code : 'switch_1'; };

export const tuya = {
  configurada: () => !!(conta.id && conta.segredo),
  configura(id, segredo, regiao) { conta = { id: id.trim(), segredo: segredo.trim(), regiao }; token = null; aparelhos = []; guarda('tuya', conta); },
  esquece() { conta = {}; token = null; aparelhos = []; guarda('tuya', {}); },
  async lista() {
    let l;
    try { l = await chama('GET', '/v1.0/iot-01/associated-users/devices?size=100'); l = l.devices || l; }
    catch (e) { l = await chama('GET', '/v1.0/users/' + token.uid + '/devices'); }
    aparelhos = (l || []).map(d => ({ id: d.id, nome: d.name, online: d.online, status: d.status || [] }));
    log('tuya:', aparelhos.length, 'aparelhos');
    return aparelhos;
  },
  async acha(nome) {
    if (!aparelhos.length) await this.lista();
    const n = simples(nome);
    return aparelhos.find(d => simples(d.nome) === n) || aparelhos.find(d => simples(d.nome).includes(n) || n.includes(simples(d.nome)));
  },
  /** acha na lista ja carregada (sem rede), para as frases diretas */
  achaJa(nome) {
    const n = simples(nome);
    return aparelhos.find(d => simples(d.nome) === n) || aparelhos.find(d => n.length > 3 && (simples(d.nome).includes(n) || n.includes(simples(d.nome))));
  },
  async liga(nome, ligar) {
    const d = await this.acha(nome);
    if (!d) return 'não achei "' + nome + '". Tenho: ' + aparelhos.map(a => a.nome).join(', ');
    await chama('POST', '/v1.0/iot-03/devices/' + d.id + '/commands', { commands: [{ code: interruptor(d), value: !!ligar }] });
    return (ligar ? 'liguei ' : 'desliguei ') + d.nome;
  },
};
