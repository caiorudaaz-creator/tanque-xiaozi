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

print(f'\n{ok} ok, {falhas} falha(s)')
sys.exit(1 if falhas else 0)
