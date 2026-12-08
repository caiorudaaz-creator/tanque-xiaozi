// ============================================================================
// PAGINA DO TANQUE (http://192.168.4.1): controle simples, estado e Wi-Fi de casa.
// Fica num .h: o Arduino IDE nao pre-processa este arquivo.
// O app do amiguinho faz tudo isso e muito mais; esta pagina e para usar sem o app.
// ============================================================================
#pragma once
#include <Arduino.h>

const char PAGINA[] PROGMEM = R"PAG(<!doctype html><html lang="pt-br"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no"><title>Tanque Amiguinho</title>
<style>
:root{--bg:#0b1016;--c:#151c24;--l:#232c36;--t:#e6edf3;--m:#8b98a5;--a:#2dd4bf}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--t);font:16px system-ui,sans-serif;padding:14px;user-select:none}
h1{font-size:20px;margin:0 0 10px}.chips{display:flex;gap:6px;flex-wrap:wrap}.chip{background:var(--c);border:1px solid var(--l);border-radius:99px;padding:5px 11px;font-size:13px;color:var(--m)}
.chip b{color:var(--t)}#joy{width:240px;height:240px;border-radius:50%;background:var(--c);border:1px solid var(--l);margin:18px auto;position:relative;touch-action:none}
#bol{width:84px;height:84px;border-radius:50%;background:var(--a);position:absolute;left:78px;top:78px}
.g{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:8px}button,input{font:inherit;padding:12px;border-radius:12px;border:1px solid var(--l);background:var(--c);color:var(--t)}
button.p{background:#5b2328;border-color:#7f1d1d}input{width:100%;margin-top:6px}h2{font-size:15px;color:var(--m);margin:20px 0 6px}
</style></head><body>
<h1>Tanque Amiguinho</h1>
<div class="chips"><span class="chip">distância <b id="d">-</b></span><span class="chip">bateria <b id="b">-</b></span><span class="chip">giroscópio <b id="i">-</b></span><span class="chip">controle <b id="c">-</b></span></div>
<div id="joy"><div id="bol"></div></div>
<div class="g"><button onclick="g('/gira?graus=-90')">↺ 90°</button><button class="p" onclick="g('/para')">PARAR</button><button onclick="g('/gira?graus=90')">↻ 90°</button>
<button onclick="g('/rosto?pos=100')">rosto ↑</button><button onclick="g('/rosto?meio=1')">rosto meio</button><button onclick="g('/rosto?pos=0')">rosto ↓</button>
<button onclick="g('/manobra?nome=danca')">dancinha</button><button onclick="g('/gira?graus=360')">volta 360</button><button onclick="g('/manobra?nome=sacode')">sacode</button></div>
<h2>Wi-Fi de casa</h2><div id="w" class="chip">-</div>
<input id="s" placeholder="nome da rede"><input id="p" type="password" placeholder="senha"><div class="g" style="grid-template-columns:1fr 1fr"><button onclick="g('/wifi/conecta?s='+encodeURIComponent(s.value)+'&p='+encodeURIComponent(p.value))">Conectar</button><button onclick="g('/wifi/esquece')">Esquecer</button></div>
<script>
const g=u=>fetch(u).then(r=>r.json()).catch(()=>null);
let jx=0,jy=0,ativo=false;const J=document.getElementById('joy'),B=document.getElementById('bol');
function pos(e){const r=J.getBoundingClientRect(),t=e.touches?e.touches[0]:e;let x=(t.clientX-r.left-120)/90,y=(t.clientY-r.top-120)/90;const m=Math.hypot(x,y);if(m>1){x/=m;y/=m}jx=x;jy=-y;B.style.left=78+x*90+'px';B.style.top=78-jy*90+'px'}
J.addEventListener('pointerdown',e=>{ativo=true;J.setPointerCapture(e.pointerId);pos(e)});J.addEventListener('pointermove',e=>ativo&&pos(e));
J.addEventListener('pointerup',()=>{ativo=false;jx=jy=0;B.style.left=B.style.top='78px';g('/dirige?f=0&g=0')});
setInterval(()=>{if(ativo)g('/dirige?f='+Math.round(jy*100)+'&g='+Math.round(jx*100))},120);
setInterval(async()=>{const e=await g('/estado');if(!e)return;d.textContent=e.dok?e.d+' cm':'sem sensor';b.textContent=e.bat<0?'-':e.bat+'%';i.textContent=e.imu?'ok':e.imuAchado?'aprendendo':'não';c.textContent=e.ps3?'ligado':e.cam?'CAM ok':'-'},700);
setInterval(async()=>{const r=await g('/wifi');if(r)w.textContent=r.casa?(r.conectado?'conectado em '+r.casa+' ('+r.ip+')':'tentando '+r.casa):'não configurado'},3000);
</script></body></html>)PAG";
