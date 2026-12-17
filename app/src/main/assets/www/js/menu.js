// MENU em tela cheia: "Fazer agora" (o que o amiguinho faz) e "Configurar" (ajustes). Cada cartao abre um painel simples.
import { cfg, salvaCfg, registro, VERSAO, log, espera } from './nucleo.js';
import { agora } from './ponte.js';
import { tanque } from './tanque.js';
import * as tq from './tanque.js';
import { voz } from './voz.js';
import { executa } from './comandos.js';
import * as acoes from './acoes.js';
import { memoria } from './memoria.js';
import { mapa, desenha as desenhaMapa } from './mapa.js';
import { musica } from './musica.js';
import { tuya } from './tuya.js';
import * as calibracao from './calibracao.js';
import { tique } from './tiques.js';
import { JEITOS, jeito } from './jeito.js';

const $ = id => document.getElementById(id);
const h = (tag, props = {}, ...filhos) => { const e = Object.assign(document.createElement(tag), props); for (const f of filhos) if (f != null) e.append(f); return e; };
const bt = (texto, fn, classe = '') => h('button', { className: 'bt ' + classe, textContent: texto, onclick: fn });
const grupo = (titulo, ...filhos) => h('div', { className: 'grupo' }, titulo ? h('h3', { textContent: titulo }) : null, ...filhos);
const linha = (...filhos) => h('div', { className: 'linha' }, ...filhos);
function troca(rotulo, chave, aoMudar) {
  const inp = h('input', { type: 'checkbox', checked: !!cfg[chave], onchange: () => { cfg[chave] = inp.checked; salvaCfg(); aoMudar && aoMudar(); } });
  return linha(h('span', { textContent: rotulo }), h('label', { className: 'troca' }, inp, h('i')));
}
function deslizante(rotulo, chave, min, max, unid) {
  const n = h('b', { textContent: cfg[chave] + unid });
  const r = h('input', { type: 'range', min, max, value: cfg[chave], oninput: () => { n.textContent = r.value + unid; }, onchange: () => { cfg[chave] = +r.value; salvaCfg(); } });
  return linha(h('span', { textContent: rotulo }), r, n);
}

let aba = 'agora', fechaPainel = null, timers = [];
const limpaTimers = () => { timers.forEach(clearInterval); timers = []; };
const repete = (fn, ms) => { fn(); timers.push(setInterval(fn, ms)); };

let tEstado = 0;
const NOMES_VOZ = { desligado: 'desconectado', conectando: 'conectando…', ativar: 'precisa ativar', ouvindo: 'ouvindo', pensando: 'pensando…', falando: 'falando', pausa: 'em pausa' };
function estadoTopo() {
  const e = tanque.e, ok = (sim, t) => h('span', { className: sim ? 'ok' : 'erro', textContent: t });
  $('estadoMenu').replaceChildren(
    ok(tanque.online, tanque.online ? 'Tanque ✓' + (e.bat > 0 ? ' · ' + e.bat + '%' : '') : 'Tanque desconectado'),
    ok(voz.conectado(), 'XiaoZhi: ' + (NOMES_VOZ[voz.estado] || voz.estado)),
    ok(tanque.online && e.imu, tanque.online && e.imu ? 'Giroscópio ✓' : 'Giroscópio desligado'),
    ok(true, 'v' + VERSAO));
}
export function abre() { $('menu').classList.remove('oculto'); mostraAba(aba); estadoTopo(); clearInterval(tEstado); tEstado = setInterval(estadoTopo, 1000); }
export function fecha() { clearInterval(tEstado); limpaTimers(); calibracao.cancela(); $('menu').classList.add('oculto'); }
export const aberto = () => !$('menu').classList.contains('oculto');
/** botao voltar do Android */
export function volta() { if (!aberto()) return; if (fechaPainel) mostraAba(aba); else fecha(); }

