// MUSICA: Spotify no celular (sem login no app: abre a busca e toca). Com musica tocando, o tanque danca na batida.
import { agora, aoEvento } from './ponte.js';
import { log, avisa, cfg, salvaCfg, simples } from './nucleo.js';
import * as tq from './tanque.js';
import { emocao } from './rosto.js';

let dancando = false, ultPasso = 0, lado = 1, pendente = '';
export const musica = {
  temSpotify: () => agora('spotify', { acao: 'tem' }) === 'sim',
  tocando: () => agora('spotify', { acao: 'tocando' }) === 'sim',
  toca(busca) {
    if (!this.temSpotify()) return 'o Spotify não está instalado neste celular';
    busca = busca || 'músicas infantis';
    // para tocar sem sair do rosto o Android pede duas liberacoes (uma vez so): acesso as notificacoes
    // (mandar no Spotify por tras) e sobrepor a outros apps (voltar para o rosto se o Spotify precisar abrir)
    const falta = !this.porTras() ? 'porTras' : !this.podeVoltar() ? 'voltar' : '';
    if (falta) {
      pendente = busca;
      setTimeout(() => falta === 'porTras' ? this.pedePorTras() : agora('spotify', { acao: 'pedeVoltar' }), 5000);
      log('spotify: falta liberar', falta);
      return falta === 'porTras'
        ? 'Para tocar sem sair da minha carinha, preciso de uma liberação, só uma vez: vou abrir a tela do Android, ative o Amiguinho e volte. Aí eu toco ' + busca + '.'
        : 'Falta uma liberação, só uma vez: vou abrir a tela, ative "sobrepor a outros apps" para o Amiguinho e volte. Aí eu toco ' + busca + '.';
    }
    agora('spotify', { acao: 'toca', busca });
    log('spotify: tocar', busca);
    setTimeout(() => log('spotify: tocou', agora('spotify', { acao: 'jeito' }) || '?'), 8000);
    return 'ok';
  },
  podeVoltar: () => agora('spotify', { acao: 'podeVoltar' }) !== 'nao',
  controla(acao) { agora('spotify', { acao }); return 'ok'; },
  volume(pct) { return +agora('volume', pct === undefined ? {} : { pct }) || 0; },
  danca(liga) {
    dancando = liga;
    if (liga) { if (agora('spotify', { acao: 'ritmo' }) !== 'ok') { dancando = false; return 'não consigo ouvir o ritmo neste celular'; } }
    else { agora('spotify', { acao: 'semRitmo' }); tq.para(); }
    avisa('musica:danca', liga);
    return 'ok';
  },
  get dancando() { return dancando; },
  porTras: () => agora('spotify', { acao: 'porTras' }) === 'sim',
  pedePorTras: () => agora('spotify', { acao: 'pedePorTras' }),
  /** caixa de som Bluetooth pelo nome ou apelido ("sala"); sem nome, a ultima usada */
  bluetooth(nome) {
    let l; try { l = JSON.parse(agora('btLista') || '{}'); } catch (e) { l = {}; }
    if (l.existe === false) return 'este celular não tem Bluetooth';
    const n = simples(nome || '').replace(/^(o |a |do |da |no |na )+/, '').replace(/^(som|caixa|caixinha)( de som)?( d[aoe])? ?/, '');
    const apelido = Object.keys(cfg.btApelidos).find(k => simples(k) === n || (n && (n.includes(simples(k)) || simples(k).includes(n))));
    const alvo = apelido ? cfg.btApelidos[apelido] : n || cfg.btUltima || ((l.pareados || []).length === 1 ? l.pareados[0].nome : '');
    if (!alvo) return 'qual caixa de som? Pareados: ' + ((l.pareados || []).map(d => d.nome).join(', ') || 'nenhum');
    const r = agora('btConecta', { nome: alvo });
    if (r === 'conectado') { cfg.btUltima = alvo; salvaCfg(); return 'conectei ' + (apelido ? 'o som ' + (/^(sala|cozinha|quarto|varanda|escritorio)/.test(simples(apelido)) ? 'da ' : 'de ') + apelido : alvo); }
    if (r === 'abri') return 'abri a tela do Bluetooth: toque em ' + alvo + ' (este Android não deixa eu conectar sozinho)';
    if (r === 'sem permissao') return 'preciso da permissão de dispositivos próximos: aceite no aviso e peça de novo';
    if (r === 'desligado') return 'o Bluetooth está desligado: abri a tela para ligar';
    if (r === 'nao achei') return 'não achei ' + alvo + ' nos pareados. Pareie uma vez nas configurações do Bluetooth';
    return 'não consegui conectar';
  },
};
// cada batida forte: um passinho para um lado (alternando), os olhos acompanham
aoEvento('batida', f => {
  if (!dancando || Date.now() - ultPasso < 350) return;
  ultPasso = Date.now(); lado = -lado;
  tq.dirige(0, lado * (35 + 40 * (+f || 0.5)));
  if (Math.random() < 0.2) emocao('feliz', 1500);
});

// voltou das liberacoes do Android: pede a proxima que falta ou toca a musica que estava esperando
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !pendente) return;
  setTimeout(() => {
    const b = pendente; pendente = '';
    const r = musica.toca(b);
    if (r !== 'ok') return import('./voz.js').then(m => m.voz.diz(r.replace(/^Para tocar sem sair da minha carinha, preciso de uma liberação, só uma vez/, 'Ainda falta a liberação'), { forca: true }));
    import('./voz.js').then(m => m.voz.diz('Obrigado! Agora vou tocar ' + b + '.', { forca: true }));
  }, 1200);
});
