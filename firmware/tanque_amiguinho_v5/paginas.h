// Paginas web do tanque (controle, rosto e Wi-Fi).
// Ficam neste arquivo .h para o Arduino IDE nao pre-processar as strings longas
// (no .ino ele as vezes quebrava com "unterminated raw string").
#pragma once
#include <Arduino.h>

const char PAGINA[] PROGMEM = R"HTML(<!doctype html><html lang="pt-br"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<meta name="theme-color" content="#0E1217"><title>Tanque Amiguinho</title>
<style>
:root{--bg:#0E1217;--c1:#161C23;--c2:#1E2730;--ln:#232C36;--ln2:#2A3440;--tx:#E6EDF3;--mu:#8B98A5;--mu2:#6B7885;--ac:#2DD4BF;--ac2:#99F6E4;--acbg:#10262A;--am:#F59E0B;--am2:#FBBF24;--rd:#EF4444;--rd2:#FCA5A5;--gr:#86EFAC}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;background:var(--bg);color:var(--tx);font-family:system-ui,-apple-system,"Segoe UI",Roboto,Inter,sans-serif;font-size:15px}
button{font:inherit;color:inherit;cursor:pointer;border:0}
h1{font-size:24px;margin:0;font-weight:700;letter-spacing:-.01em}h2{font-size:18px;margin:0}
p{margin:6px 0 0;color:var(--mu);line-height:1.45}
.vw{display:none}.vw.on{display:flex}
.pg{flex-direction:column;gap:16px;padding:18px 18px 28px;max-width:520px;margin:0 auto;min-height:100vh}
.card{background:var(--c1);border-radius:16px;padding:14px}
.row{display:flex;align-items:center;gap:10px}.sp{flex:1}
.bt{min-height:48px;border-radius:14px;padding:0 16px;background:var(--c1);border:1px solid var(--ln2);font-weight:600;display:flex;align-items:center;justify-content:center;gap:8px}
.bt.pri{background:var(--ac);color:#04201C;border:0}.bt.rd{background:#2A1416;color:var(--rd2);border:1px solid #4A1D21}
.bt.on{background:var(--acbg);border:1.5px solid var(--ac);color:var(--ac2)}
.bt:disabled,.chip:disabled{opacity:.4;cursor:default}
.ic{width:44px;height:44px;border-radius:12px;background:var(--c1);display:flex;align-items:center;justify-content:center;color:#C9D3DC;flex:none}
.lbl{font-size:12px;color:var(--mu);letter-spacing:.04em;text-transform:uppercase}
.big{font-size:28px;font-weight:700;font-variant-numeric:tabular-nums}
.ok{display:flex;align-items:center;gap:8px;background:#132A1E;color:var(--gr);border-radius:12px;padding:10px 12px;font-size:13px;font-weight:600}
.msg{background:#1F1A10;color:var(--am2);border-radius:12px;padding:10px 12px;font-size:13px;min-height:20px}
.msg:empty{display:none}
.bar{height:6px;background:var(--ln);border-radius:999px;overflow:hidden}.bar>div{height:100%;background:var(--ac)}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}.grid3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px}
.chip{min-height:40px;border-radius:12px;padding:0 12px;background:var(--c2);border:1px solid var(--ln2);color:#C9D3DC;font-weight:600;font-size:14px}
.chip.on{background:var(--acbg);border:1.5px solid var(--ac);color:var(--ac2)}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.tabs{display:flex;background:var(--c1);border-radius:12px;padding:4px;gap:4px}.tabs button{flex:1;min-height:40px;border-radius:9px;background:none;color:var(--mu);font-weight:600}
.tabs button.on{background:var(--ln2);color:var(--tx)}
/* campos */
.fl{padding:12px 0;border-bottom:1px solid var(--ln)}.fl:last-child{border-bottom:0}
.fh{display:flex;justify-content:space-between;align-items:baseline;gap:8px}.fh label{font-weight:600;font-size:14px}.fh b{color:var(--ac2);font-variant-numeric:tabular-nums;font-size:14px}
.sub{font-size:12px;color:var(--mu);margin-top:2px}
input[type=range]{width:100%;margin:10px 0 0;accent-color:var(--ac);height:28px}
.sw{width:50px;height:30px;border-radius:999px;background:#3A4552;display:flex;align-items:center;padding:3px;flex:none}
.sw span{width:24px;height:24px;border-radius:50%;background:#fff;transition:transform .15s}.sw[aria-checked=true]{background:var(--ac)}.sw[aria-checked=true] span{transform:translateX(20px)}
section.gr{background:var(--c1);border-radius:16px}
section.gr>button{width:100%;min-height:52px;display:flex;justify-content:space-between;align-items:center;padding:0 16px;background:none;font-weight:700;font-size:15px}
section.gr>div{padding:0 16px 8px}section.gr:not(.open)>div{display:none}
.srch{display:flex;align-items:center;gap:8px;background:var(--c1);border-radius:12px;padding:0 12px;color:var(--mu)}
.srch input{flex:1;background:none;border:0;color:var(--tx);font:inherit;min-height:46px;outline:none}
/* controle */
#ctl{flex-direction:column;height:100vh;height:100dvh;padding:10px 14px 12px;gap:10px;overflow:hidden;user-select:none;-webkit-user-select:none}
.top{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.net{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--gr);font-weight:600}.net.off{color:var(--rd2)}
.badge{background:var(--c2);border-radius:999px;padding:6px 12px;font-size:13px;font-weight:700;color:var(--ac2);white-space:nowrap}
.seg{display:flex;background:var(--c1);border-radius:12px;padding:3px;gap:3px}.seg button{min-height:38px;padding:0 12px;border-radius:9px;background:none;color:var(--mu);font-weight:700;font-size:13px}
.seg button.on{background:var(--acbg);color:var(--ac2);box-shadow:inset 0 0 0 1.5px var(--ac)}
#bParar{background:var(--rd);color:#fff;font-weight:800;min-height:44px;padding:0 20px;border-radius:12px;letter-spacing:.04em}
#bParar.on{background:var(--am);color:#1A1204}
.main{flex:1;display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:0}
.joyw{display:flex;flex-direction:column;align-items:center;gap:6px;flex:none}
.joyw .t{font-size:13px;font-weight:700}.joyw .s{font-size:12px;color:var(--mu)}
.joy{width:min(46vh,200px);height:min(46vh,200px);border-radius:50%;background:radial-gradient(circle,#1B232C 0,#141A20 70%);border:2px solid var(--ln);position:relative;touch-action:none}
.joy:before,.joy:after{content:"";position:absolute;background:var(--ln)}.joy:before{left:50%;top:12%;bottom:12%;width:1px}.joy:after{top:50%;left:12%;right:12%;height:1px}
.knob{position:absolute;left:31%;top:31%;width:38%;height:38%;border-radius:50%;background:var(--k);box-shadow:0 6px 18px rgba(0,0,0,.45);z-index:1;pointer-events:none}
.mid{flex:1;max-width:440px;display:flex;flex-direction:column;gap:8px;min-width:0}
.dist .bar{height:10px;display:flex;gap:3px;background:none}.dist .bar div{flex:1;border-radius:3px;background:var(--ln)}
.mini{display:flex;justify-content:space-between;font-size:12px;color:var(--mu);margin-top:8px;gap:8px}
.cmds{display:grid;grid-template-columns:repeat(6,1fr);gap:6px}
.cmds button{min-height:52px;border-radius:12px;background:var(--c1);border:1px solid var(--ln);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:12px;font-weight:600;color:#C9D3DC;padding:4px}
.cmds button:disabled{opacity:.4;cursor:default}
.cmds button.on{background:var(--acbg);border:1.5px solid var(--ac);color:var(--ac2)}
.cmds button.sf{border-color:#2B5A54}
.hint{font-size:11px;color:var(--mu2);text-align:center}
#aviso{font-size:13px;color:var(--am2);text-align:center;min-height:17px}
@media (orientation:portrait){#ctl{overflow:auto;height:auto;min-height:100vh}.main{flex-wrap:wrap;justify-content:space-around}.mid{order:-1;max-width:none;width:100%;flex:none}}
/* folhas */
.dim{position:fixed;inset:0;background:rgba(5,8,11,.65);display:none;z-index:5}.dim.on{display:block}
.sheet{position:fixed;left:50%;bottom:0;transform:translateX(-50%);width:min(760px,100%);max-height:92vh;overflow:auto;background:#121820;border-radius:20px 20px 0 0;padding:16px 18px 22px;display:none;z-index:6;flex-direction:column;gap:12px}
.sheet.on{display:flex}
.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}
.sec .lbl{margin-bottom:8px}
/* passos */
.stp{display:flex;align-items:center;gap:12px;background:var(--c1);border-radius:14px;padding:12px 14px;min-height:60px;text-align:left;width:100%}
.dot{width:28px;height:28px;border-radius:50%;border:2px solid var(--ln2);display:flex;align-items:center;justify-content:center;flex:none;font-size:13px;font-weight:700;color:var(--mu)}
.dot.ok{background:var(--ac);border-color:var(--ac);color:#04201C}
.kv{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--ln);font-size:14px;gap:10px}.kv:last-child{border:0}.kv span:first-child{color:var(--mu)}.kv span:last-child{font-weight:600;text-align:right}
.ev{font-size:13px;padding:7px 0;border-bottom:1px solid var(--ln);display:flex;gap:10px}.ev span{color:var(--mu);font-variant-numeric:tabular-nums;flex:none;width:92px}
.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.tiles div{background:var(--c1);border-radius:12px;padding:10px}.tiles b{display:block;font-size:20px;margin-top:2px}
.foot{margin-top:auto;display:flex;flex-direction:column;gap:10px}
</style></head><body>

<!-- ============ CONTROLE ============ -->
<div id="ctl" class="vw on">
 <div class="top">
  <div class="net" id="net"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r="1"/></svg><span>…</span></div>
  <span class="badge" id="modo">Manual</span>
  <button class="badge" id="bat" style="display:none;border:0" onclick="cmd('/bat?mostra=1')" aria-label="Mostrar bateria na matriz"></button>
  <div class="seg" id="cond" role="radiogroup" aria-label="Modo de condução"><button data-v="0">Eco</button><button data-v="1">Normal</button><button data-v="2">Drive</button></div>
  <div class="seg"><button id="bBebe" aria-pressed="false">Bebê</button></div>
  <div class="sp"></div>
  <button id="bParar">PARAR</button>
  <div class="sp"></div>
  <button class="ic" onclick="abre('sCmd')" aria-label="Mais comandos"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/></svg></button>
  <button class="ic" onclick="go('home')" aria-label="Calibração e ajustes"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></button>
 </div>
 <div class="main">
  <div class="joyw"><div class="t">Motores</div><div class="s" id="jmSub">Normal · até 60%</div><div class="joy" id="jm" style="--k:var(--ac)"><div class="knob"></div></div></div>
  <div class="mid">
   <div class="card dist">
    <div class="row" style="margin-bottom:8px"><span style="font-size:13px;color:var(--mu)">Obstáculo à frente</span><span class="sp"></span><b id="dTxt" style="font-size:18px">—</b></div>
    <div class="bar" id="dBar"><div></div><div></div><div></div><div></div><div></div></div>
    <div class="mini"><span id="pwmTxt">E 0% · D 0%</span><span id="srvTxt">Cabeça 90° · Antena 90°</span></div>
   </div>
   <div id="aviso"></div>
   <div class="cmds">
    <button class="sf" id="bBrincar" onclick="modo(S.m==6?0:6)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1"/><circle cx="15" cy="10" r="1"/><path d="M8 14.5a5 5 0 0 0 8 0"/></svg>Brincar</button>
    <button class="sf" id="bSiga"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></svg><span>Siga</span></button>
    <button class="sf" id="bFuja"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg><span>Fuja</span></button>
    <button onclick="man(1)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 20V9a5 5 0 0 1 10 0v4M14 10l3 3 3-3"/></svg>Meia-volta</button>
    <button onclick="man(2)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 12a8 8 0 1 1-3-6.2M20 4v5h-5"/></svg>Volta 360°</button>
    <button id="bTurbo"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>Turbo</button>
    <button onclick="abre('sCmd')"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/></svg>Rosto</button>
    <button id="bLuz"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z"/></svg>Lanterna</button>
    <button onclick="abreJk()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 11V6a1.5 1.5 0 0 1 3 0v4M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V12M16 11.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-5.2-3L5 14.5a1.5 1.5 0 0 1 2.4-1.7L9 14"/></svg>Jokenpô</button>
    <button onclick="man(4)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>Dancinha</button>
    <button onclick="cmd('/cen')"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="2"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/></svg>Centralizar</button>
   </div>
   <div class="hint">Segure Siga ou Fuja para ajustar · segure Lanterna para as cores</div>
  </div>
  <div class="joyw"><div class="t" id="jhT">Cabeça e antena</div><div class="s" id="jhS">↕ cabeça · ↔ antena</div><div class="joy" id="jh" style="--k:var(--am)"><div class="knob"></div></div></div>
 </div>
</div>

<div class="dim" id="dim" onclick="fecha()"></div>
<!-- Mais comandos -->
<div class="sheet" id="sCmd" role="dialog" aria-label="Mais comandos">
 <div class="row"><h2>Mais comandos</h2><span class="sp"></span><button class="ic" onclick="fecha()" aria-label="Fechar">✕</button></div>
 <div class="cols">
  <div class="sec"><div class="lbl">Modos</div><div class="chips" id="cModos"></div></div>
  <div class="sec"><div class="lbl">Condução</div><div class="chips" id="cCond"></div></div>
  <div class="sec"><div class="lbl">Manobras</div><div class="chips" id="cMan"></div></div>
  <div class="sec"><div class="lbl">Rosto</div><div id="cOnde"></div><div class="chips" id="cEmo"></div>
   <p style="font-size:12px">No celular da cabeça, abra <b>192.168.4.1/rosto</b> (mesma rede "Tanque").</p><p style="font-size:12px">A expressão escolhida dura 10 s; depois ele volta a reagir sozinho.</p></div>
  <div class="sec"><div class="lbl">Luzes da matriz</div><div id="cLuz"></div><div class="chips" id="cCor" style="margin-top:6px"></div></div>
  <div class="sec"><div class="lbl">Brincar</div><div class="chips"><button class="chip" onclick="cmd('/bat?mostra=1');fecha()">Mostrar bateria</button><button class="chip" onclick="fecha();abreJk()">Jokenpô</button><button class="chip" onclick="man(4)">Dancinha</button></div></div>
 </div>
 <p style="font-size:13px">Manobras usam o tempo da calibração de giro. <b>Eco</b>: partida suave. <b>Normal</b>: padrão. <b>Drive</b>: resposta rápida e Turbo liberado. O modo bebê trava em Eco e no máximo 45%.</p>
</div>
<!-- Siga / Fuja -->
<div class="sheet" id="sSF" role="dialog" aria-label="Ajustes do Siga e do Fuja">
 <div class="row"><div class="tabs" style="width:180px"><button id="tSiga" onclick="abreSF(2)">Siga</button><button id="tFuja" onclick="abreSF(5)">Fuja</button></div><span class="sp"></span>
  <button class="bt pri" id="sfIni">Iniciar</button><button class="ic" onclick="fecha()" aria-label="Fechar">✕</button></div>
 <p id="sfTxt" style="margin:0;font-size:13px"></p>
 <div class="cols" id="sfCampos"></div>
</div>

<!-- Jokenpo -->
<div class="sheet" id="sJk" role="dialog" aria-label="Jokenpô">
 <div class="row"><h2>Jokenpô</h2><span class="sp"></span><span id="jkPl" class="badge">Você 0 × 0 Tanque</span><button class="ic" onclick="fecha()" aria-label="Fechar">✕</button></div>
 <div class="tabs"><button id="jkM1" onclick="jkModo(1)">Eu escolho a jogada dele</button><button id="jkM2" onclick="jkModo(2)">Ele sorteia</button></div>
 <div class="card" style="text-align:center;padding:16px"><div class="big" id="jkTxt" style="font-size:24px">Escolha a jogada do tanque</div><div class="sub" id="jkSub" style="margin-top:6px"></div></div>
 <div id="jkIni"></div>
 <div id="jkRes" style="display:none"><div class="lbl" style="margin-bottom:8px">O que o outro jogador mostrou?</div><div class="grid3" id="jkResB"></div></div>
 <div class="cols" id="jkCfg"></div>
 <div class="grid2"><button class="bt" onclick="cmd('/jk?x=1')">Cancelar rodada</button><button class="bt" onclick="cmd('/jk?z=1')">Zerar placar</button></div>
</div>

<!-- ============ CALIBRACAO: INICIO ============ -->
<div id="home" class="vw pg">
 <div class="row"><button class="ic" onclick="go('ctl')" aria-label="Voltar">‹</button><h1>Calibração</h1></div>
 <p style="margin:0">7 etapas curtas. Cada etapa salva sozinha no tanque quando termina, e continua valendo ao religar.</p>
 <div class="card"><div class="row"><span class="lbl">Progresso</span><span class="sp"></span><b id="hPct">0 de 7</b></div><div class="bar" style="margin-top:8px"><div id="hBar" style="width:0"></div></div></div>
 <div id="hLista" style="display:flex;flex-direction:column;gap:8px"></div>
 <button class="bt pri" id="hGo" onclick="continua()">Começar</button>
 <div class="grid2"><button class="bt" onclick="go('adv')">Ajustes avançados</button><button class="bt" onclick="go('rel')">Relatório</button></div>
 <button class="bt" onclick="exporta()">Baixar ajustes que deram certo</button>
 <button class="bt" onclick="location.href='/wifi'">Wi-Fi de casa (internet)</button>
 <button class="bt" onclick="if(confirm('Marcar todas as etapas como não feitas?'))cmd('/cal?a=zera')">Refazer a calibração do zero</button>
</div>

<!-- 1 Sentido -->
<div id="w1" class="vw pg">
 <div class="hdr"></div>
 <div><h1>As esteiras giraram para frente?</h1><p>Cada esteira gira 1 segundo. Diga para onde foi: se foi para trás, o app inverte sozinho.</p></div>
 <div class="msg">Tanque suspenso, esteiras sem tocar em nada.</div>
 <div class="card" id="se1"></div>
 <div class="card" id="se2"></div>
 <div class="ok" id="seOk" style="display:none"></div>
 <div class="foot"><button class="bt pri" onclick="okEtapa(0,'w2')">Confirmar e salvar</button></div>
</div>

<!-- 2 Forca -->
<div id="w2" class="vw pg">
 <div class="hdr"></div>
 <div><h1>Força mínima automática</h1><p>No chão, de frente para uma parede a uns 50 cm. A força sobe devagar e o sensor percebe sozinho quando o tanque começa a se mexer (ele gira um pouco sobre uma esteira).</p></div>
 <div class="tabs"><button id="fT1" onclick="fLado(1)">Esquerda</button><button id="fT2" onclick="fLado(2)">Direita</button></div>
 <div class="card row" style="gap:18px">
  <div style="position:relative;width:150px;height:150px;flex:none">
   <svg width="150" height="150" viewBox="0 0 176 176"><circle cx="88" cy="88" r="76" fill="none" stroke="#232C36" stroke-width="14"/><circle id="fRing" cx="88" cy="88" r="76" fill="none" stroke="#2DD4BF" stroke-width="14" stroke-linecap="round" stroke-dasharray="477.5" stroke-dashoffset="477.5" transform="rotate(-90 88 88)"/></svg>
   <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center"><span class="big" id="fPct">0%</span><span id="fFase" style="font-size:12px;color:var(--mu)">pronto</span></div>
  </div>
  <div style="display:flex;flex-direction:column;gap:12px"><div><div class="lbl">Parede</div><b id="fDist">—</b></div><div><div class="lbl">Início</div><b id="fD0">—</b></div></div>
 </div>
 <div class="card"><div class="kv"><span>Esquerda: partir · manter</span><span id="fRE">—</span></div><div class="kv"><span>Direita: partir · manter</span><span id="fRD">—</span></div></div>
 <div class="msg" id="fMsg"></div>
 <button class="bt" id="fManual" onclick="fToque()" style="display:none"></button>
 <div class="foot"><div class="grid2"><button class="bt rd" onclick="cmd('/cal?a=parar')">Parar</button><button class="bt pri" id="fGo" onclick="cmd('/cal?a=forca&b='+FL)">Medir</button></div>
 <button class="bt" onclick="go('w3')">Próxima etapa</button></div>
</div>

<!-- 3 Velocidade -->
<div id="w3" class="vw pg">
 <div class="hdr"></div>
 <div><h1>Quanto ele anda</h1><p>De frente para uma parede, a uns 30 cm. Em cada força ele se afasta de ré e volta, e o sensor mede quantos cm anda por segundo.</p></div>
 <div class="grid3"><div class="card"><div class="lbl">Força</div><b id="vPct">—</b></div><div class="card"><div class="lbl">Parede</div><b id="vDist">—</b></div><div class="card"><div class="lbl">Indo</div><b id="vInd">parado</b></div></div>
 <div class="card"><div class="lbl" style="margin-bottom:8px">Velocidade (cm/s) por força</div><svg id="vGraf" width="100%" height="190" viewBox="0 0 350 190" role="img"></svg></div>
 <div class="msg">Deixe 1,5 m livres atrás do tanque. Ele para sozinho perto da parede.</div>
 <div class="msg" id="vMsg"></div>
 <div class="foot"><div class="grid2"><button class="bt rd" onclick="cmd('/cal?a=parar')">Parar</button><button class="bt pri" onclick="cmd('/cal?a=vel')">Medir</button></div>
 <button class="bt" onclick="go('w4')">Próxima etapa</button></div>
</div>

<!-- 4 Reto -->
<div id="w4" class="vw pg">
 <div class="hdr"></div>
 <div><h1>Ele andou reto?</h1><p>Ele anda 3 s para frente (proteção ligada). Toque para onde ele puxou e repita até sair reto.</p></div>
 <button class="bt pri" onclick="cmd('/reto?s=3')">Andar 3 s</button>
 <div class="grid3"><button class="bt" onclick="trimMais(2)">◀ Esquerda</button><button class="bt on" onclick="okEtapa(3,'w5')">Reto ✓</button><button class="bt" onclick="trimMais(-2)">Direita ▶</button></div>
 <div class="card"><div class="row"><span class="lbl">Ajuste fino</span><span class="sp"></span><b id="rTxt">0</b></div>
  <div style="position:relative;height:10px;background:var(--ln);border-radius:999px;margin:12px 0 6px"><div style="position:absolute;left:50%;top:-3px;width:2px;height:16px;background:var(--mu2)"></div><div id="rMk" style="position:absolute;top:-4px;width:18px;height:18px;border-radius:50%;background:var(--ac);left:calc(50% - 9px)"></div></div>
  <div class="mini" style="margin-top:4px"><span>esquerda mais fraca</span><span>direita mais fraca</span></div></div>
 <div class="ok">✓ Cada toque já fica salvo no tanque</div>
 <div class="foot"><button class="bt" onclick="go('w5')">Pular</button></div>
</div>

<!-- 5 Giro -->
<div id="w5" class="vw pg">
 <div class="hdr"></div>
 <div><h1>Giro automático</h1><p>Ponha uma caixa a uns 40 cm na frente. Ele gira 360° e para quando reencontra a caixa na mesma distância. Faz 3 vezes e usa a média (mais vezes se variar muito).</p></div>
 <div class="tabs"><button id="gP0" onclick="setK('piso',0)">Piso</button><button id="gP1" onclick="setK('piso',1)">Tapete</button></div>
 <div class="grid2"><div class="card"><div class="lbl">Caixa antes do giro</div><b id="gD0">—</b></div><div class="card"><div class="lbl">Sensor agora</div><b id="gDb">—</b><div class="sub" id="gFx"></div></div></div>
 <div class="card" id="gRuns"></div>
 <div class="msg" id="gMsg"></div>
 <div class="foot"><div class="grid2"><button class="bt rd" onclick="cmd('/cal?a=parar')">Parar</button><button class="bt pri" onclick="cmd('/cal?a=giro&piso='+(C.piso||0))">Começar</button></div>
 <button class="bt" onclick="go('w6')">Próxima etapa</button></div>
</div>

<!-- 6 Cabeca e antena -->
<div id="w6" class="vw pg">
 <div class="hdr"></div>
 <div><h1>Limites da cabeça</h1><p>Escolha o ponto, leve a cabeça até o limite sem encostar em nada e marque. No limite de baixo, confira se a matriz não tampa o sensor (a distância no controle não pode mudar). Se o servo zumbir ou tremer, volte 5°.</p></div>
 <div class="chips" id="cbAlvos"></div>
 <div class="card row"><div><div class="lbl">Ângulo agora</div><div class="big" id="cbAng">90°</div><div class="sub" id="cbQual"></div></div></div>
 <div class="grid2" style="grid-template-columns:repeat(4,1fr)"><button class="bt" onclick="cbMove(-5)">−5°</button><button class="bt" onclick="cbMove(-1)">−1°</button><button class="bt" onclick="cbMove(1)">+1°</button><button class="bt" onclick="cbMove(5)">+5°</button></div>
 <div class="card" id="cbVals"></div>
 <button class="bt pri" id="cbMarca" onclick="cbMarca()">Marcar</button>
 <div class="foot"><button class="bt" onclick="okEtapa(5,'w7')">Próxima etapa</button></div>
</div>

<!-- 7 Matriz -->
<div id="w7" class="vw pg">
 <div class="hdr"></div>
 <div><h1>Matriz de LEDs</h1><p>Olhando o tanque de frente, confira se o desenho aparece certo na cabeça. Cada ajuste já fica salvo.</p></div>
 <button class="bt pri" onclick="mtz(1)">Mostrar a seta de teste</button>
 <div class="card"><b>1. A seta verde aponta para cima?</b><p style="font-size:13px">Se não, gire até ela apontar para cima.</p><div id="mGira"></div></div>
 <div class="card"><b>2. O LED vermelho está no canto de cima, à esquerda?</b><p style="font-size:13px">Se estiver à direita, ligue o espelho.</p><div id="mEsp"></div></div>
 <div class="card"><b>3. A seta saiu inteira?</b><p style="font-size:13px">Se saiu embaralhada, ligue o zigue-zague. Para ver a ordem da ligação, acenda um por um.</p><div id="mZig"></div><button class="bt" style="width:100%;margin-top:8px" onclick="mtz(2)">Acender um por um</button></div>
 <div class="card"><div id="mBri"></div></div>
 <div class="grid2"><button class="bt" onclick="verRostos()">Ver todas as expressões</button><button class="bt" onclick="mtz(0);setK('ledModo',2)">Testar lanterna</button></div>
 <div class="foot"><button class="bt pri" onclick="mtz(0);setK('ledModo',0);okEtapa(6,'pronto')">Terminar calibração</button></div>
</div>

<!-- Pronto -->
<div id="pronto" class="vw pg">
 <div style="text-align:center;margin-top:20px"><div style="width:72px;height:72px;border-radius:50%;background:var(--acbg);color:var(--ac);display:inline-flex;align-items:center;justify-content:center;font-size:36px">✓</div>
 <h1 style="margin-top:12px">Tanque calibrado</h1><p>Tudo ficou salvo no próprio tanque e continua valendo quando ele for religado.</p></div>
 <div class="card" id="pRes"></div>
 <div class="foot"><button class="bt pri" onclick="go('ctl')">Ir dirigir</button><button class="bt" onclick="exporta()">Baixar ajustes (mande na conversa)</button><button class="bt" onclick="go('adv')">Ver ajustes avançados</button></div>
</div>

<!-- Avancado -->
<div id="adv" class="vw pg">
 <div class="row"><button class="ic" onclick="go('home')" aria-label="Voltar">‹</button><h1>Ajustes avançados</h1></div>
 <div class="ok">✓ Cada mudança é salva no tanque na hora</div>
 <div class="srch">⌕<input id="busca" placeholder="Buscar ajuste" oninput="busca(this.value)"></div>
 <div id="advG" style="display:flex;flex-direction:column;gap:10px"></div>
 <div class="card"><b>Ajustar a leitura da bateria</b><p style="font-size:13px">Meça a bateria com o multímetro e digite a tensão. O tanque corrige o divisor sozinho.</p>
  <div class="row" style="margin-top:8px"><input id="batReal" type="number" step="0.01" placeholder="ex.: 15,80" style="flex:1;min-height:46px;border-radius:12px;border:1px solid var(--ln2);background:var(--c2);color:var(--tx);padding:0 12px;font:inherit"><button class="bt pri" onclick="ajBat()">Ajustar</button></div><div class="sub" id="batLeit" style="margin-top:6px"></div></div>
 <div class="card"><b>Deu certo?</b><p style="font-size:13px">Baixe os ajustes atuais e mande o arquivo na conversa para virarem o padrão do código.</p><div class="grid2" style="margin-top:10px"><button class="bt pri" onclick="exporta()">Baixar ajustes</button><button class="bt" onclick="copiaAj()">Copiar ajustes</button></div></div>
 <button class="bt rd" onclick="padrao()">Voltar ao padrão</button>
</div>

<!-- Relatorio -->
<div id="rel" class="vw pg">
 <div class="row"><button class="ic" onclick="go('home')" aria-label="Voltar">‹</button><h1>Relatório</h1><span class="sp"></span><button class="bt" onclick="relCarrega()">Atualizar</button></div>
 <div class="tiles" id="rT"></div>
 <div class="card" id="rInfo"></div>
 <div class="card"><div class="lbl" style="margin-bottom:6px">Eventos (mais novo primeiro)</div><div id="rEv"></div></div>
 <div class="grid2"><button class="bt" onclick="copiaRel()">Copiar</button><button class="bt rd" onclick="fetch('/zera').then(relCarrega)">Zerar contadores</button></div>
</div>

<script>
const $=id=>document.getElementById(id);
let S={},C={},view='ctl',busy=0,last=0,J={x:0,y:0,hx:0,hy:0,t:0},jFim=0,REL=null;
const MODOS=['Manual','Explorar','Siga','Vai e volta','Radar','Fuja','Brincar','Manobra'];
const COND=['Eco','Normal','Drive'];
const NOME_ET=['Sentido dos motores','Força mínima','Quanto ele anda','Andar reto','Giro 360°','Limites da cabeça','Matriz de LEDs'];
const TELA_ET=['w1','w2','w3','w4','w5','w6','w7'];

// ---------- rede ----------
function fx(u){const c=new AbortController();const t=setTimeout(()=>c.abort(),1800);return fetch(u,{signal:c.signal}).finally(()=>clearTimeout(t))}
function get(u){busy=1;last=Date.now();return fx(u).then(r=>r.json()).then(st).catch(()=>net(0)).finally(()=>busy=0)}
function cmd(u){return fx(u).then(r=>r.json()).then(j=>{if('velMax' in j)cfg(j);else st(j)}).catch(()=>net(0))}
function setK(k,v){C[k]=v;bindAll(k);return cmd('/set?k='+k+'&v='+v).then(()=>{if(view=='w7'&&mtzAt&&k.startsWith('matriz'))fx('/mtz?t='+mtzAt).catch(()=>{})})}
function carregaCfg(){return fx('/cfg').then(r=>r.json()).then(cfg).catch(()=>{})}
function net(ok){const n=$('net');n.classList.toggle('off',!ok);n.lastChild.textContent=ok?'Conectado':'Sem sinal'}
const r=v=>Math.round(v*100);
setInterval(()=>{if(busy)return;const now=Date.now();const ativo=J.x||J.y||J.hx||J.hy||J.t;
 if(view=='ctl'&&(ativo||now<jFim)){if(now-last<70)return;if(ativo)jFim=now+300;get(`/j?x=${r(J.x)}&y=${r(J.y)}&hx=${r(J.hx)}&hy=${r(J.hy)}&t=${J.t}`)}
 else if(now-last>=250)get('/st')},30);

// ---------- joysticks (cada um segue o seu dedo) ----------
function joy(id,cb){const b=$(id),k=b.querySelector('.knob');let pid=null;
 const mv=e=>{const q=b.getBoundingClientRect(),R=q.width/2;let x=(e.clientX-q.left-R)/R,y=(e.clientY-q.top-R)/R;const m=Math.hypot(x,y);if(m>1){x/=m;y/=m}
  k.style.transform=`translate(${x*R*.62}px,${y*R*.62}px)`;const dz=v=>Math.abs(v)<.08?0:v;cb(dz(x),dz(-y))};
 b.addEventListener('pointerdown',e=>{if(pid!==null)return;pid=e.pointerId;b.setPointerCapture(pid);mv(e);e.preventDefault()});
 b.addEventListener('pointermove',e=>{if(e.pointerId===pid)mv(e)});
 const up=e=>{if(e.pointerId!==pid)return;pid=null;k.style.transform='';cb(0,0);jFim=Date.now()+300};
 b.addEventListener('pointerup',up);b.addEventListener('pointercancel',up)}
joy('jm',(x,y)=>{J.x=x;J.y=y});joy('jh',(x,y)=>{J.hx=x;J.hy=y});
document.addEventListener('contextmenu',e=>e.preventDefault());

// ---------- botoes do controle ----------
$('cond').querySelectorAll('button').forEach(b=>b.onclick=()=>setK('conducao',+b.dataset.v));
$('bBebe').onclick=()=>setK('modoBebe',C.modoBebe?0:1);
$('bParar').onclick=()=>cmd('/p?v='+(S.p?0:1));
const tb=$('bTurbo');tb.onpointerdown=e=>{J.t=1;tb.setPointerCapture(e.pointerId)};tb.onpointerup=tb.onpointercancel=()=>{J.t=0};
function man(i){cmd('/man?v='+i);fecha()}
const EMOS=[[-1,'Automático'],[0,'Normal'],[1,'Feliz'],[8,'Rindo'],[9,'Piscadinha'],[10,'Cansado'],[6,'Amor'],[3,'Surpresa'],[2,'Triste'],[4,'Bravo'],[5,'Sono'],[7,'Assustado']];
const JK=['','Pedra ✊','Papel ✋','Tesoura ✌️'];
let JKM=1;const MAO=(n,v,fn)=>`<button class="bt" style="min-height:76px;font-size:16px;flex-direction:column;gap:2px" onclick="${fn}(${v})"><span style="font-size:30px">${['','✊','✋','✌️'][v]}</span>${n}</button>`;
function jkModo(m){JKM=m;$('jkM1').classList.toggle('on',m==1);$('jkM2').classList.toggle('on',m==2);
 $('jkIni').innerHTML=m==1?`<div class="grid3">${MAO('Pedra',1,'jk')}${MAO('Papel',2,'jk')}${MAO('Tesoura',3,'jk')}</div>`:`<button class="bt pri" style="width:100%;min-height:60px" onclick="jk(0)">Começar · ele sorteia</button>`;
 if(!S.jk)$('jkTxt').textContent=m==1?'Escolha a jogada do tanque':'O tanque vai sortear';$('jkSub').textContent='Ele conta 3, 2, 1 balançando a cabeça e só mostra a jogada quando o sensor vê a mão do outro jogador a uns '+(C.jkMao||35)+' cm.'}
function abreJk(){fecha();if(!$('jkCfg').children.length){$('jkCfg').append(campo(['jkMao','Distância da mão',' cm',10,80,'o sensor precisa ver a mão mais perto que isso']),campo(['jkEspera','Esperar a mão até',' s',3,30,'depois mostra assim mesmo']));$('jkResB').innerHTML=MAO('Pedra',1,'jkR')+MAO('Papel',2,'jkR')+MAO('Tesoura',3,'jkR')}jkModo(JKM);abre('sJk')}
function jk(v){cmd('/jk?v='+v)}
function jkR(v){cmd('/jk?r='+v)}
function corFixa(r,g,b){setK('ledR',r).then(()=>setK('ledG',g)).then(()=>setK('ledB',b)).then(()=>{if(C.ledModo!=3&&C.ledModo!=5)setK('ledModo',3)})}
function modo(m){cmd('/m?v='+m)}
function segura(id,m){const b=$(id);let tm=null,longo=false;
 b.onpointerdown=e=>{longo=false;tm=setTimeout(()=>{longo=true;abreSF(m)},500)};
 b.onpointerup=()=>{clearTimeout(tm);if(!longo)modo(S.m==m?0:m)};b.onpointerleave=b.onpointercancel=()=>clearTimeout(tm)}
segura('bSiga',2);segura('bFuja',5);
let ledAntes=0;{const b=$('bLuz');let tm=null,longo=false;
 b.onpointerdown=()=>{longo=false;tm=setTimeout(()=>{longo=true;abre('sCmd')},500)};
 b.onpointerup=()=>{clearTimeout(tm);if(longo)return;if(C.ledModo==2)setK('ledModo',ledAntes==2?0:ledAntes);else{ledAntes=C.ledModo||0;setK('ledModo',2)}};
 b.onpointerleave=b.onpointercancel=()=>clearTimeout(tm)}

// ---------- folhas ----------
function abre(id){$('dim').classList.add('on');$(id).classList.add('on')}
function fecha(){document.querySelectorAll('.sheet,.dim').forEach(e=>e.classList.remove('on'))}
let sfModo=2;const SFC={};
function abreSF(m){sfModo=m;$('tSiga').classList.toggle('on',m==2);$('tFuja').classList.toggle('on',m==5);
 const c=$('sfCampos');if(!SFC[m]){const L=m==2?SIGA:FUJA,a=document.createElement('div'),b=document.createElement('div');
  L.forEach((f,i)=>(i<Math.ceil(L.length/2)?a:b).appendChild(campo(f)));SFC[m]=[a,b]}
 c.innerHTML='';c.append(...SFC[m]);
 $('sfTxt').textContent=m==2?'Trava no objeto mais perto dentro do alcance e segue. Se perder, para e procura girando de 15 em 15°: primeiro para o lado onde ele sumiu, depois o outro, depois 360°.':'Vigia parado. Se algo chegar mais perto que a distância mínima (3 médias seguidas), vira, foge, vira de volta e continua vigiando.';
 $('sfIni').onclick=()=>{modo(m);fecha()};abre('sSF')}
function montaCmd(){
 $('cModos').innerHTML=MODOS.slice(0,7).map((n,i)=>`<button class="chip" data-m="${i}" onclick="modo(${i});fecha()">${n}</button>`).join('');
 $('cCond').innerHTML=COND.map((n,i)=>`<button class="chip" data-c="${i}" onclick="setK('conducao',${i})">${n} <span data-cv="${i}"></span></button>`).join('')+`<button class="chip" id="cBebe" onclick="setK('modoBebe',C.modoBebe?0:1)">Modo bebê</button>`;
 $('cEmo').innerHTML=EMOS.map(e=>`<button class="chip" data-e="${e[0]}" onclick="cmd('/emo?v=${e[0]}')">${e[1]}</button>`).join('');
 $('cOnde').append(campo(['rostoOnde','Mostrar o rosto em','r',[[0,'Matriz'],[1,'Celular'],[2,'Os dois']]]));
 $('cLuz').append(campo(LUZ_MODO),campo(['ledBrilho','Brilho','%',2,30,'limitado para não puxar corrente demais']));
 $('cCor').innerHTML=[[45,212,191],[255,140,0],[255,0,0],[0,80,255],[160,0,255],[255,255,255],[255,60,160]].map(c=>`<button class="chip" aria-label="Cor" style="width:40px;background:rgb(${c})" onclick="corFixa(${c})"></button>`).join('');
 $('cMan').innerHTML=['Meia-volta ◀','Meia-volta ▶','Volta 360°','Zigue-zague','Dancinha'].map((n,i)=>`<button class="chip" onclick="man(${i})">${n}</button>`).join('')}


// ---------- campos de ajuste ----------
const LUZ_MODO=['ledModo','Mostrar na matriz','r',[[0,'Rosto'],[1,'Cor do modo'],[2,'Lanterna'],[3,'Cor fixa'],[4,'Arco-íris'],[5,'Respiração'],[6,'Apagada']]];
const SIGA=[['sigaDist','Distância para ficar',' cm',15,150],['sigaMin','Distância mínima',' cm',10,100,'nunca chega mais perto'],['sigaAlc','Alcance para travar no alvo',' cm',30,250],['sigaVel','Velocidade máxima','%',10,80],['sigaProc','Procurar se perder o alvo','b',0,1,'gira para o lado onde ele sumiu'],['sigaAng','Ângulo da procura','°',15,180,'depois tenta 360°'],['sigaBal','Balanço de rastreio','b',0,1,'vira um pouco para cada lado enquanto segue'],['sigaTempo','Tempo de procura',' s',2,30,'depois para e avisa'],['filtroN','Filtro do sensor',' leituras',3,9,'descarta a maior e a menor e faz a média']];
const FUJA=[['fujaMin','Distância mínima',' cm',15,150,'foge se algo chegar mais perto'],['fujaDist','Distância da fuga',' cm',10,250,'calculada pela velocidade medida'],['fujaModo','Como fugir','r',[[0,'Vira e anda'],[1,'Só ré']],0,'de ré ele não enxerga atrás'],['fujaVel','Velocidade da fuga','%',10,80],['fujaVigia','Virar de volta e vigiar','b',0,1,'olha de novo para o objeto e continua monitorando'],['fujaCaminho','Olhar o caminho na fuga','b',0,1,'para se algo aparecer na frente'],['fujaEspera','Espera antes de fugir de novo',' s',0,20],['filtroN','Filtro do sensor',' leituras',3,9,'descarta a maior e a menor e faz a média']];
const GRUPOS=[
['Segurança',[['modoBebe','Modo bebê','b',0,1,'Teto de 45%, sempre Eco e sem turbo'],['ecoMax','Eco: velocidade máxima','%',10,80],['normalMax','Normal: velocidade máxima','%',10,80],['driveMax','Drive: velocidade máxima','%',10,100,'nada passa de 80% fora do turbo'],['velRe','Ré máxima','%',10,100],['distPara','Distância de parada',' cm',10,100],['distLento','Distância para desacelerar',' cm',20,200]]],
['Motores',[['pwmMinE','Força mínima · esquerda','%',0,90],['pwmMinD','Força mínima · direita','%',0,90],['kickPct','Arranque','%',0,100,'empurrão curto para a esteira começar a girar'],['kickMs','Tempo do arranque',' ms',0,500],['rampaMs','Rampa de partida',' ms',100,3000,'Eco ×1,6 · Drive ×0,6'],['freioMs','Rampa de freio',' ms',50,1500],['pwmFreq','Frequência do PWM','r',[[50,'50 Hz'],[100,'100 Hz'],[200,'200 Hz'],[500,'500 Hz'],[1000,'1 kHz']]],['invEsq','Inverter esquerda','b',0,1],['invDir','Inverter direita','b',0,1],['trocaLados','Trocar os lados','b',0,1]]],
['Andar reto',[['trim','Ajuste fino','%',-30,30,'+ direita mais fraca · − esquerda mais fraca']]],
['Sensor e filtro',[['filtroN','Filtro do sensor',' leituras',3,9,'descarta a maior e a menor e faz a média']]],
['Velocidade × força',[['vel0','A 30% anda',' cm/s',0,120],['vel1','A 50% anda',' cm/s',0,120],['vel2','A 70% anda',' cm/s',0,150],['vel3','A 90% anda',' cm/s',0,200]]],
['Giro 180° e 360°',[['piso','Chão agora','r',[[0,'Piso'],[1,'Tapete']]],['g360p','360° no piso',' ms',0,8000,'0 = não calibrado'],['g360t','360° no tapete',' ms',0,8000],['aj180','Ajuste do 180°',' ms',-500,500,'somado à metade do 360°'],['velGiro','Força do giro','%',10,100],['giro180ms','Meia-volta sem calibração',' ms',300,4000]]],
['Cabeça e antena',[['cabBaixo','Cabeça · baixo','°',0,180],['cabCentro','Cabeça · centro','°',0,180],['cabCima','Cabeça · cima','°',0,180],['antEsq','Antena · esquerda','°',0,180],['antCentro','Antena · centro','°',0,180],['antDir','Antena · direita','°',0,180],['cabVel','Velocidade dos servos','°/s',10,250]]],
['Rosto e luzes',[['rostoOnde','Rosto em','r',[[0,'Matriz'],[1,'Celular'],[2,'Os dois']],0,'celular: abra 192.168.4.1/rosto no celular da cabeça'],['telaLiga','Rosto na telinha','b',0,1],LUZ_MODO,['ledBrilho','Intensidade da luz da matriz','%',2,30,'30% no máximo: 25 LEDs puxam até 1,5 A no 100%'],['rostoSono','Cochilar sem brincar',' s',0,255,'0 = nunca dorme'],['matrizGira','Girar o desenho da matriz','r',[[0,'0°'],[1,'90°'],[2,'180°'],[3,'270°']],0,'use se o rosto sair de lado no pan-tilt'],['matrizZigue','Matriz ligada em zigue-zague','b',0,1,'ligue se o desenho sair embaralhado'],['matrizEspelho','Espelhar a matriz','b',0,1]]],
['Bateria',[['batLiga','Medir a bateria','b',0,1,'ligue só depois de montar o divisor 100k/22k no D32'],['batCheia','Bateria cheia','dV',100,200,'4S: 16,8 V'],['batVazia','Bateria vazia','dV',90,160,'4S: 12,8 V (3,2 V por célula)'],['batFraca','Fica cansado abaixo de','%',5,60,'e anda no máximo a 35%']]],
['Jokenpô',[['jkMao','Distância da mão',' cm',10,80,'o sensor precisa ver a mão mais perto que isso'],['jkEspera','Esperar a mão até',' s',3,30,'depois mostra assim mesmo']]],
['Turbo',[['turboVel','Força do turbo','%',50,100,'só no Drive, nunca no modo bebê'],['turboSeg','Duração do turbo',' s',1,10]]],
['Modos automáticos',[['velAuto','Velocidade do Explorar e Vai e volta','%',10,80]]],
['Siga',SIGA],['Fuja',FUJA]];
const BIND={};let mexendo=0;
function bind(k,fn){(BIND[k]=BIND[k]||[]).push(fn)}
function bindAll(k){(BIND[k]||[]).forEach(f=>f(C[k]))}
function campo(f){const[k,l,u,a,b,sub]=f;const d=document.createElement('div');d.className='fl';d.dataset.s=(l+' '+(sub||'')).toLowerCase();
 const sb=sub?`<div class="sub">${sub}</div>`:'';
 if(u=='b'){d.innerHTML=`<div class="row"><div class="sp"><div style="font-weight:600;font-size:14px">${l}</div>${sb}</div><button class="sw" role="switch" aria-checked="false" aria-label="${l}"><span></span></button></div>`;
  const s=d.querySelector('.sw');s.onclick=()=>setK(k,C[k]?0:1);bind(k,v=>s.setAttribute('aria-checked',v?'true':'false'))}
 else if(u=='r'){d.innerHTML=`<div style="font-weight:600;font-size:14px;margin-bottom:8px">${l}</div><div class="chips">${a.map(o=>`<button class="chip" data-v="${o[0]}">${o[1]}</button>`).join('')}</div>${sb}`;
  const bs=d.querySelectorAll('.chip');bs.forEach(x=>x.onclick=()=>setK(k,+x.dataset.v));bind(k,v=>bs.forEach(x=>x.classList.toggle('on',+x.dataset.v==v)))}
 else{d.innerHTML=`<div class="fh"><label>${l}</label><b></b></div>${sb}<input type="range" min="${a}" max="${b}" aria-label="${l}">`;
  const i=d.querySelector('input'),o=d.querySelector('b');let tm=null;
  const fm=v=>u=='dV'?(v/10).toFixed(1).replace('.',',')+' V':v+u;
  i.oninput=()=>{o.textContent=fm(i.value);mexendo=Date.now();clearTimeout(tm);tm=setTimeout(()=>setK(k,i.value),250)};
  bind(k,v=>{if(v===undefined)return;o.textContent=fm(v);if(document.activeElement!==i||Date.now()-mexendo>1500)i.value=v})}
 bindAll(k);return d}
function montaAdv(){const g=$('advG');g.innerHTML='';GRUPOS.forEach((G,n)=>{const s=document.createElement('section');s.className='gr'+(n<2?' open':'');
 const h=document.createElement('button');h.innerHTML=`${G[0]}<span style="color:var(--mu)">▾</span>`;h.onclick=()=>s.classList.toggle('open');
 const c=document.createElement('div');G[1].forEach(f=>c.appendChild(campo(f)));s.append(h,c);g.appendChild(s)})}
function busca(q){q=q.trim().toLowerCase();document.querySelectorAll('#advG section').forEach(s=>{let n=0;s.querySelectorAll('.fl').forEach(f=>{const v=!q||f.dataset.s.includes(q)||s.firstChild.textContent.toLowerCase().includes(q);f.style.display=v?'':'none';if(v)n++});
 s.style.display=n?'':'none';if(q)s.classList.add('open')})}
function cfg(j){const pend=C[CB[cbAtual][0]]==null;C=j;Object.keys(BIND).forEach(bindAll);if(view=='w6'&&pend)cbSel(cbAtual);atualizaCfgUI()}
function ajBat(){const v=parseFloat(($('batReal').value||'').replace(',','.'));if(!(v>5&&v<30))return alert('Digite a tensão, ex.: 15,8');cmd('/bat?real='+Math.round(v*100))}
function exporta(){const a=document.createElement('a');a.href='/baixar';a.download='ajustes_tanque_v4.json';document.body.appendChild(a);a.click();a.remove()}
function copiaAj(){fx('/cfg').then(r=>r.text()).then(t=>{(navigator.clipboard&&isSecureContext?navigator.clipboard.writeText(t):Promise.reject()).then(()=>alert('Ajustes copiados! Cole na conversa.')).catch(()=>prompt('Copie os ajustes e cole na conversa:',t))})}
function padrao(){if(confirm('Voltar todos os ajustes ao padrão? A calibração vai precisar ser refeita.'))cmd('/padrao')}

// ---------- navegacao ----------
function go(v){view=v;fecha();document.querySelectorAll('.vw').forEach(e=>e.classList.toggle('on',e.id==v));scrollTo(0,0);
 if(v=='adv'&&!$('advG').children.length)montaAdv();if(v=='rel')relCarrega();if(v=='w6')cbSel(cbAtual);if(v!='ctl')carregaCfg();atualizaCfgUI()}
function okEtapa(b,prox){cmd('/cal?a=ok&b='+b).then(()=>go(prox))}
function continua(){const cb=S.cb||0;for(let i=0;i<7;i++)if(!(cb>>i&1))return go(TELA_ET[i]);go('pronto')}
document.querySelectorAll('.hdr').forEach((h,i)=>{h.className='row';h.innerHTML=`<button class="ic" onclick="go('home')" aria-label="Voltar">‹</button><div class="sp"><div class="lbl">Etapa ${i+1} de 7 · ${NOME_ET[i]}</div><div class="bar" style="margin-top:6px"><div style="width:${(i+1)/7*100}%"></div></div></div>`});

// ---------- etapa 1: sentido ----------
function montaSentido(){[1,2].forEach(l=>{const n=l==1?'esquerda':'direita',k=l==1?'invEsq':'invDir';
 $('se'+l).innerHTML=`<div class="row" style="margin-bottom:10px"><b>Esteira ${n}</b><span class="sp"></span><button class="bt" style="min-height:40px" onclick="cmd('/cal?a=sentido&b=${l}')">Girar 1 s</button></div>
 <div class="grid2"><button class="bt" onclick="sentido(${l},1)">▲ Frente</button><button class="bt" onclick="sentido(${l},0)">▼ Trás</button></div>`})}
function sentido(l,frente){const k=l==1?'invEsq':'invDir',n=l==1?'Esquerda':'Direita';const e=$('seOk');e.style.display='flex';
 if(frente){e.textContent='✓ '+n+' certa'}else{setK(k,C[k]?0:1);e.textContent='✓ '+n+' invertida automaticamente. Gire de novo para conferir.'}}
montaSentido();

// ---------- etapa 2: forca ----------
let FL=1;function fLado(l){FL=l;$('fT1').classList.toggle('on',l==1);$('fT2').classList.toggle('on',l==2);$('fGo').textContent='Medir '+(l==1?'esquerda':'direita')}fLado(1);
function fToque(){cmd('/cal?a='+(S.cf==1?'girou':'parou'))}

// ---------- etapa 3: grafico ----------
function grafico(){const v=[C.vel0,C.vel1,C.vel2,C.vel3].map(x=>x||0),P=[30,50,70,90],mx=Math.max(20,...v)*1.15,H=140;let s='';
 [.25,.5,.75].forEach(f=>{const y=10+H-f*H;s+=`<line x1="10" x2="340" y1="${y}" y2="${y}" stroke="#232C36"/>`});s+=`<line x1="10" x2="340" y1="${10+H}" y2="${10+H}" stroke="#3A4552"/>`;
 v.forEach((c,i)=>{const x=28+i*80,med=S.ct==3&&S.ci==i;if(c&&!med){const h=Math.max(4,c/mx*H),y=10+H-h;s+=`<path d="M${x} ${10+H}V${y+4}a4 4 0 0 1 4-4h40a4 4 0 0 1 4 4V${10+H}Z" fill="#2DD4BF"><title>${P[i]}%: ${c} cm/s</title></path><text x="${x+24}" y="${y-6}" text-anchor="middle" fill="#E6EDF3" font-size="13" font-weight="600">${c}</text>`}
 else s+=`<rect x="${x}" y="${10+H-34}" width="48" height="34" rx="4" fill="none" stroke="${med?'#2DD4BF':'#3A4552'}" stroke-dasharray="4 4"/><text x="${x+24}" y="${H-30}" text-anchor="middle" fill="${med?'#99F6E4':'#6B7885'}" font-size="12">${med?'medindo':'—'}</text>`;
 s+=`<text x="${x+24}" y="${H+30}" text-anchor="middle" fill="#8B98A5" font-size="12">${P[i]}%</text>`});$('vGraf').innerHTML=s}

// ---------- etapa 4: reto ----------
function trimMais(d){setK('trim',Math.max(-30,Math.min(30,(C.trim||0)+d)))}

// ---------- etapa 6: cabeca e antena ----------
const CB=[['cabBaixo','Cabeça · baixo','cab'],['cabCentro','Cabeça · centro','cab'],['cabCima','Cabeça · cima','cab'],['antEsq','Antena · esquerda','ant'],['antCentro','Antena · centro','ant'],['antDir','Antena · direita','ant']];
let cbAtual=2,cbG=90;
function cbSel(i){if(!C.antenaLiga&&i>2)i=2;cbAtual=i;cbG=C[CB[i][0]]??90;$('cbAlvos').innerHTML=CB.slice(0,C.antenaLiga?6:3).map((c,n)=>`<button class="chip${n==i?' on':''}" onclick="cbSel(${n})">${c[1]}</button>`).join('');cbMove(0)}
function cbMove(d){cbG=Math.max(0,Math.min(180,cbG+d));$('cbAng').textContent=cbG+'°';$('cbQual').textContent=CB[cbAtual][1];$('cbMarca').textContent=`Marcar ${cbG}° como ${CB[cbAtual][1].toLowerCase()}`;fx('/'+CB[cbAtual][2]+'?g='+cbG).catch(()=>{})}
function cbMarca(){setK(CB[cbAtual][0],cbG).then(cbVals)}
let mtzAt=0,verTm=null;
function mtz(t){mtzAt=t;clearInterval(verTm);fx('/mtz?t='+t).catch(()=>{})}
function verRostos(){mtz(0);if(C.ledModo!=0)setK('ledModo',0);let i=0;const L=[0,1,8,9,6,3,2,4,5,7];clearInterval(verTm);
 const f=()=>{if(i>=L.length){clearInterval(verTm);cmd('/emo?v=-1');return}cmd('/emo?v='+L[i++])};f();verTm=setInterval(f,1500)}
function montaMatriz(){$('mGira').append(campo(['matrizGira','Girar o desenho','r',[[0,'0°'],[1,'90°'],[2,'180°'],[3,'270°']]]));
 $('mEsp').append(campo(['matrizEspelho','Espelhar (esquerda ↔ direita)','b',0,1]));$('mZig').append(campo(['matrizZigue','Ligada em zigue-zague','b',0,1]));
 $('mBri').append(campo(['ledBrilho','Intensidade da luz','%',2,30,'30% no máximo para não puxar corrente demais']))}
function cbVals(){$('cbVals').innerHTML=CB.slice(0,C.antenaLiga?6:3).map(c=>`<div class="kv"><span>${c[1]}</span><span>${C[c[0]]??'—'}°</span></div>`).join('')}

// ---------- atualiza telas ----------
function atualizaCfgUI(){
 const cd=C.conducao??1,mx=[C.ecoMax,C.normalMax,C.driveMax][cd];
 $('cond').querySelectorAll('button').forEach(b=>b.classList.toggle('on',+b.dataset.v==cd));
 $('bBebe').classList.toggle('on',!!C.modoBebe);
 $('jmSub').textContent=(C.modoBebe?'Bebê · até '+Math.min(C.ecoMax,45):COND[cd]+' · até '+mx)+'%';
 document.querySelectorAll('[data-c]').forEach(b=>b.classList.toggle('on',+b.dataset.c==cd));
 document.querySelectorAll('[data-cv]').forEach(b=>b.textContent=[C.ecoMax,C.normalMax,C.driveMax][+b.dataset.cv]+'%');
 if($('cBebe'))$('cBebe').classList.toggle('on',!!C.modoBebe);
 $('bSiga').querySelector('span').textContent='Siga · '+(C.sigaDist??'');$('bFuja').querySelector('span').textContent='Fuja · '+(C.fujaMin??'');
 tb.disabled=!(cd==2&&!C.modoBebe);
 $('bLuz').classList.toggle('on',C.ledModo==2);
 $('jhT').textContent=C.antenaLiga?'Cabeça e antena':'Cabeça e olhos';$('jhS').textContent=C.antenaLiga?'↕ cabeça · ↔ antena':'↕ cabeça · ↔ olhos';
 // calibracao
 $('rTxt').textContent=!C.trim?'0 (reto)':(C.trim>0?'direita '+C.trim+'% mais fraca':'esquerda '+(-C.trim)+'% mais fraca');
 $('rMk').style.left=`calc(${50+(C.trim||0)/30*50}% - 9px)`;
 $('gP0').classList.toggle('on',!C.piso);$('gP1').classList.toggle('on',!!C.piso);
 if(view=='w3')grafico();if(view=='w6')cbVals();if(view=='pronto')pronto()}
function st(s){const ant=S.ct;S=s;net(1);
 if(ant&&!s.ct)carregaCfg();   // terminou uma etapa automatica: busca os valores salvos
 if(view=='ctl'){const d=s.s?s.d:null;$('dTxt').textContent=d==null?'sensor?':(d>=400?'livre':d+' cm');
  const segs=$('dBar').children,frac=d==null?0:Math.max(0,Math.min(1,1-(d-s.dp)/(Math.max(s.dl*2,120)-s.dp)));const n=Math.ceil(frac*5),cor=d!=null&&d<=s.dl?(d<=s.dp?'#EF4444':'#F59E0B'):'#2DD4BF';
  for(let i=0;i<5;i++)segs[i].style.background=i<n?cor:'#232C36';
  $('pwmTxt').textContent=`E ${Math.round(s.de/2.55)}% · D ${Math.round(s.dd/2.55)}%`;$('srvTxt').textContent=`Cabeça ${s.ca}°`+(C.antenaLiga?` · Antena ${s.an}°`:'');
  $('modo').textContent=MODOS[s.m]+(s.sub?' · '+s.sub:'')+(s.tb?' · TURBO':'');$('aviso').textContent=s.a||'';
  $('bParar').textContent=s.p?'LIBERAR':'PARAR';$('bParar').classList.toggle('on',!!s.p);
  $('bSiga').classList.toggle('on',s.m==2);$('bBrincar').classList.toggle('on',s.m==6);$('bFuja').classList.toggle('on',s.m==5);
  const bt=$('bat');bt.style.display=s.bp>=0?'':'none';if(s.bp>=0){bt.textContent=(s.bb2==2?'🪫 ':'🔋 ')+s.bp+'% · '+s.bv.toFixed(1).replace('.',',')+' V';bt.style.color=s.bb2?'#FCA5A5':'#86EFAC'}
  document.querySelectorAll('[data-m]').forEach(b=>b.classList.toggle('on',+b.dataset.m==s.m));
  document.querySelectorAll('[data-e]').forEach(b=>b.classList.toggle('on',+b.dataset.e==(s.ep??-1)));
  const jt=$('jkTxt'),js=$('jkSub');$('jkPl').textContent=`Você ${s.jv||0} × ${s.jt||0} Tanque`;
  $('jkRes').style.display=s.jk==2?'':'none';$('jkIni').style.display=s.jk?'none':'';
  if(s.jk==1){jt.textContent='3… 2… 1…';js.textContent=s.je?'O tanque vai jogar '+JK[s.je]+' (segredo!)':'O tanque está sorteando…'}
  else if(s.jk==4){jt.textContent='Mostre a mão! ✋';js.textContent=`Coloque a mão na frente do sensor, a menos de ${C.jkMao||35} cm. Sensor agora: ${s.db>=400?'livre':s.db+' cm'}`}
  else if(s.jk==2){jt.textContent='Tanque: '+JK[s.jr];js.textContent='Toque no que o outro jogador mostrou'}
  else if(s.jk==3){jt.textContent=!s.jj?'Tanque: '+JK[s.jr]:(s.jres==2?'Você ganhou! 🎉':s.jres==1?'O tanque ganhou!':'Empate!');js.textContent=s.jj?'Tanque: '+JK[s.jr]+' · você: '+JK[s.jj]:''}}
 if(view=='adv'){$('batLeit').textContent=s.bp>=0?`Leitura agora: ${s.bv.toFixed(2).replace('.',',')} V (${s.bp}%)`:'Medição desligada ou divisor sem sinal.'}
 if(view=='home'){const cb=s.cb||0;let n=0;$('hLista').innerHTML=NOME_ET.map((e,i)=>{const ok=cb>>i&1;n+=ok;return`<button class="stp" onclick="go('${TELA_ET[i]}')"><div class="dot${ok?' ok':''}">${ok?'✓':i+1}</div><div class="sp"><b>${e}</b><div class="sub">${ok?'feito e salvo':'a fazer'}</div></div><span style="color:var(--mu)">›</span></button>`}).join('');
  $('hPct').textContent=n+' de 7';$('hBar').style.width=n/7*100+'%';$('hGo').textContent=n==0?'Começar':(n==7?'Ver resumo':'Continuar')}
 if(view=='w2'){const at=s.ct==2,p=at?s.cp:0;$('fRing').setAttribute('stroke-dashoffset',477.5*(1-p/100));$('fPct').textContent=p+'%';
  $('fFase').textContent=at?(s.cf==0?'medindo a parede':s.cf==1?'subindo':'descendo'):'pronto';$('fDist').textContent=s.s?s.db+' cm':'sem sensor';$('fD0').textContent=at&&s.cd0?s.cd0+' cm':'—';
  $('fRE').textContent=s.pe?s.pe+'% · '+s.me+'%':(C.pwmMinE!=null?'mínima atual '+C.pwmMinE+'%':'—');$('fRD').textContent=s.pd?s.pd+'% · '+s.md+'%':(C.pwmMinD!=null?'mínima atual '+C.pwmMinD+'%':'—');
  $('fMsg').textContent=s.cm||'';const fm=$('fManual');fm.style.display=at&&s.cf>0?'':'none';fm.textContent=s.cf==1?'O sensor não percebeu? Toque quando ele andar':'Toque quando ele parar'}
 if(view=='w3'){const at=s.ct==3;$('vPct').textContent=at?[30,50,70,90][s.ci]+'%':'—';$('vDist').textContent=s.s?s.db+' cm':'sem sensor';
  $('vInd').textContent=at?['parado','de ré ↓','parado','voltando ↑'][s.cf]||'':'parado';$('vMsg').textContent=s.cm||'';grafico()}
 if(view=='w5'){const at=s.ct==4,cr=s.cr||[];$('gD0').textContent=at&&s.cd0?s.cd0+' cm':'—';$('gDb').textContent=s.s?(s.db>=400?'livre':s.db+' cm'):'sem sensor';
  $('gFx').textContent=at&&s.cd0?`aceita ${s.cd0-5} a ${+s.cd0+5} cm`:'';
  let h='';cr.forEach((t,i)=>h+=`<div class="kv"><span>Giro ${i+1}</span><span>${(t/1000).toFixed(2).replace('.',',')} s</span></div>`);
  if(at&&s.cf<2)h+=`<div class="kv"><span>Giro ${cr.length+1}</span><span style="color:var(--ac2)">${s.cf==0?'medindo a caixa…':'girando…'}</span></div>`;
  const t360=cr.length?cr.reduce((a,b)=>a+b)/cr.length:(C.piso?C.g360t:C.g360p);
  if(t360){const sp=cr.length>1?(Math.max(...cr)-Math.min(...cr)):0;h+=`<div class="kv"><span>Média 360°</span><span>${(t360/1000).toFixed(2).replace('.',',')} s${cr.length>1?` <small style="color:var(--mu)">±${(sp/2000).toFixed(2).replace('.',',')}</small>`:''}</span></div><div class="kv"><span>180° (metade + ajuste)</span><span>${((t360/2+(C.aj180||0))/1000).toFixed(2).replace('.',',')} s</span></div>`}
  $('gRuns').innerHTML=h||'<p style="margin:0">Ainda não calibrado neste chão.</p>';$('gMsg').textContent=s.cm||''}}
function pronto(){const R=(k,v)=>`<div class="kv"><span>${k}</span><span>${v}</span></div>`,f=t=>(t/1000).toFixed(2).replace('.',',')+' s',t=C.piso?C.g360t:C.g360p;
 $('pRes').innerHTML=R('Sentido',(C.invEsq?'esquerda invertida':'')+(C.invEsq&&C.invDir?' · ':'')+(C.invDir?'direita invertida':'')||'normal')+R('Força mínima',`esq. ${C.pwmMinE}% · dir. ${C.pwmMinD}%`)+R('Arranque',`${C.kickPct}% por ${C.kickMs} ms`)+R('Velocidade',C.vel1?`50% ≈ ${C.vel1} cm/s`:'não medida')
 +R('Andar reto',$('rTxt').textContent)+R('Giro',t?`180° ${f(t/2+(C.aj180||0))} · 360° ${f(t)}`:'não calibrado')+R('Cabeça',`${C.cabBaixo}° · ${C.cabCentro}° · ${C.cabCima}°`)+(C.antenaLiga?R('Antena',`${C.antEsq}° · ${C.antCentro}° · ${C.antDir}°`):'')+R('Matriz',`${['0°','90°','180°','270°'][C.matrizGira||0]}${C.matrizEspelho?' · espelhada':''}${C.matrizZigue?' · zigue-zague':''} · luz ${C.ledBrilho}%`)+R('Modo bebê',C.modoBebe?'ligado':'desligado')}

// ---------- relatorio ----------
function tempo(ms){const s=Math.round(ms/1000);return s<60?s+' s':s<3600?Math.floor(s/60)+' min '+s%60+' s':Math.floor(s/3600)+' h '+Math.floor(s%3600/60)+' min'}
function relCarrega(){fx('/rel').then(r=>r.json()).then(j=>{REL=j;const T=(k,v)=>`<div><span class="lbl">${k}</span><b>${v}</b></div>`;
 $('rT').innerHTML=T('Ligado há',tempo(j.up))+T('Andando',tempo(j.and))+T('Obstáculos',j.obst)+T('Sem sinal',j.morto)+T('Sensor falhou',j.sens)+T('Turbos',j.turbo)+T('Arranques',j.kick)+T('Mais perto',j.dmin+' cm')+T('Reinícios',j.boots);
 const R=(k,v)=>`<div class="kv"><span>${k}</span><span>${v}</span></div>`;
 $('rInfo').innerHTML=R('Último motivo de religar',j.rr)+R('Quedas de tensão',j.brown)+R('Leituras do sensor',j.leit)+R('Loop mais lento',j.loop+' ms')+R('Memória livre',j.heap+' bytes')+R('Comandos recebidos',j.cmd)+MODOS.map((m,i)=>R('Tempo em '+m,tempo(j.tm[i]||0))).join('');
 $('rEv').innerHTML=j.ev.map(e=>`<div class="ev"><span>${tempo(e[0])}</span>${e[1]}</div>`).join('')||'<p>Nenhum evento.</p>'}).catch(()=>{})}
function copiaRel(){if(!REL)return;const t=JSON.stringify(REL,null,1);(navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(()=>alert('Relatório copiado')).catch(()=>prompt('Copie o relatório:',t))}

montaCmd();montaMatriz();carregaCfg();if(location.hash.length>1)go(location.hash.slice(1));
</script></body></html>
)HTML";

const char PAGINA_ROSTO[] PROGMEM = R"HTML(<!doctype html><html lang="pt-br"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<meta name="theme-color" content="#000"><title>Rosto do Tanque</title>
<style>
html,body{margin:0;height:100%;background:#000;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none;font-family:system-ui,-apple-system,Roboto,sans-serif}
canvas{display:block;width:100vw;height:100vh;height:100dvh}
#ini{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#0E1217;color:#E6EDF3;text-align:center;padding:24px;z-index:3}
#ini h1{margin:0;font-size:26px}#ini p{margin:0;color:#8B98A5;max-width:440px;line-height:1.45}
#ini button{min-height:56px;padding:0 26px;border-radius:16px;border:0;background:#2DD4BF;color:#04201C;font:700 18px system-ui}
#ini label{display:flex;gap:10px;align-items:center;color:#C9D3DC}
#st{position:fixed;left:10px;bottom:8px;color:#3A4552;font-size:12px;z-index:2}
</style></head><body>
<canvas id="c"></canvas>
<div id="st"></div>
<div id="ini">
 <h1>Rosto do Tanque</h1>
 <p>Prenda o celular na cabeça do tanque, com a tela para a frente. Deixe o brilho alto e o desligamento da tela no máximo.</p>
 <label><input type="checkbox" id="oFala" checked> Falar (boca)</label>
 <label><input type="checkbox" id="oOuve"> Ouvir comandos de voz (experimental)</label>
 <button id="bIni">Começar</button>
 <p style="font-size:13px">Toque duas vezes no rosto para voltar a esta tela.</p>
</div>
<script>
const cv=document.getElementById('c'),g=cv.getContext('2d');let W=0,H=0;
function tam(){const r=devicePixelRatio||1;W=innerWidth;H=innerHeight;cv.width=W*r;cv.height=H*r;g.setTransform(r,0,0,r,0,0)}addEventListener('resize',tam);tam();
// expressoes: altura e largura dos olhos, palpebra de dentro (bravo), de fora (triste), de baixo (sorrindo), boca (sorriso, abertura), cor
const E=[
 {h:1,w:1,pi:0,pe:0,pb:0,s:2,a:0,c:[0,150,255]},      // 0 normal
 {h:1,w:1.05,pi:0,pe:0,pb:.55,s:5,a:3,c:[90,190,255]}, // 1 feliz
 {h:.85,w:.95,pi:0,pe:.5,pb:0,s:-4,a:0,c:[40,90,200]}, // 2 triste
 {h:1.3,w:.85,pi:0,pe:0,pb:0,s:0,a:7,c:[0,220,255]},   // 3 surpresa
 {h:.8,w:1.05,pi:.6,pe:0,pb:0,s:-3,a:1,c:[255,40,0]},  // 4 bravo
 {h:.15,w:1.05,pi:0,pe:0,pb:0,s:0,a:1.5,c:[110,70,200]},// 5 sono
 {h:1,w:1,pi:0,pe:0,pb:0,s:5,a:2,c:[255,60,160]},      // 6 amor
 {h:1.25,w:.8,pi:0,pe:.2,pb:0,s:-2,a:4,c:[200,220,255]},// 7 assustado
 {h:.9,w:1.1,pi:0,pe:0,pb:.75,s:6,a:8,c:[255,200,0]},  // 8 rindo
 {h:1,w:1.05,pi:0,pe:0,pb:.55,s:5,a:3,c:[90,190,255]}, // 9 piscadinha
 {h:.4,w:1.05,pi:0,pe:.35,pb:0,s:-1.5,a:1.5,c:[255,150,40]}]; // 10 cansado
let S={e:1,ox:0,ov:0,jk:0},R=Object.assign({},E[1]),cor=[90,190,255].slice(),ox=0,oy=0,pis=1,proxPis=performance.now()+2500,piIni=0,ult=performance.now(),cliques=0;
const sv=(a,b,dt,t)=>a+(b-a)*(1-Math.exp(-dt/t));
function rr(x,y,w,h,r){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath();g.fill()}
function cor$(a=1){return`rgba(${cor[0]|0},${cor[1]|0},${cor[2]|0},${a})`}
function tri(a,b,c,d,e,f){g.beginPath();g.moveTo(a,b);g.lineTo(c,d);g.lineTo(e,f);g.closePath();g.fill()}
function coracao(x,y,r){g.beginPath();g.arc(x-r*.5,y-r*.28,r*.55,0,7);g.arc(x+r*.5,y-r*.28,r*.55,0,7);g.fill();tri(x-r*1.02,y-r*.1,x+r*1.02,y-r*.1,x,y+r*.95)}
function texto(t,tam,c,y){g.fillStyle=c;g.font=`800 ${tam}px system-ui`;g.textAlign='center';g.textBaseline='middle';g.fillText(t,W/2,y??H/2)}
const JK=['','✊','✋','✌️'],JKN=['','Pedra','Papel','Tesoura'];
function quadro(agora){
 const dt=Math.min(.1,(agora-ult)/1000);ult=agora;const t=agora/1000;
 const al=E[S.e]||E[0],k=(S.e==3||S.e==7)?.06:.18;
 for(const p of['h','w','pi','pe','pb','s','a'])R[p]=sv(R[p],al[p],dt,k);
 for(let i=0;i<3;i++)cor[i]=sv(cor[i],al.c[i],dt,.25);
 ox=sv(ox,(S.ox||0),dt,.1);oy=sv(oy,(S.ov||0),dt,.12);
 if(agora>proxPis&&!piIni)piIni=agora;
 if(piIni){const d=agora-piIni;pis=d<80?1-d/80:d<200?(d-80)/120:1;if(d>=200){piIni=0;proxPis=agora+2000+Math.random()*4000}}
 g.fillStyle='#000';g.fillRect(0,0,W,H);
 const u=Math.min(W/160,H/80)*.95,cx0=W/2,cy0=H/2-u*8;   // mesmo desenho da telinha 160x80, ampliado
 // jokenpo e bateria tomam a tela
 if(S.bat>=0&&S.mb){const n=Math.max(1,Math.ceil(S.bat/20)),c=S.bat>50?'#22C55E':S.bat>20?'#FACC15':'#EF4444',bw=u*34,bh=u*50,x=W/2-bw/2,y=H/2-bh/2-u*8;
  g.fillStyle='#232C36';rr(x,y,bw,bh,u*6);rr(x+bw*.3,y-u*6,bw*.4,u*8,u*2);g.fillStyle=c;for(let i=0;i<n;i++)rr(x+u*4,y+bh-u*4-(i+1)*(bh-u*8)/5+u*2,bw-u*8,(bh-u*8)/5-u*3,u*2);
  texto(S.bat+'%',u*11,'#E6EDF3',y+bh+u*10);return}
 if(S.jk==1){texto(String(3-Math.min(2,Math.floor((Date.now()-jkT0)/700))),u*60,'#FBBF24');return}
 if(S.jk==4){if(Math.floor(t*2.5)%2)texto('?',u*60,'#FBBF24');texto('Mostre a mão!',u*10,'#E6EDF3',H-u*10);return}
 if(S.jk==2){texto(JK[S.jr]||'',u*50,'#fff',H/2-u*6);texto(JKN[S.jr]||'',u*12,'#E6EDF3',H-u*10);return}
 if(S.jk==3&&S.jj&&S.jres==0){texto('=',u*60,'#FBBF24');texto('Empate!',u*12,'#E6EDF3',H-u*10);return}
 g.fillStyle=cor$();
 const trem=S.e==7?1.2*Math.sin(t*45):0;
 for(const lado of[-1,1]){
  const cx=cx0+(lado*36+ox*18+trem)*u,cy=cy0+(oy*8+.6*Math.sin(t*1.3+lado))*u;
  let w=36*R.w*u,h=Math.max(3,30*R.h*pis)*u;
  if(S.e==6&&cor[0]>200){g.fillStyle=cor$();coracao(cx,cy,15*u*(1+.12*Math.sin(7*t)**2)*Math.max(pis,.2));continue}
  if(S.e==9&&lado>0)h=3*u;
  g.fillStyle=cor$();rr(cx-w/2,cy-h/2,w,h,Math.min(w,h)/3);
  const top=cy-h/2,li=cx-lado*w/2,le=cx+lado*w/2;g.fillStyle='#000';
  if(R.pi>.05)tri(li,top-1,le,top-1,li,top+h*R.pi);
  if(R.pe>.05)tri(li,top-1,le,top-1,le,top+h*R.pe);
  if(R.pb>.05){g.beginPath();g.arc(cx,cy+h/2+w*.55-h*R.pb,w*.62,0,7);g.fill()}
  if(h>12*u&&S.e!=4){g.fillStyle='#fff';g.beginPath();g.arc(cx+w*.22,cy-h*.2,3*u,0,7);g.fill()}
 }
 if(S.e==2){g.fillStyle='#78C8FF';g.beginPath();g.arc(cx0+(46+ox*18)*u,cy0+(16+(t*.6%1)*25)*u,2.2*u,0,7);g.fill()}
 if(S.e==5){g.fillStyle=cor$();g.font=`700 ${10*u}px system-ui`;g.fillText('z',cx0+60*u,cy0-(22+(t*4)%6)*u)}
 // boca
 g.fillStyle=cor$();const bx=cx0+ox*18*.4*u,by=cy0+(34+oy*8*.3)*u,larg=14+R.s*.6;let abre=R.a;if(S.e==10&&Math.floor(t)%7==0)abre=6;
 for(let i=-Math.floor(larg);i<=Math.floor(larg);i++){const q=i/larg,arc=Math.sqrt(Math.max(0,1-q*q)),yc=R.s*((1-q*q)-.5);const y0=yc-1-abre*.3*arc,y1=yc+1+abre*arc;g.fillRect(bx+i*u,by+y0*u,u+.5,(y1-y0+1)*u)}
}
function loop(a){quadro(a);requestAnimationFrame(loop)}requestAnimationFrame(loop);

// ---------- dados do tanque (nao conta como "homem-morto": so o controle mantem os modos automaticos) ----------
let jkT0=0,antes={},busy=0;
function le(){if(busy)return;busy=1;const c=new AbortController(),tm=setTimeout(()=>c.abort(),1500);
 fetch('/rs',{signal:c.signal}).then(r=>r.json()).then(j=>{eventos(antes,j);if(j.jk==1&&antes.jk!=1)jkT0=Date.now();antes=S=j;document.getElementById('st').textContent=''})
 .catch(()=>{document.getElementById('st').textContent='sem sinal do tanque'}).finally(()=>{clearTimeout(tm);busy=0})}
setInterval(le,120);

// ---------- boca: fala (voz do proprio celular, funciona sem internet) ----------
let fala=true,ultFala=0,voz=null;
function achaVoz(){const v=speechSynthesis.getVoices();voz=v.find(x=>/pt.BR/i.test(x.lang))||v.find(x=>/^pt/i.test(x.lang))||null}
if('speechSynthesis'in window){speechSynthesis.onvoiceschanged=achaVoz;achaVoz()}
function diz(t,forca){if(!fala||!('speechSynthesis'in window))return;const a=Date.now();if(!forca&&a-ultFala<3500)return;ultFala=a;
 speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(t);u.lang='pt-BR';if(voz)u.voice=voz;u.pitch=1.6;u.rate=1.05;speechSynthesis.speak(u)}
const FALA_EMO={6:'Eu gosto de você!',8:'Rá rá rá!',3:'Opa!',7:'Socorro!',5:'Que sono...',10:'Estou cansado. Preciso carregar.',2:'Não estou enxergando.',4:'Parei!'};
const FALA_MODO={6:'Vamos brincar!',2:'Vou te seguir!',5:'Não me pega!',1:'Vou explorar!'};
function eventos(a,b){
 if(b.jk!==a.jk){if(b.jk==1)return diz('Pedra, papel, tesoura!',1);if(b.jk==4)return diz('Mostre a mão!',1);if(b.jk==2)return diz('Eu joguei '+JKN[b.jr]+'!',1)}
 if(b.jk==3&&b.jj&&(a.jk!=3||!a.jj))return diz(b.jres==2?'Você ganhou! Parabéns!':b.jres==1?'Eu ganhei!':'Empate!',1);
 if(b.m!==a.m&&FALA_MODO[b.m])return diz(FALA_MODO[b.m],1);
 if(b.e!==a.e&&FALA_EMO[b.e]&&a.e!==undefined)diz(FALA_EMO[b.e]);
}

// ---------- ouvido: comandos de voz (precisa de um navegador que permita o microfone) ----------
const CMDS=[[/\bpar(a|e|ar)\b|\bchega\b/,'para'],[/jo\s?ken\s?p|pedra.*papel/,'jokenpo'],[/lanterna|luz/,'lanterna'],[/bateria/,'bateria'],[/bom dia|oi|ol[aá]/,'oi']];
function ouve(){const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!SR||!isSecureContext){document.getElementById('st').textContent='ouvir: este navegador não libera o microfone aqui (veja as instruções no app)';return}
 const r=new SR();r.lang='pt-BR';r.continuous=true;r.interimResults=false;
 r.onresult=e=>{const t=e.results[e.results.length-1][0].transcript.toLowerCase();for(const[re,c]of CMDS)if(re.test(t)){if(c=='oi')diz('Oi! Vamos brincar?',1);else fetch('/voz?c='+c);break}};
 r.onend=()=>setTimeout(()=>{try{r.start()}catch(e){}},400);r.onerror=()=>{};try{r.start()}catch(e){}}

document.getElementById('bIni').onclick=()=>{fala=document.getElementById('oFala').checked;document.getElementById('ini').style.display='none';
 if(document.documentElement.requestFullscreen)document.documentElement.requestFullscreen().catch(()=>{});
 try{screen.orientation.lock('landscape').catch(()=>{})}catch(e){}
 if(navigator.wakeLock)navigator.wakeLock.request('screen').catch(()=>{});
 diz('Oi! Eu sou o tanque amiguinho!',1);if(document.getElementById('oOuve').checked)ouve()};
cv.addEventListener('dblclick',()=>{document.getElementById('ini').style.display='flex'});
</script></body></html>
)HTML";

const char PAGINA_WIFI[] PROGMEM = R"HTML(<!doctype html><html lang="pt-br"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Wi-Fi do tanque</title>
<style>body{font-family:system-ui,sans-serif;background:#0b1220;color:#e5edf7;margin:0;padding:16px;max-width:520px}
h1{font-size:20px}.c{background:#152238;border-radius:12px;padding:12px;margin:10px 0}button,input{font-size:16px;border-radius:10px;border:0;padding:12px;width:100%;box-sizing:border-box;margin-top:8px}
button{background:#38bdf8;color:#04121f;font-weight:600}button.s{background:#24344f;color:#e5edf7}.r{display:flex;justify-content:space-between;padding:10px;border-radius:8px;background:#1c2c47;margin-top:6px}
.r.sel{outline:2px solid #38bdf8}small{opacity:.7}</style></head><body>
<h1>Wi-Fi de casa</h1><div class="c" id="st">...</div>
<div class="c"><button class="s" onclick="busca()">Procurar redes</button><div id="lista"></div>
<input id="s" placeholder="Nome da rede"><input id="p" type="password" placeholder="Senha"><button onclick="salva()">Conectar o tanque nesta rede</button>
<button class="s" onclick="if(confirm('Esquecer a rede de casa?'))fetch('/wifi/set?s=&p=').then(est)">Esquecer rede de casa</button></div>
<h1>Controle de PS3</h1><div class="c"><div id="ps">...</div><button class="s" id="psB" onclick="psTroca()">...</button>
<small>O controle chega pelo ESP32-CAM (fio no pino 16). Sem ele o tanque funciona normal.</small></div>
<p><small>A rede "Tanque" continua ligada. Depois de conectar, volte o celular para o Wi-Fi de casa: o app acha o tanque sozinho.</small></p>
<button class="s" onclick="location.href='/'">Voltar</button>
<script>const $=i=>document.getElementById(i);
function est(){fetch('/wifi/st').then(r=>r.json()).then(j=>{$('st').innerHTML=j.ok?'Conectado em <b>'+j.salvo+'</b><br>IP: <b>'+j.ip+'</b> (sinal '+j.rssi+' dBm)':(j.salvo?(j.tentando?'Conectando em <b>'+j.salvo+'</b>...':'Sem conexão com <b>'+j.salvo+'</b>'):'Nenhuma rede de casa guardada')})}
function busca(){$('lista').textContent='Procurando...';fetch('/wifi/scan?nova=1').then(()=>setTimeout(pega,2500))}
function pega(){fetch('/wifi/scan').then(r=>r.json()).then(j=>{if(j.busca)return setTimeout(pega,1000);$('lista').innerHTML='';j.redes.sort((a,b)=>b.r-a.r).forEach(n=>{const d=document.createElement('div');d.className='r';d.innerHTML='<span></span><small>'+(n.a?'🔒 ':'')+n.r+' dBm</small>';d.firstChild.textContent=n.s;d.onclick=()=>{$('s').value=n.s;document.querySelectorAll('.r').forEach(x=>x.classList.remove('sel'));d.classList.add('sel');$('p').focus()};$('lista').appendChild(d)})})}
function salva(){const s=$('s').value.trim();if(!s)return alert('Escolha a rede');fetch('/wifi/set?s='+encodeURIComponent(s)+'&p='+encodeURIComponent($('p').value)).then(()=>{$('st').textContent='Conectando...';setTimeout(est,6000)})}
function psVe(){fetch('/ps3').then(r=>r.json()).then(j=>{$('ps').innerHTML=!j.cam?'ESP32-CAM <b>não encontrado</b>':(j.ligado?'Controle <b>conectado</b>':'ESP32-CAM ok, aperte o PS do controle');$('psB').style.display='none'}).catch(()=>{$('ps').textContent='Este tanque não tem controle de PS3';$('psB').style.display='none'})}
est();psVe();setInterval(()=>{est();psVe()},4000)</script></body></html>)HTML";