function mostraAba(a) {
  aba = a; fechaPainel = null; limpaTimers();
  for (const b of $('abas').children) b.classList.toggle('ativa', b.dataset.aba === a);
  $('abas').classList.remove('oculto'); $('tituloMenu').textContent = 'Menu';
  const lista = a === 'agora' ? AGORA : CONFIG;
  $('conteudo').replaceChildren(h('div', { className: 'cartoes' }, ...lista.map(c => h('button', {
    className: 'card' + (c.classe ? ' ' + c.classe : ''), onclick: () => c.painel ? abrePainel(c) : c.faz(),
  }, h('span', { className: 'ic', textContent: c.ic }), h('b', { textContent: c.nome }), h('small', { textContent: typeof c.sub === 'function' ? c.sub() : c.sub || '' })))));
}
function abrePainel(c) {
  limpaTimers(); fechaPainel = true;
  $('abas').classList.add('oculto'); $('tituloMenu').textContent = c.nome;
  const p = h('div', { className: 'painel' });
  $('conteudo').replaceChildren(p);
  c.painel(p);
}
const faz = (nome, args) => { executa(nome, args); fecha(); };

// ------------------------------------------------------------------ FAZER AGORA
const AGORA = [
  { ic: '💬', nome: 'Conversar', sub: () => voz.conectado() ? 'conectado: é só falar' : 'conectar o amiguinho', faz: () => { voz.liga(); fecha(); } },
  { ic: '🚶', nome: 'Me seguir', sub: 'segue você com a câmera', faz: () => faz('self.tanque.seguir', { alvo: 'eu' }) },
  { ic: '✋', nome: 'Seguir a mão', sub: 'mostre a mão para ele', faz: () => faz('self.tanque.seguir', { alvo: 'mão' }) },
  { ic: '🧭', nome: 'Explorar', sub: 'passeia e desenha o mapa', faz: () => faz('self.tanque.explorar') },
  { ic: '🔎', nome: 'Procurar pessoa', sub: 'vira para onde te viu por último', faz: () => faz('self.tanque.procurar', {}) },
  { ic: '💃', nome: 'Dançar', sub: 'uma dancinha', faz: () => faz('self.tanque.manobra', { nome: 'danca' }) },
  { ic: '🗿', nome: 'Estátua', sub: 'ele vê quem mexeu', faz: () => faz('self.brincar', { jogo: 'estatua' }) },
  { ic: '✊', nome: 'Pedra, papel e tesoura', sub: 'mostre a mão para a câmera', faz: () => faz('self.brincar', { jogo: 'jokenpo' }) },
  { ic: '👶', nome: 'Babá eletrônica', sub: () => 'cuida de ' + (cfg.babaNome || 'neném') + ' de longe', faz: () => faz('self.baba.ligar', {}) },
  { ic: '🗺️', nome: 'Mapa', sub: 'onde estão as coisas', painel: painelMapa },
  { ic: '🎮', nome: 'Controle', sub: 'dirigir com o dedo', painel: painelControle },
  { ic: '🎵', nome: 'Música', sub: 'Spotify e dança no ritmo', painel: painelMusica },
  { ic: '💡', nome: 'Casa', sub: 'ligar e desligar aparelhos', painel: painelCasa },
  { ic: '⏹️', nome: 'Parar tudo', sub: '', classe: 'vermelho', faz: () => { acoes.para('menu'); musica.danca(false); fecha(); } },
];

