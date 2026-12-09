// PONTE com o Android (MainActivity/Ponte.java). No navegador do PC (testes), faz o mesmo com fetch/WebSocket.
const A = window.Android;
export const nativo = !!A;
let seq = 1;
const esperando = new Map();
const ouvintes = new Map();

window.ponte = {
  volta(id, status, texto) { const r = esperando.get(id); esperando.delete(id); if (r) r({ status, texto }); },
  evento(nome, dados) { for (const fn of ouvintes.get(nome) || []) try { fn(dados); } catch (e) { console.error(e); } },
};

/** pergunta com resposta na hora (texto) */
export function agora(nome, args) {
  if (A) return A.agora(nome, JSON.stringify(args || {}));
  return navegador.agora(nome, args || {});
}
/** pedido com resposta depois: Promise<{status, texto}> */
export function pede(nome, args) {
  const id = seq++;
  return new Promise(res => {
    esperando.set(id, res);
    if (A) A.pede(id, nome, JSON.stringify(args || {}));
    else navegador.pede(id, nome, args || {});
  });
}
export function aoEvento(nome, fn) {
  if (!ouvintes.has(nome)) ouvintes.set(nome, new Set());
  ouvintes.get(nome).add(fn);
}

// ------------------------------------------------------------------ no navegador (testes e PC)
const navegador = {
  ws: null,
  agora(nome, a) {
    switch (nome) {
      case 'ids': return localStorage.getItem('_ids') || (localStorage.setItem('_ids', JSON.stringify({ mac: '02:00:00:00:00:01', uuid: 'teste-' + Date.now() })), localStorage.getItem('_ids'));
      case 'guarda': return '';                 // o nucleo ja guarda no localStorage
      case 'guardado': return '';
      case 'wsAbre': {
        const w = this.ws = new WebSocket(a.url + (a.url.includes('?') ? '&' : '?') + 'cab=' + encodeURIComponent(JSON.stringify(a.cab || {})));
        w.binaryType = 'arraybuffer';
        w.onopen = () => w === this.ws && window.ponte.evento('ws:aberto', '');
        w.onmessage = m => {
          if (w !== this.ws) return;
          if (typeof m.data === 'string') window.ponte.evento('ws:texto', m.data);
          else window.ponte.evento('ws:audio', btoa(String.fromCharCode(...new Uint8Array(m.data))));
        };
        w.onclose = ev => w === this.ws && (this.ws = null, window.ponte.evento('ws:fechou', ev.code + ' ' + ev.reason));
        return 'ok';
      }
      case 'wsTexto': return this.ws && this.ws.readyState === 1 ? (this.ws.send(a.t), 'ok') : '';
      case 'wsAudio': {
        if (!this.ws || this.ws.readyState !== 1) return '';
        const s = atob(a.b64), b = new Uint8Array(s.length);
        for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
        this.ws.send(b); return 'ok';
      }
      case 'wsFecha': { const w = this.ws; this.ws = null; if (w) w.close(); return 'ok'; }
      case 'fala': (window.falasDoTeste = window.falasDoTeste || []).push(a.texto); return 'ok';
      case 'spotify': (window.spotifyDoTeste = window.spotifyDoTeste || []).push(a); return ['tem', 'porTras', 'podeVoltar'].includes(a.acao) ? 'sim' : a.acao === 'tocando' ? 'nao' : 'ok';
      case 'memoriaGuarda': localStorage.setItem('_copia', a.json); return 'navegador (teste)';
      case 'memoriaLe': return localStorage.getItem('_copia') || '';
      case 'rede': return '{"wifiTanque":true,"celular":false,"redes":"navegador"}';
      case 'volume': return '80';
      case 'versao': return 'navegador';
      default: return '';
    }
  },
  async pede(id, nome, a) {
    const volta = (st, t) => window.ponte.volta(id, st, t);
    try {
      if (nome === 'tanque') {
        const c = new AbortController(); const t = setTimeout(() => c.abort(), (a.espera || 2000) + 500);
        const r = await fetch(a.url, { signal: c.signal }); clearTimeout(t);
        return volta(r.status, await r.text());
      }
      if (nome === 'http') {
        const r = await fetch(a.url, { method: a.metodo || 'GET', headers: a.cab || {}, body: a.metodo && a.metodo !== 'GET' ? a.corpo : undefined });
        return volta(r.status, await r.text());
      }
      if (nome === 'acha') return volta(404, '');
      if (nome === 'foto') return volta(0, 'sem servidor de visão no navegador');
      volta(0, 'nao existe');
    } catch (e) { volta(0, String(e)); }
  },
};
