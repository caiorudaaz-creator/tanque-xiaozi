// NUCLEO: o que todos os modulos usam. Avisos entre modulos, ajustes do app, registro, guardar no celular.
import { agora } from './ponte.js';

export const VERSAO = '2.5';
export const espera = ms => new Promise(r => setTimeout(r, ms));
export const limita = (v, a, b) => Math.min(b, Math.max(a, v));
export const sorteia = l => l[Math.floor(Math.random() * l.length)];
/** texto sem acento e em minusculas, para comparar o que foi dito */
export const simples = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// ------------------------------------------------------------------ avisos entre modulos
const ouvintes = new Map();
export function ouve(nome, fn) {
  if (!ouvintes.has(nome)) ouvintes.set(nome, new Set());
  ouvintes.get(nome).add(fn);
  return () => ouvintes.get(nome).delete(fn);
}
export function avisa(nome, dados) {
  for (const fn of ouvintes.get(nome) || []) {
    try { fn(dados); } catch (e) { log('erro em', nome, e && e.message || e); }
  }
}

// ------------------------------------------------------------------ registro (aparece em Configurar > Registro)
export const registro = [];
export function log(...partes) {
  const t = new Date().toTimeString().slice(0, 8);
  const linha = t + ' ' + partes.map(p => typeof p === 'string' ? p : JSON.stringify(p)).join(' ');
  registro.push(linha);
  if (registro.length > 400) registro.shift();
  console.log(linha);
}

// ------------------------------------------------------------------ guardar no celular (sobrevive a atualizar o app)
export function guarda(chave, valor) {
  const t = JSON.stringify(valor);
  try { localStorage.setItem(chave, t); } catch (e) { }
  agora('guarda', { k: chave, v: t });
}
export function guardado(chave, padrao) {
  let t = agora('guardado', { k: chave });
  if (!t) try { t = localStorage.getItem(chave); } catch (e) { }
  if (!t) return padrao;
  try { return JSON.parse(t); } catch (e) { return padrao; }
}

// ------------------------------------------------------------------ ajustes do app
const PADRAO = {
  babaNome: 'Lívia',        // nome do bebe (a baba fala com ela pelo nome)
  babaDist: 120,            // a baba nunca chega mais perto que isso (cm)
  babaAproxima: true,       // se o bebe ficar muito longe, chega um pouco mais perto
  babaConversa: true,       // fala com o bebe de vez em quando
  btApelidos: {},           // caixas de som Bluetooth: apelido -> nome do aparelho ("sala" -> "JBL Flip 5")
  btUltima: '',             // ultima caixa conectada ("conecta o bluetooth" sem nome)
  tanque: '',               // endereco da placa ('' = procurar sozinho)
  ota: 'https://api.tenclass.net/xiaozhi/ota/',
  conversaSempre: true,     // ouve de novo depois de cada resposta
  vozNativa: true,          // voz tocada pelo Android (mais lisa)
  bipe: true,               // bipe de "pode falar"
  interromper: true,        // escuta continua: da para interromper enquanto ele fala
  eco: true,                // cancelamento de eco do microfone
  camEspelho: false,        // a imagem da camera vem espelhada?
  velSeguir: 55,            // % da velocidade ao seguir
  distSeguir: 60,           // cm que fica longe da pessoa
  vontades: true,
  tiques: true,             // mexidinhas involuntarias de vez em quando (sempre volta para onde olhava)           // faz coisas sozinho quando esta a toa
  falaSozinho: true,        // comenta o que ve sem ninguem pedir (de vez em quando)
  volume: 80,
  filtroRuido: true,        // filtro de ruido do microfone (ronco das esteiras, chiado entre as palavras)
  filtroForca: 1,           // 1 leve, 2 normal, 3 forte (forte demais apaga o fim das palavras e o servidor corta a frase no meio)
  porteiroVoz: true,        // so manda o som ao servidor quando ha fala (VAD no microfone)
  correcoes: {},            // palavras que o reconhecimento erra: 'como ouviu' -> 'certo' (Menu > Amiguinho > Ouvido)
  jeito: 'temperamental',   // personalidade: 'temperamental' ou 'fofo' (jeito.js)
  reageSentidos: true,      // fala quando bate, sacode, cai, tomba, empurram ou rodam o tanque (sensor do celular)
  sensSentidos: 2,          // 1 = pouca, 2 = normal, 3 = muita
  reageToque: true,
  segueQuemVe: true,
  camSempre: true,          // camera sempre ligada, olhando (desligada: liga so quando precisa)
  camQps: 10,               // quadros/s analisados a toa (seguindo/procurando: o maximo que o celular aguenta)        // viu alguem (e esta a toa): olha e segue sozinho
};
export const cfg = Object.assign({}, PADRAO, guardado('ajustes', {}));
if (!cfg.voz25) { cfg.voz25 = true; if (cfg.filtroForca > 1) cfg.filtroForca = 1; guarda('ajustes', cfg); }   // 2.5: filtro leve (o forte cortava o fim das frases)
export function salvaCfg() { guarda('ajustes', cfg); avisa('cfg', cfg); }