function painelMapa(p) {
  const cv = h('canvas', { className: 'mapa' });
  const lista = h('div', { className: 'lista' });
  const nome = h('input', { type: 'text', placeholder: 'ex.: árvore de Natal, sala' });
  const atualiza = () => {
    lista.replaceChildren(...memoria.lugares().map(l => h('div', { className: 'item' },
      h('span', { textContent: (l.tipo === 'comodo' ? '🏠 ' : '📍 ') + l.nome + ' — ' + Math.round(mapa.distancia(l)) + ' cm' }),
      bt('Ir', () => faz('self.mapa.ir_ate', { nome: l.nome }), 'forte'),
      bt('Apagar', () => { memoria.esqueceLugar(l.nome); atualiza(); }, 'perigo'))));
    if (!memoria.lugares().length) lista.append(h('small', { textContent: 'Nada marcado. Leve o tanque até a coisa e diga “a árvore de Natal fica aqui”.' }));
  };
  p.append(grupo('', cv), grupo('Marcar onde o tanque está', linha(nome,
    bt('Coisa aqui', () => { if (nome.value.trim()) { mapa.marcaAqui(nome.value.trim(), 'coisa'); nome.value = ''; atualiza(); } }, 'forte'),
    bt('Cômodo aqui', () => { if (nome.value.trim()) { mapa.marcaAqui(nome.value.trim(), 'comodo'); nome.value = ''; atualiza(); } }))),
    grupo('Lugares', lista), grupo('', linha(bt('Este é o ponto de partida', () => { tq.guardaBase(); }), bt('Limpar o desenho', () => mapa.limpa(), 'perigo'))));
  atualiza();
  repete(() => { cv.width = cv.clientWidth * devicePixelRatio; cv.height = cv.clientHeight * devicePixelRatio; desenhaMapa(cv); }, 500);
}

function painelControle(p) {
  const joy = h('div', { className: 'joy' }, h('i'));
  const bola = joy.firstChild;
  let f = 0, g = 0, ativo = false;
  const move = ev => {
    const r = joy.getBoundingClientRect(), t = ev.touches ? ev.touches[0] : ev;
    let x = (t.clientX - r.left - r.width / 2) / (r.width / 2), y = (t.clientY - r.top - r.height / 2) / (r.height / 2);
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    bola.style.left = (70 + x * 70) + 'px'; bola.style.top = (70 + y * 70) + 'px';
    f = -y * 100; g = x * 100;
  };
  const solta = () => { ativo = false; f = g = 0; bola.style.left = bola.style.top = '70px'; tq.para(); };
  joy.addEventListener('pointerdown', e => { ativo = true; acoes.para('controle', { semParar: true }); joy.setPointerCapture(e.pointerId); move(e); });
  joy.addEventListener('pointermove', e => ativo && move(e));
  joy.addEventListener('pointerup', solta); joy.addEventListener('pointercancel', solta);
  repete(() => { if (ativo) tq.dirige(f, g); }, 150);
  const info = h('p', { className: 'cal-medida' });
  repete(() => { const e = tanque.e; info.textContent = tanque.online ? `frente: ${e.dok ? e.d + ' cm' : '—'} · bateria ${e.bat}% · rumo ${Math.round(e.rumo || 0)}°` : 'tanque desconectado'; }, 300);
  p.append(grupo('', joy, info),
    grupo('Cabeça', linha(bt('Cima', () => tq.rosto(100)), bt('Meio', () => tq.rostoMeio()), bt('Baixo', () => tq.rosto(0)))),
    grupo('Giros', linha(bt('↺ 90°', () => tq.gira(-90)), bt('180°', () => tq.gira(180)), bt('↻ 90°', () => tq.gira(90)), bt('Volta', () => tq.gira(360)))));
}

