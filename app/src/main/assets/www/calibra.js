// MODO DE CALIBRACAO: um assistente em sequencia (motores, cabeca, giroscopio). Tudo fica salvo na placa do tanque
// (memoria permanente) e o app le de volta para o amiguinho saber como agir (velocidades, giro, limites da cabeca).
(() => {
const C = window.calibra = { aberto: false, dados: null };
const esp = ms => new Promise(r => setTimeout(r, ms));
const $c = id => document.getElementById(id);
let ger = 0;

// ---- le a calibracao da placa e guarda no celular (o "cerebro" usa)
C.le = async () => {
  const c = await tankGet('/cfg').catch(() => null); if (!c || typeof c !== 'object') return C.dados;
  const i = await tankGet('/imu').catch(() => null);
  const d = C.dados = {
    t: Date.now(), vel: [c.vel0, c.vel1, c.vel2, c.vel3], pwmMin: [c.pwmMinE, c.pwmMinD], arranque: c.kickPct, trim: c.trim,
    inv: [c.invEsq, c.invDir], troca: c.trocaLados, giro360ms: c.t360, velGiro: c.velGiro, cab: { baixo: c.cabBaixo, cima: c.cabCima, meio: c.cabCentro }, calib: c.calib, distPara: c.distPara, distLento: c.distLento,
    imu: i && typeof i === 'object' ? { liga: i.liga, ok: i.ok, pronto: i.pronto, eixo: i.eixo, escala: i.esc, sinalOk: i.sok, chao: i.ref } : null,
  };
  cfg.calTanque = d; salvaCfg();
  if (d.vel[1] > 0 && !cfg.navCmSAprendido) cfg.navCmS = d.vel[1];   // o mapa ja comeca sabendo a velocidade real
  if (d.cab.baixo != null) { window.cabLimites = d.cab; }
  return d;
};
// o que o amiguinho (IA) sabe da propria calibracao
C.resumo = () => {
  const d = C.dados || cfg.calTanque; if (!d) return 'ainda não fui calibrado (Ajustes > Calibração).';
  const v = d.vel || [];
  const p = [];
  if (v[3] > 0) p.push('ando ' + v[0] + ' a ' + v[3] + ' cm/s (devagar a rápido)');
  if (d.pwmMin) p.push('força mínima das esteiras ' + d.pwmMin[0] + '%/' + d.pwmMin[1] + '%');
  if (d.giro360ms) p.push('uma volta sem giroscópio leva ' + (d.giro360ms / 1000).toFixed(1) + ' s');
  if (d.imu) p.push(d.imu.ok ? 'giroscópio online' + (d.imu.pronto ? ' e calibrado' : ' (aprendendo)') : d.imu.liga ? 'giroscópio ligado mas sem resposta' : 'sem giroscópio');
  if (d.cab) p.push('cabeça vai de ' + d.cab.baixo + ' a ' + d.cab.cima);
  if (d.distPara) p.push('paro a ' + d.distPara + ' cm de qualquer obstáculo');
  return 'Calibração: ' + p.join('; ') + '.';
};
setTimeout(() => { if (window.tankGet) C.le(); }, 6000);

// ---- espera a calibracao da placa terminar (o /st tambem mantem a placa viva durante a etapa)
async function esperaPlaca(g, max = 90000) {
  const ini = Date.now(); let j = null;
  await esp(600);
  while (g === ger && Date.now() - ini < max) {
    j = await tankGet('/st').catch(() => null);
    if (j && j.cm) msg2(j.cm);
    if (j && !j.ct) break;
    await esp(400);
  }
  return j ? j.cm || '' : 'o tanque não respondeu';
}
const msg2 = t => { const e = $c('calMsg'); if (e) e.textContent = t; };

// ---- tela
function tela(titulo, texto, botoes) {
  $c('calTit').textContent = titulo; $c('calTxt').textContent = texto; msg2('');
  const b = $c('calBot'); b.innerHTML = '';
  return new Promise(res => {
    for (const [rot, val, pr] of botoes) { const x = document.createElement('button'); x.textContent = rot; if (pr) x.className = 'pr'; x.onclick = () => res(val); b.appendChild(x); }
    const s = document.createElement('button'); s.textContent = 'Pular'; s.onclick = () => res('pular'); b.appendChild(s);
    const f = document.createElement('button'); f.textContent = 'Sair'; f.onclick = () => res('sair'); b.appendChild(f);
  });
}
function vivo() {   // leitura ao vivo do giroscopio e do sensor
  const e = $c('calVivo'); if (!e || !C.aberto) return;
  Promise.all([tankGet('/imu').catch(() => null), tankGet('/rs').catch(() => null)]).then(([i, r]) => {
    if (!C.aberto) return;
    const im = i && typeof i === 'object' ? (i.ok ? '🟢 giroscópio online · giro ' + (+i.yaw).toFixed(0) + '° · ' + (+i.gz).toFixed(0) + '°/s · inclinação ' + (+i.incl).toFixed(0) + '°' + (i.pronto ? '' : ' (aprendendo)') : i.liga ? '🔴 giroscópio sem resposta' : '⚪ giroscópio desligado') : '⚪ placa sem giroscópio';
    e.textContent = im + (r && r.d > 0 ? ' · distância ' + Math.round(r.d) + ' cm' : '');
  });
  setTimeout(vivo, 700);
}

// ---- passos
async function sentido(g, lado) {
  const nome = lado === 1 ? 'esquerda' : 'direita';
  for (;;) {
    const r = await tela('Motores: sentido da esteira ' + nome, 'Levante o tanque (esteiras no ar). Vou girar só a esteira ' + nome + ' por 1 segundo.', [['Testar', 'vai', 1]]);
    if (r !== 'vai') return r;
    await tankGet('/cal?a=sentido&b=' + lado); await esperaPlaca(g, 5000);
    const q = await tela('Motores: sentido da esteira ' + nome, 'Qual esteira girou e para que lado?', [['A ' + nome + ', para a frente', 'ok', 1], ['A ' + nome + ', para trás', 'inv'], ['Girou a outra esteira', 'troca'], ['Testar de novo', 'de novo']]);
    if (q === 'ok') return 'ok';
    if (q === 'inv') { const k = lado === 1 ? 'invEsq' : 'invDir', c = await tankGet('/cfg'); await tankGet('/set?k=' + k + '&v=' + (c[k] ? 0 : 1)); continue; }
    if (q === 'troca') { const c = await tankGet('/cfg'); await tankGet('/set?k=trocaLados&v=' + (c.trocaLados ? 0 : 1)); continue; }
    if (q !== 'de novo') return q;
  }
}
async function forca(g) {
  const r = await tela('Motores: força mínima', 'Ponha o tanque no chão, de frente para uma parede a 30–80 cm. Ele vai subir a força devagar até andar (cada esteira), e voltar.', [['Começar', 'vai', 1]]);
  if (r !== 'vai') return r;
  for (const l of [1, 2]) { await tankGet('/cal?a=forca&b=' + l); const m = await esperaPlaca(g); msg2(m); await esp(1500); if (g !== ger) return 'sair'; }
  return 'ok';
}
async function velocidade(g) {
  const r = await tela('Motores: velocidade de verdade', 'De frente para uma parede a 30–60 cm e com 2 m livres atrás. Ele anda de ré em 4 forças e mede os cm/s com o sensor.', [['Começar', 'vai', 1]]);
  if (r !== 'vai') return r;
  await tankGet('/cal?a=vel'); msg2(await esperaPlaca(g, 120000)); await esp(2500);
  return 'ok';
}
async function cabeca(g) {
  const c = await tankGet('/cfg').catch(() => null); if (!c) return 'sem tanque';
  for (const [k, nome] of [['cabBaixo', 'para BAIXO (o máximo sem bater)'], ['cabCima', 'para CIMA (o máximo sem forçar)'], ['cabCentro', 'olhando para a FRENTE']]) {
    let v = c[k];
    for (;;) {
      await tankGet('/set?k=' + k + '&v=' + v).catch(() => {});
      const r = await tela('Cabeça: ' + nome, 'Use os botões até a cabeça ficar ' + nome + '. Posição: ' + v, [['▼ desce', -3], ['▲ sobe', 3], ['▼▼', -10], ['▲▲', 10], ['É essa!', 'ok', 1]]);
      if (typeof r === 'number') { v = Math.max(0, Math.min(180, v + r)); continue; }
      if (r !== 'ok') return r;
      break;
    }
  }
  tankGet('/cab?v=50').catch(() => {});
  return 'ok';
}
async function giroscopio(g) {
  let r = await tela('Giroscópio: ligar e achar o chão', 'Ponha o tanque parado num piso reto. Vou ligar o giroscópio e gravar onde é o chão (3 segundos sem mexer).', [['Começar', 'vai', 1]]);
  if (r !== 'vai') return r;
  cfg.imuUsa = true; salvaCfg(); const cb = $c('iImu'); if (cb) cb.checked = true;
  await tankGet('/imu?liga=1').catch(() => {});
  let i = null; for (let k = 0; k < 15 && g === ger; k++) { await esp(1000); i = await tankGet('/imu').catch(() => null); if (i && i.ok) break; msg2('Procurando o sensor… ' + (k + 1)); }
  if (!i || !i.ok) { await tela('Giroscópio', 'Não achei o giroscópio. Confira os fios (SDA no D21, SCL no D22, 5V e GND). O resto funciona sem ele.', [['Continuar', 'ok', 1]]); return 'sem'; }
  await tankGet('/imu?zera=1'); for (let k = 0; k < 12 && g === ger; k++) { await esp(800); i = await tankGet('/imu').catch(() => null); if (i && i.ref) break; msg2('Gravando o chão… não mexa'); }
  // frente
  r = await tela('Giroscópio: para que lado é a frente', 'Ele vai andar um pouquinho para a frente (meio metro livre) e voltar. Pelo arranque eu descubro como o sensor está montado.', [['Testar', 'vai', 1]]);
  if (r === 'sair') return r;
  if (r === 'vai') { await tankGet('/imu?frente=1'); msg2(await esperaPlaca(g, 8000)); await esp(2000); }
  // giros 180 e 360: confere com o olho e corrige a escala
  for (const graus of [180, 360]) {
    for (;;) {
      r = await tela('Giroscópio: girar ' + graus + '°', 'Repare para onde ele está virado. Ele vai girar ' + graus + '° medindo pelo giroscópio.' + (graus === 360 ? ' Tem que parar virado para o mesmo lugar.' : ' Tem que parar de costas para onde estava.'), [['Girar', 'vai', 1]]);
      if (r !== 'vai') { if (r === 'sair') return r; break; }
      await tankGet('/gira?g=' + graus).catch(() => null);
      await esp(graus * 22 + 2500);
      const q = await tela('Giroscópio: girou ' + graus + '°?', 'Como ele parou?', [['Certinho', 'ok', 1], ['Passou uns 5°', 5], ['Passou uns 15°', 15], ['Passou uns 30°', 30], ['Faltou uns 5°', -5], ['Faltou uns 15°', -15], ['Faltou uns 30°', -30], ['Girou ao contrário', 'inv']]);
      if (q === 'ok') break;
      if (q === 'inv') { await tankGet('/imu?inv=1'); msg2('Inverti o lado do giro. Teste de novo.'); continue; }
      if (typeof q === 'number') {   // girou de verdade graus+q, mas o sensor achou que foi graus: o sensor mede de menos (ou de mais)
        const ii = await tankGet('/imu').catch(() => null), esc = ii && ii.esc ? +ii.esc : 1;
        const nova = Math.round(esc * graus / (graus + q) * 1000);
        await tankGet('/imu?esc=' + nova); msg2('Ajustei a medida do giro (' + (nova / 10).toFixed(1) + '%). Teste de novo.'); continue;
      }
      return q;
    }
  }
  return 'ok';
}
async function mediaSensor(g) {   // media de 10 leituras do sensor
  const l = []; for (let k = 0; k < 14 && g === ger; k++) { const j = await tankGet('/sonar').catch(() => null); if (j && j.s && j.d > 0 && j.d < 390) l.push(+j.d); await esp(150); }
  l.sort((a, b) => a - b); const m = l.slice(2, -2); return m.length ? m.reduce((a, b) => a + b, 0) / m.length : 0;
}
async function sensor(g) {
  let r = await tela('Sensor de distância', 'Vou acertar a medida do sensor. Use uma trena: ponha uma caixa ou parede a 30 cm da FRENTE do tanque.', [['Está a 30 cm', 'vai', 1]]);
  if (r !== 'vai') return r;
  await tankGet('/sonar?esc=1000&off=0');
  const m30 = await mediaSensor(g); msg2('Li ' + m30.toFixed(1) + ' cm');
  r = await tela('Sensor de distância', 'Li ' + m30.toFixed(1) + ' cm. Agora afaste para 100 cm.', [['Está a 100 cm', 'vai', 1]]);
  if (r !== 'vai') return r;
  const m100 = await mediaSensor(g);
  if (m30 > 5 && m100 > m30 + 30) {
    const esc = 70 / (m100 - m30), off = 30 - esc * m30;
    await tankGet('/sonar?esc=' + Math.round(esc * 1000) + '&off=' + Math.round(off));
    msg2('Li ' + m100.toFixed(1) + ' cm. Corrigi: escala ' + esc.toFixed(3) + ', ajuste ' + Math.round(off) + ' cm.');
  } else msg2('As leituras não fizeram sentido (' + m30.toFixed(0) + ' e ' + m100.toFixed(0) + ' cm). Deixei como estava.');
  await esp(1500);
  const c = await tankGet('/cfg').catch(() => ({}));
  r = await tela('Distância mínima de qualquer obstáculo', 'Quanto ele pode chegar perto de qualquer coisa antes de parar? Agora: ' + (c.distPara || '?') + ' cm.', [['10 cm', 10], ['15 cm', 15], ['20 cm', 20], ['25 cm', 25], ['30 cm', 30], ['40 cm', 40]]);
  if (typeof r === 'number') { await tankGet('/set?k=distPara&v=' + r); await tankGet('/set?k=distLento&v=' + Math.max(r + 30, c.distLento || 0)); cfg.distMin = Math.max(cfg.distMin || 0, r); salvaCfg(); return 'ok'; }
  return r;
}
async function giroSemSensor(g) {
  const r = await tela('Giro sem giroscópio (opcional)', 'Se um dia ficar sem o giroscópio, ele gira pelo tempo. Ponha um objeto a uns 40 cm na frente: ele gira até ver o objeto de novo (3 voltas).', [['Começar', 'vai', 1]]);
  if (r !== 'vai') return r;
  await tankGet('/cal?a=giro'); msg2(await esperaPlaca(g, 90000)); await esp(2000);
  return 'ok';
}

C.inicia = async () => {
  if (C.aberto) return;
  const g = ++ger; C.aberto = true; $c('calib').style.display = 'flex'; vivo();
  if (window.pararTudo) pararTudo('calibração', true, { semFala: true });
  if (window.comecaAtividade) comecaAtividade('calibrar');
  const passos = [['sentido esquerda', () => sentido(g, 1)], ['sentido direita', () => sentido(g, 2)], ['força mínima', () => forca(g)], ['velocidade', () => velocidade(g)], ['cabeça', () => cabeca(g)], ['sensor de distância', () => sensor(g)], ['giroscópio', () => giroscopio(g)], ['giro sem sensor', () => giroSemSensor(g)]];
  const feito = [];
  try {
    for (const [nome, f] of passos) {
      if (g !== ger) break;
      const r = await f(); feito.push(nome + ': ' + (r === 'ok' ? '✅' : r === 'pular' ? 'pulado' : r));
      if (r === 'sair') break;
    }
    await esp(1700);   // a placa grava sozinha 1,5 s depois da ultima mudanca
    await C.le();
    await tela('Calibração pronta', feito.join(' · ') + '\n\n' + C.resumo() + '\n\nFicou tudo salvo na placa do tanque.', [['Fechar', 'sair', 1]]);
  } catch (e) { msg2('Erro: ' + (e.message || e)); await esp(3000); }
  C.fecha();
};
C.fecha = () => {
  ger++; C.aberto = false; $c('calib').style.display = 'none';
  tankGet('/cal?a=parar').catch(() => {});
  if (window.atividade && atividade.nome === 'calibrar') encerraAtividade('calibração');
};
setTimeout(() => { const b = $c('calIni'); if (b) b.onclick = () => C.inicia(); }, 500);
})();
