#!/usr/bin/env python3
"""Testes da placa v6 no tanque virtual. Uso: python3 teste_placa.py  (sobe e derruba o simulador sozinho)"""
import json, os, subprocess, sys, time, urllib.request, math

PORTA = 8091
AQUI = os.path.dirname(os.path.abspath(__file__))
SIM = os.path.join(AQUI, '..', 'tanque_virtual')
ok = falhas = 0

def get(c):
    return json.loads(urllib.request.urlopen(f'http://localhost:{PORTA}{c}', timeout=5).read() or b'{}')
def T(nome, cond, extra=''):
    global ok, falhas
    if cond: ok += 1
    else: falhas += 1
    print(('OK    ' if cond else 'FALHA ') + nome + (f'  [{extra}]' if extra else ''), flush=True)
def espera_parar(maximo=20):
    t = time.time()
    while time.time() - t < maximo:
        time.sleep(0.15)
        if get('/estado')['mov'] == 'parado': return True
    return False
def sim(): return get('/sim/estado')

def sobe(**cfg):
    prefs = f'/tmp/prefs_{PORTA}.dat'
    if os.path.exists(prefs): os.remove(prefs)
    p = subprocess.Popen([SIM], env=dict(os.environ, SIM_PORTA=str(PORTA), SIM_PREFS=prefs), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(50):
        try: get('/estado'); break
        except Exception: time.sleep(0.1)
    if cfg: get('/sim/config?' + '&'.join(f'{k}={v}' for k, v in cfg.items()))
    time.sleep(1.5)
    return p

# ---------------------------------------------------------------- 1) giroscopio de cabeca para baixo, giros medidos
p = sobe()
e = get('/estado')
T('giroscopio pronto (montado de cabeca para baixo)', e['imu'] == 1 and e['pego'] == 0, e)
for g in [90, -90, 180, 360]:
    h0 = sim()['h']; get(f'/gira?graus={g}'); espera_parar()
    real = (sim()['h'] - h0 + 540) % 360 - 180 if abs(g) < 360 else None
    r = get('/estado')
    T(f'gira {g} graus (real)', real is None or abs(real - (((g + 540) % 360) - 180)) <= 4, f'real {real}')
# 2) andar reto segurando o rumo
get('/sim/poe?x=200&y=40&h=0'); time.sleep(0.3)
get('/anda?vel=80&ms=2500'); espera_parar()
s = sim()
T('anda reto (desvio < 6 cm de lado)', abs(s['x'] - 200) < 6 and s['y'] > 100, f"x={s['x']} y={s['y']} h={s['h']}")
# 3) nao bate: para antes da parede
get('/sim/poe?x=200&y=150&h=0'); time.sleep(0.3)
get('/anda?vel=100&ms=8000'); espera_parar()
s = sim(); e = get('/estado')
T('para antes da parede (sensor)', 300 - s['y'] > 12 + 4 and e['movFim'] == 'obstaculo', f"y={s['y']} fim={e['movFim']} d={e['d']}")
# 4) dirige continuo e para sozinho sem comando
get('/sim/poe?x=200&y=60&h=0'); time.sleep(0.2)
for _ in range(6): get('/dirige?f=60&g=0'); time.sleep(0.15)
y1 = sim()['y']; time.sleep(1.2); e = get('/estado')
T('dirige e para sozinho 0,6 s sem comando', e['mov'] == 'parado' and y1 > 62, f"y={y1} mov={e['mov']}")
# 5) levantado: para
get('/anda?vel=60&ms=5000'); time.sleep(0.4); get('/sim/levanta?v=1'); time.sleep(0.8)
e = get('/estado'); T('me pegaram: para tudo', e['pego'] == 1 and e['mov'] == 'parado', e['movFim'])
get('/sim/levanta?v=0'); time.sleep(1.5)
T('volta ao chao', get('/estado')['pego'] == 0)
# 6) calibracao: forca minima de cada esteira (real 30 e 36 + atrito do pivo)
get('/sim/poe?x=200&y=150&h=0')
for lado in ['esq', 'dir']:
    get(f'/cal?teste=forca&lado={lado}'); t = time.time()
    while time.time() - t < 15 and not get('/cal')['fim']: time.sleep(0.2)
    c = get('/cal'); T(f'calibra forca minima {lado}', c['resultado'] > 20 and c['resultado'] < 60, c)
aj = get('/ajustes'); print('   forcas:', aj['forcaMinEsq'], aj['forcaMinDir'])
# 7) velocidade de frente para a parede
get('/sim/poe?x=200&y=100&h=0'); time.sleep(0.5)
get('/cal?teste=velocidade'); t = time.time()
while time.time() - t < 30 and not get('/cal')['fim']: time.sleep(0.3)
c = get('/cal'); aj = get('/ajustes')
T('calibra velocidade (cm/s crescente)', c['resultado'] > 0 and aj['cms25'] <= aj['cms50'] < aj['cms75'] < aj['cms100'], f"{aj['cms25']} {aj['cms50']} {aj['cms75']} {aj['cms100']} {c['msg']}")
# 8) tempo de volta (para sem giroscopio)
get('/cal?teste=giro'); t = time.time()
while time.time() - t < 20 and not get('/cal')['fim']: time.sleep(0.2)
c = get('/cal'); T('mede o tempo de uma volta', c['resultado'] > 500, c)
# 8b) odometria: anda, gira 90, anda; a placa sabe mais ou menos onde esta
get('/sim/poe?x=100&y=60&h=0'); time.sleep(0.4); r0 = math.radians(get('/odo/zera')['orumo']); s0 = sim()
get('/anda?vel=60&ms=2500'); espera_parar(); get('/gira?graus=90'); espera_parar(); get('/anda?vel=60&ms=2000'); espera_parar()
e = get('/estado'); s1 = sim(); dx, dy = s1['x'] - s0['x'], s1['y'] - s0['y']
rx, ry = dx * math.cos(r0) + dy * math.sin(r0), dy * math.cos(r0) - dx * math.sin(r0)   # no referencial da placa
erro = math.hypot(e['x'] - rx, e['y'] - ry); andou = math.hypot(rx, ry)
T('odometria: posicao estimada perto da real (erro < 25% do caminho)', erro < 0.25 * andou + 5, f"placa ({e['x']},{e['y']}) real ({rx:.0f},{ry:.0f})")

# 8b2) dirige so girando (parado): o giroscopio garante a velocidade de giro, mesmo com atrito
h0 = sim()['h']
for _ in range(10): get('/dirige?f=0&g=20'); time.sleep(0.1)
dh = (sim()['h'] - h0 + 540) % 360 - 180; time.sleep(0.8)
T('dirige girando devagar no lugar (vence o atrito)', dh > 15, f'girou {dh:.0f} graus em 1 s')
# 8c) avisos (eventos) chegam em ordem e sem repetir os antigos
ev0 = get('/eventos?desde=0')['seq']; get('/gira?graus=20'); espera_parar(); r = get(f'/eventos?desde={ev0}')
T('eventos novos chegam certinhos', len(r['ev']) >= 1 and all(e['s'] > ev0 for e in r['ev']) and r['ev'][-1]['tipo'] == 'mov:fim', r)
p.kill()

# ---------------------------------------------------------------- 8d) SDA e SCL trocados na placa: acha sozinho
p = sobe(fios=1)
ok_ = False
for _ in range(40):
    if get('/estado')['imu'] == 1: ok_ = True; break
    time.sleep(0.3)
h0 = sim()['h']; get('/gira?graus=90'); espera_parar(); real = (sim()['h'] - h0 + 540) % 360 - 180
T('SDA/SCL trocados: acha o giroscopio e gira certo', ok_ and abs(real - 90) < 5, f'imu={ok_} girou {real:.1f}')
p.kill()

# ---------------------------------------------------------------- 9) sem giroscopio: gira pelo tempo calibrado
p = sobe(imu=0)
get('/ajuste?k=ms360&v=2600')
h0 = sim()['h']; get('/gira?graus=90'); espera_parar(); real = (sim()['h'] - h0 + 540) % 360 - 180
T('sem giroscopio: gira pelo tempo (aprox.)', 40 < real < 140, f'real {real}')
p.kill()

# ---------------------------------------------------------------- 10) esteira esquerda ligada ao contrario: o teste de sentido mostra
p = sobe(invEsq=1)
h0 = sim()['h']; get('/cal?teste=sentido&lado=esq'); time.sleep(1.2); dh = (sim()['h'] - h0 + 540) % 360 - 180
T('sentido: esteira esquerda ao contrario gira para a esquerda', dh < -3, f'dh={dh}')
get('/ajuste?k=invEsq&v=1'); h0 = sim()['h']; get('/cal?teste=sentido&lado=esq'); time.sleep(1.2); dh = (sim()['h'] - h0 + 540) % 360 - 180
T('depois de corrigir, a esquerda para frente vira para a direita', dh > 3, f'dh={dh}')
get('/sim/poe?x=200&y=40&h=0'); time.sleep(0.3); get('/anda?vel=70&ms=2000'); espera_parar(); s = sim()
T('com a correcao anda para frente', s['y'] > 80, f"y={s['y']}")
p.kill()

# ---------------------------------------------------------------- 11) placa 6.5: corpo, re reta, controle de PS3
p = sobe()
def eventos_desde(n): return [e['tipo'] for e in get(f'/eventos?desde={n}')['ev']]
# re reta pelo /anda (a 6.4 corrigia o rumo para o lado errado)
get('/sim/poe?x=200&y=250&h=0'); time.sleep(0.5)
get('/anda?vel=-70&ms=2500'); espera_parar(); s = sim()
T('6.5: re reta pelo /anda', abs(s['x'] - 200) < 8 and s['y'] < 215 and abs((s['h'] + 540) % 360 - 180) < 6, f"x={s['x']} y={s['y']} h={s['h']}")
get('/sim/poe?x=200&y=150&h=0'); time.sleep(1.5)
n = get('/estado')['ev']; get('/sim/pancada'); time.sleep(0.8)
T('corpo: pancada parado vira evento', 'imu:pancada' in eventos_desde(n), eventos_desde(n))
time.sleep(1); n = get('/estado')['ev']; get('/sim/sacode?ms=1500'); time.sleep(2.2)
ev = eventos_desde(n); T('corpo: sacudida vira evento (e nao pancada)', 'imu:sacode' in ev and 'imu:pancada' not in ev, ev)
time.sleep(1); n = get('/estado')['ev']; get('/sim/queda'); time.sleep(0.8)
T('corpo: queda vira evento', 'imu:queda' in eventos_desde(n), eventos_desde(n))
# batida andando sem o sensor ver (parede baixa: o sonar e desligado aqui pondo o tanque de lado para a parede e andando de re)
get('/sim/poe?x=200&y=40&h=0'); time.sleep(1.2); n = get('/estado')['ev']
get('/anda?vel=-90&ms=3000'); espera_parar(6); ev = eventos_desde(n); e = get('/estado')
T('corpo: batida andando vira evento e para', 'imu:batida' in ev and e['mov'] == 'parado', f"{ev} fim={e['movFim']}")
r = get('/imu'); T('/imu: acelerometro e giroscopio na hora', len(r['a']) == 3 and abs(math.hypot(*r['a']) - 0.92) < 0.15 and r['ok'] == 1, r)
T('/corpo: sensibilidade', get('/corpo?sens=3')['sens'] == 3 and get('/corpo')['sens'] == 3)
# controle de PS3 (quadros injetados como se viessem do ESP32-CAM)
B = {'X': 0, 'O': 1, 'QUADRADO': 2, 'TRIANGULO': 3, 'L1': 4, 'R1': 5, 'ESQ': 6, 'DIR': 7, 'CIMA': 8, 'BAIXO': 9, 'START': 10, 'SELECT': 11, 'PS': 12, 'L3': 13, 'R3': 14}
def ps3(*botoes, **eixos):
    b = sum(1 << B[x] for x in botoes)
    get('/sim/ps3?b=' + str(b) + ''.join(f'&{k}={v}' for k, v in eixos.items()))
    time.sleep(0.05)
def aperta(*botoes): ps3(*botoes); time.sleep(0.1); ps3(); time.sleep(0.2)
ps3(); time.sleep(0.3)
T('PS3: controle conectado', get('/estado')['ps3'] == 1)
get('/sim/poe?x=200&y=60&h=0'); time.sleep(0.3)
for _ in range(10): ps3(ly=-100); time.sleep(0.05)
y1 = sim()['y']; ps3(); time.sleep(0.6)
T('PS3: analogico ESQUERDO anda para frente', y1 > 64, f'y={y1}')
get('/sim/poe?x=200&y=60&h=0'); time.sleep(0.3)
for _ in range(10): ps3(r2=255); time.sleep(0.05)
y2 = sim()['y']; ps3(); time.sleep(0.6)
T('PS3: R2 acelera (gatilho)', y2 > 64, f'y={y2}')
n = get('/estado')['ev']; d0 = get('/estado')['distPara']
aperta('CIMA'); d1 = get('/estado')['distPara']
T('PS3: seta para cima aumenta a distancia minima 5 cm', d1 == d0 + 5 and 'ps3:distMais' in eventos_desde(n), f'{d0} -> {d1}')
aperta('BAIXO')
n = get('/estado')['ev']; aperta('X'); aperta('TRIANGULO'); aperta('SELECT'); aperta('PS'); ps3('L1'); time.sleep(0.15); ps3('L1', 'SELECT'); time.sleep(0.15); ps3(); time.sleep(0.3)
ev = eventos_desde(n); T('PS3: X segue, triangulo busca, SELECT marca o alvo, PS baba, L1+SELECT jogos', all(x in ev for x in ['ps3:segue', 'ps3:busca', 'ps3:guardaAlvo', 'ps3:baba', 'ps3:jogos']), ev)
n = get('/estado')['ev']; ps3('L1'); time.sleep(0.2); ps3('L1', 'X'); time.sleep(0.15); ps3('L1'); time.sleep(0.15); ps3(); time.sleep(0.3)
ev = eventos_desde(n); T('PS3: L1 + X guarda o alvo (e cancela o ouvir)', 'ps3:guardaAlvo' in ev and 'ps3:ouvirNao' in ev and 'ps3:segue' not in ev and 'ps3:ouvirFim' not in ev, ev)
n = get('/estado')['ev']; ps3('L1'); time.sleep(0.3); ps3(); time.sleep(0.3)
ev = eventos_desde(n); T('PS3: L1 sozinho segura para falar', ev[:2] == ['ps3:ouvir', 'ps3:ouvirFim'] or ('ps3:ouvir' in ev and 'ps3:ouvirFim' in ev), ev)
aperta('QUADRADO'); time.sleep(0.3); T('PS3: quadrado dancinha', get('/estado')['mov'] == 'passos'); aperta('O'); time.sleep(0.3)
T('PS3: bola para tudo', get('/estado')['mov'] == 'parado')
m = get('/ps3/mapa?b=QUADRADO&a=gira360'); T('PS3: troca o botao pelo app (fica salvo)', m['mapa']['QUADRADO'] == 'gira360')
aperta('QUADRADO'); time.sleep(0.3); T('PS3: botao trocado faz a acao nova', get('/estado')['mov'] == 'gira'); aperta('O')
T('PS3: volta o mapa padrao', get('/ps3/mapa?padrao=1')['mapa']['QUADRADO'] == 'danca')
p.kill()

# ---------------------------------------------------------------- 12) placa 6.6: confere pelo giroscopio se o movimento aconteceu
p = sobe()
get('/sim/poe?x=200&y=150&h=0'); time.sleep(1.5)
n = get('/estado')['ev']; get('/gira?graus=90'); espera_parar(8); get('/anda?vel=70&ms=2500'); espera_parar(6)
T('6.6: motores bons nao dao alarme', 'motor:parado' not in eventos_desde(n), eventos_desde(n))
get('/sim/config?motorMorto=1'); time.sleep(0.3)
n = get('/estado')['ev']; get('/anda?vel=100&ms=5000'); time.sleep(2.5); e = get('/estado')
T('6.6: andar sem forca nos motores: avisa e para', 'motor:parado' in eventos_desde(n) and e['mov'] == 'parado', f"{eventos_desde(n)} mov={e['mov']}")
time.sleep(8.5); n = get('/estado')['ev']; get('/gira?graus=180'); time.sleep(2.5)
T('6.6: girar sem forca nos motores: avisa', 'motor:parado' in eventos_desde(n), eventos_desde(n))
r = get('/imu'); T('6.6: /imu mostra o tremor e quantas vezes nao mexeu', 'vib' in r and r['semEfeitoVezes'] >= 2, r)
get('/sim/config?motorMorto=0'); get('/para')
p.kill()

print(f'\n{ok} ok, {falhas} falha(s)')
sys.exit(1 if falhas else 0)