function painelMusica(p) {
  const busca = h('input', { type: 'text', placeholder: 'música, artista ou estilo' });
  const tem = musica.temSpotify();
  p.append(grupo(tem ? 'Spotify' : 'O Spotify não está instalado', linha(busca, bt('Tocar', () => { musica.toca(busca.value || 'músicas infantis'); }, 'forte'))),
    grupo('Controles', linha(bt('⏮', () => musica.controla('anterior')), bt('⏸', () => musica.controla('pausa')), bt('▶', () => musica.controla('continua')), bt('⏭', () => musica.controla('proxima')),
      bt('🔉', () => musica.controla('menos')), bt('🔊', () => musica.controla('mais')))),
    grupo('Dança', linha(h('span', { textContent: 'O tanque dança no ritmo da música que está tocando.' }),
      bt('Dançar', () => { musica.danca(true); fecha(); }, 'forte'), bt('Parar', () => musica.danca(false)))),
    grupo('Tocar sem sair do rosto',
      h('small', { textContent: '1) Acesso às notificações: ' + (musica.porTras() ? 'liberado ✓' : 'falta') + '. 2) Sobrepor a outros apps: ' + (musica.podeVoltar() ? 'liberado ✓' : 'falta') + '. Com as duas, ele toca e troca de música sem sair dos olhos.' }),
      linha(bt('Liberar notificações', () => musica.pedePorTras()), bt('Liberar sobrepor', () => agora('spotify', { acao: 'pedeVoltar' })))),
    painelBluetooth());
}
function painelBluetooth() {
  const g = grupo('Caixa de som Bluetooth'), lista = h('div', {});
  const atualiza = () => {
    let l; try { l = JSON.parse(agora('btLista') || '{}'); } catch (e) { l = {}; }
    if (!l.pode) { lista.replaceChildren(h('small', { textContent: 'Toque em Conectar uma vez para dar a permissão de dispositivos próximos.' })); return; }
    if (!l.ligado) { lista.replaceChildren(h('small', { textContent: 'O Bluetooth do celular está desligado.' })); return; }
    const apelidoDe = n => Object.keys(cfg.btApelidos).find(k => cfg.btApelidos[k] === n) || '';
    lista.replaceChildren(h('small', { textContent: 'Diga "conecta o som da sala". O apelido é o que você vai falar.' }), ...(l.pareados || []).map(d => {
      const ap = h('input', { type: 'text', value: apelidoDe(d.nome), placeholder: 'apelido (ex.: sala)' });
      ap.onchange = () => { for (const k of Object.keys(cfg.btApelidos)) if (cfg.btApelidos[k] === d.nome) delete cfg.btApelidos[k]; if (ap.value.trim()) cfg.btApelidos[ap.value.trim()] = d.nome; salvaCfg(); };
      return h('div', { className: 'item' }, h('span', { textContent: d.nome + (d.conectado ? ' ✓' : '') }), ap, bt('Conectar', () => { aviso.textContent = musica.bluetooth(d.nome); atualiza(); }));
    }));
  };
  const aviso = h('small', {});
  g.append(lista, aviso, linha(bt('Parear novo (configurações)', () => agora('btTela'))));
  atualiza();
  return g;
}

function painelCasa(p) {
  if (!tuya.configurada()) { p.append(grupo('Casa inteligente', h('p', { textContent: 'Ainda não está configurada.' }), bt('Configurar agora', () => abrePainel(CONFIG.find(c => c.nome === 'Casa inteligente')), 'forte'))); return; }
  const lista = h('div', { className: 'lista' }, h('small', { textContent: 'carregando…' }));
  p.append(grupo('Aparelhos', lista));
  tuya.lista().then(l => lista.replaceChildren(...l.map(d => h('div', { className: 'item' }, h('span', { textContent: d.nome + (d.online ? '' : ' (fora do ar)') }),
    bt('Ligar', async () => log(await tuya.liga(d.nome, true)), 'forte'), bt('Desligar', async () => log(await tuya.liga(d.nome, false)))))))
    .catch(e => lista.replaceChildren(h('small', { textContent: String(e.message || e) })));
}

// ------------------------------------------------------------------ CONFIGURAR
const CONFIG = [
  { ic: '🛠️', nome: 'Calibrar o tanque', sub: () => tanque.online ? ((tanque.e.calibrado & 63) === 63 ? 'calibrado ✓' : 'falta calibrar') : 'tanque desligado', painel: p => calibracao.abre(p, () => mostraAba('config')) },
  { ic: '🤖', nome: 'Amiguinho', sub: () => ({ desligado: 'desconectado', conectando: 'conectando…', ativar: 'precisa ativar', ouvindo: 'ouvindo', pensando: 'pensando', falando: 'falando', pausa: 'em pausa' })[voz.estado], painel: painelAmiguinho },
  { ic: '💡', nome: 'Casa inteligente', sub: () => tuya.configurada() ? 'Tuya configurada' : 'Tuya / Smart Life', painel: painelTuya },
  { ic: '🎵', nome: 'Spotify', sub: () => musica.temSpotify() ? 'instalado ✓' : 'não instalado', painel: painelMusica },
  { ic: '🧠', nome: 'Memória', sub: () => memoria.pessoas().length + ' pessoas, ' + memoria.lugares().length + ' lugares', painel: painelMemoria },
  { ic: '🙂', nome: 'Jeito dele', sub: 'vontades, seguir, câmera', painel: painelJeito },
  { ic: '📶', nome: 'Wi-Fi do tanque', sub: () => tanque.online ? 'placa em ' + tanque.host : 'procurando a placa…', painel: painelWifi },
  { ic: '📱', nome: 'Outro celular', sub: () => agora('webEndereco') || 'sem Wi-Fi', painel: painelOutro },
  { ic: '📋', nome: 'Registro', sub: 'versão ' + VERSAO, painel: painelRegistro },
];

function painelOutro(p) {
  const end = agora('webEndereco');
  p.append(grupo('Babá e controle por outro celular ou PC',
    h('p', { textContent: end ? 'No outro celular ou PC, ligado no mesmo Wi-Fi, abra:' : 'Este celular não está num Wi-Fi agora.' }),
    end ? h('p', { className: 'cal-medida', textContent: end }) : null,
    h('small', { textContent: 'Lá tem a câmera ao vivo, a babá eletrônica, as musiquinhas, ensinar a falar, falar pelo amiguinho, comandos e avisos com alarme.' }),
    end ? linha(bt('Copiar endereço', () => agora('copia', { texto: end }))) : null),
    grupo('Babá', h('small', { textContent: 'Distância mínima: ' + cfg.babaDist + ' cm. Muda pela página ou pela voz ("fica a 2 metros dela").' }),
      troca('Chegar mais perto quando ela ficar longe', 'babaAproxima'), troca('Conversar com ela de vez em quando', 'babaConversa')));
}

function painelAmiguinho(p) {
  const st = h('p', { className: 'cal-medida' });
  repete(() => { st.textContent = voz.estado + (voz.erro ? ' — ' + voz.erro : ''); }, 500);
  const ota = h('input', { type: 'text', value: cfg.ota });
  p.append(grupo('Conexão', st, linha(bt('Conectar', () => voz.liga(), 'forte'), bt('Desconectar', () => voz.desliga()))),
    grupo('Conversa', troca('Continuar ouvindo depois de responder', 'conversaSempre'), troca('Voz tocada pelo Android (mais lisa)', 'vozNativa'), troca('Cancelar eco do microfone', 'eco'), troca('Dá para interromper enquanto ele fala', 'interromper'), troca('Bipe de "pode falar"', 'bipe')),
    grupo('Servidor (avançado)', linha(ota, bt('Salvar', () => { cfg.ota = ota.value.trim(); salvaCfg(); voz.desliga(); voz.liga(); }))),
    grupo('Identidade', ...painelId()));
}
function painelId() {
  const ids = () => JSON.parse(agora('ids') || '{}');
  const mostra = h('p', { className: 'cal-medida', style: 'white-space:pre-line' }), aviso = h('small', {});
  const atual = () => { const i = ids(); mostra.textContent = 'ID: ' + i.mac + '\nCliente: ' + i.uuid; };
  atual();
  const cola = h('input', { type: 'text', placeholder: 'Colar ID guardado (ID e cliente)' });
  return [mostra,
    linha(bt('Copiar ID', () => { const i = ids(); agora('copia', { texto: i.mac + ' ' + i.uuid }); aviso.textContent = 'Copiado. Guarde num lugar seguro.'; })),
    cola,
    linha(bt('Usar este ID', () => {
      const [mac, uuid] = cola.value.trim().split(/\s+/);
      if (!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac || '') || !uuid || uuid.length < 8) { aviso.textContent = 'Cole o ID e o cliente juntos, do jeito que o Copiar ID guardou.'; return; }
      agora('usaId', { mac: mac.toLowerCase(), uuid: uuid || '' }); agora('guarda', { k: 'conexao', v: '{}' }); localStorage.removeItem('conexao'); location.reload();
    }), bt('Gerar ID novo', () => {
      if (aviso.dataset.confirma !== '1') { aviso.dataset.confirma = '1'; aviso.textContent = 'Tem certeza? Vai precisar ativar de novo no xiaozhi.me. Toque de novo para confirmar.'; return; }
      agora('novoId'); agora('guarda', { k: 'conexao', v: '{}' }); localStorage.removeItem('conexao'); location.reload();
    }, 'perigo')),
    aviso];
}

function painelTuya(p) {
  const id = h('input', { type: 'text', placeholder: 'Access ID' }), seg = h('input', { type: 'password', placeholder: 'Access Secret' });
  const reg = h('select', {}, ...['america', 'europa', 'india', 'china'].map(r => h('option', { value: r, textContent: r[0].toUpperCase() + r.slice(1) })));
  const st = h('p', { className: 'cal-medida' });
  p.append(grupo('Como conseguir os códigos',
    h('small', { textContent: '1) Crie um projeto em iot.tuya.com (Cloud > Development). 2) Em “Devices > Link App Account”, ligue sua conta do Smart Life pelo QR code. 3) Copie o Access ID e o Access Secret da página do projeto.' })),
    grupo('Códigos', linha(id), linha(seg), linha(h('span', { textContent: 'Região do data center' }), reg),
      linha(bt('Salvar e testar', async () => {
        tuya.configura(id.value, seg.value, reg.value); st.textContent = 'testando…';
        try { const l = await tuya.lista(); st.textContent = 'Funcionou! ' + l.length + ' aparelhos: ' + l.map(d => d.nome).join(', '); }
        catch (e) { st.textContent = String(e.message || e); }
      }, 'forte'), bt('Esquecer', () => { tuya.esquece(); st.textContent = 'esquecido'; }, 'perigo')), st));
}

function painelMemoria(p) {
  const pessoas = h('div', { className: 'lista' });
  const atualiza = () => pessoas.replaceChildren(...memoria.pessoas().map(x => h('div', { className: 'item' },
    h('span', { textContent: x.nome + (x.rostos.length ? ' · rosto ✓' : '') + (x.fatos.length ? ' · ' + x.fatos.length + ' coisas' : '') }),
    bt('Esquecer', () => { memoria.esquecePessoa(x.nome); atualiza(); }, 'perigo'))));
  atualiza();
  const arq = h('input', { type: 'file', accept: '.json,application/json', className: 'oculto', onchange: async () => {
    try { const r = memoria.restaura(await arq.files[0].text()); alerta.textContent = 'Memória recuperada: ' + r.pessoas + ' pessoas, ' + r.lugares + ' lugares.'; atualiza(); }
    catch (e) { alerta.textContent = String(e.message || e); }
  } });
  const alerta = h('p', { className: 'cal-medida' });
  p.append(grupo('Pessoas que ele conhece', pessoas, h('small', { textContent: 'Para ensinar um rosto, diga: “aprenda meu rosto, eu sou a Ana”.' })),
    grupo('Cópia de segurança', h('small', { textContent: 'A memória é copiada sozinha para Downloads/Amiguinho/memoria_amiguinho.json. Se reinstalar o app, recupere daqui.' }),
      linha(bt('Recuperar de um arquivo', () => arq.click(), 'forte'), bt('Copiar agora', () => { alerta.textContent = 'Copiado para ' + (agora('memoriaGuarda', { json: memoria.copia() }) || '(não deu)'); })), arq, alerta));
}

function painelJeito(p) {
  const sel = h('select', { onchange: () => { cfg.jeito = sel.value; salvaCfg(); } }, ...Object.entries(JEITOS).map(([k, n]) => h('option', { value: k, textContent: n, selected: jeito() === k })));
  p.append(grupo('Personalidade', linha(h('span', { textContent: 'Jeito de falar' }), sel), h('small', { textContent: 'Temperamental: marrento, competitivo e irônico. Fofinho: carinhoso, como antes. Vale para as brincadeiras, a busca e os comentários que ele faz sozinho.' })),
    grupo('Sozinho', troca('Faz coisas sozinho quando está à toa', 'vontades'), troca('Comenta o que vê de vez em quando', 'falaSozinho'), troca('Mexidinhas de vez em quando (tiques)', 'tiques'),
      linha(bt('Ver um tique agora', () => { fecha(); setTimeout(() => tique(), 600); }))),
    grupo('Sentir o corpo (sensor do celular)', troca('Reage a batida, sacudida, queda, empurrão e tombo', 'reageSentidos'), deslizante('Sensibilidade (1 pouca, 3 muita)', 'sensSentidos', 1, 3, ''), troca('Reage a um toquinho quando está parado', 'reageToque')),
    grupo('Seguir', deslizante('Distância da pessoa', 'distSeguir', 30, 150, ' cm'), deslizante('Velocidade', 'velSeguir', 30, 100, '%')),
    grupo('Câmera', troca('A imagem vem espelhada (se ele vira para o lado errado ao seguir)', 'camEspelho')));
}

function painelWifi(p) {
  const st = h('p', { className: 'cal-medida' }), redes = h('select', {}), senha = h('input', { type: 'password', placeholder: 'senha da rede de casa' });
  const atualiza = async () => {
    const w = await tq.wifi();
    if (!w) { st.textContent = 'tanque não encontrado'; return; }
    st.textContent = w.conectado ? 'Na rede ' + w.casa + ' (' + w.ip + ')' : w.casa ? 'Tentando a rede ' + w.casa + '…' : 'Só no Wi-Fi “Tanque”';
    if (w.redes && w.redes.length) redes.replaceChildren(...w.redes.map(r => h('option', { value: r.ssid, textContent: r.ssid + ' (' + r.sinal + ' dBm)' })));
  };
  p.append(grupo('Placa', st, h('small', { textContent: 'O celular fala com a placa pelo Wi-Fi “Tanque” (senha tanque123). Opcional: ligar a placa também na rede de casa.' })),
    grupo('Rede de casa', linha(redes, bt('Procurar', async () => { await tq.wifiProcura(); await espera(4000); atualiza(); })), linha(senha, bt('Conectar', async () => { await tq.wifiConecta(redes.value, senha.value); st.textContent = 'conectando…'; setTimeout(atualiza, 6000); }, 'forte'))));
  atualiza();
}

function painelRegistro(p) {
  const r = h('div', { className: 'registro' });
  repete(() => { r.textContent = registro.slice(-150).join('\n'); }, 1000);
  p.append(grupo('Sobre', h('small', { textContent: 'Amiguinho ' + VERSAO + ' · app ' + agora('versao') + ' · placa ' + (tanque.e.v || '—') + ' · redes: ' + agora('rede') })),
    grupo('Registro', r, bt('Copiar registro', () => agora('copia', { texto: registro.join('\n') }))));
}

export function inicia() {
  $('abreMenu').onclick = abre;
  $('voltaMenu').onclick = volta;
  for (const b of $('abas').children) b.onclick = () => mostraAba(b.dataset.aba);
}
