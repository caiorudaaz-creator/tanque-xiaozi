# Simula fala em portugues (espeak-ng) com motor, chiado e outra pessoa falando, microfone saturado e abafado.
# Gera os casos em /tmp/ruido. Depois: python3 avalia.py (compara sem filtro, filtro antigo e novo).
import os; os.makedirs("/tmp/ruido", exist_ok=True)
import subprocess, numpy as np, scipy.io.wavfile as wf, scipy.signal as ss, sys, json
rng = np.random.default_rng(1)
FR = ["Amiguinho, vai até a cozinha e procura a bola vermelha.",
      "Você lembra o nome da minha irmã? Ela gosta de girafas.",
      "Para de girar e olha para mim, por favor.",
      "Hoje eu quero brincar de estátua no quintal com o Pedro.",
      "Liga a luz da sala e toca uma música da Ivete Sangalo."]
FUNDO = ["O jogo de ontem foi muito bom, o time ganhou de três a um no final.",
         "Eu preciso comprar pão, leite e café no mercado amanhã cedo."]
def fala(t, voz="pt-br", s=150, p=50):
    subprocess.run(["espeak-ng","-v",voz,"-s",str(s),"-p",str(p),"-w","/tmp/ruido/t.wav",t],check=True)
    r, x = wf.read("/tmp/ruido/t.wav"); x = x.astype(np.float32)/32768
    return ss.resample_poly(x, 160, int(r/100)).astype(np.float32)
def rms(x): return np.sqrt(np.mean(x**2)+1e-12)
def motor(n):
    t=np.arange(n)/16000; f0=95+8*np.sin(2*np.pi*0.3*t)
    ph=2*np.pi*np.cumsum(f0)/16000
    m=sum(np.sin(k*ph)/k for k in range(1,12))
    b=ss.lfilter(*ss.butter(2,[300/8000,2500/8000],'band'),rng.standard_normal(n))
    return (m+0.6*b/rms(b)*rms(m)).astype(np.float32)
def rosa(n):
    w=rng.standard_normal(n); b,a=[0.049922035,-0.095993537,0.050612699,-0.004408786],[1,-2.494956002,2.017265875,-0.522189400]
    return ss.lfilter(b,a,w).astype(np.float32)
casos=[]
for i,f in enumerate(FR):
    limpo=fala(f, s=145+10*i, p=40+8*i)
    pad=np.zeros(8000,np.float32); limpo=np.concatenate([np.zeros(48000,np.float32),pad,limpo,pad]); n=len(limpo)
    ruidos={
      "motor_0dB": motor(n), "motor_5dB": motor(n),
      "chiado_5dB": rosa(n),
      "duas_pessoas_6dB": None, "duas_pessoas_0dB": None,
      "motor+pessoa": None,
      "ventilador_5dB": None, "tv_5dB": None,
    }
    for nome,r in ruidos.items():
        if nome.startswith("ventilador"):
            w=rng.standard_normal(n); r=ss.lfilter(*ss.butter(2,[150/8000,4000/8000],'band'),w)+0.3*np.cumsum(w)/300
            r=(r-ss.lfilter(*ss.butter(1,20/8000,'high'),[1.0])[0]*0).astype(np.float32)
        if nome.startswith("tv"):
            o=fala(FUNDO[(i+1)%2], voz="pt-br+f3", s=160, p=60); o=np.tile(o, int(np.ceil(n/len(o))))[:n]
            t=np.arange(n)/16000; mus=sum(np.sin(2*np.pi*f*t)*(0.5+0.5*np.sin(2*np.pi*0.5*t+f)) for f in (220,277,330,440))
            r=ss.lfilter(*ss.butter(2,[200/8000,5000/8000],'band'),o*2+0.3*mus/rms(mus)*rms(o)).astype(np.float32)
        if nome.startswith("duas") or nome=="motor+pessoa":
            o=fala(FUNDO[i%2], voz="pt-br", s=170, p=75); o=np.tile(o, int(np.ceil(n/len(o))))[:n]
            r=o if nome.startswith("duas") else o*0.5/rms(o)+motor(n)/rms(motor(n))
        snr=float(nome.split("_")[-1].replace("dB","")) if "dB" in nome else 3
        r=r/rms(r)*rms(limpo[56000:-8000])/(10**(snr/20))
        suja=limpo+r
        suja=np.tanh(suja*2.2)/2.2                    # microfone barato saturando um pouco
        suja=ss.lfilter(*ss.butter(4,6500/8000),suja).astype(np.float32)   # e abafado
        base=f"/tmp/ruido/c{i}_{nome}"
        limpo.astype(np.float32).tofile(base+"_limpo.f32"); suja.astype(np.float32).tofile(base+"_suja.f32")
        casos.append(base)
        json.dump({"ini":56000,"fim":n-8000},open(base+"_trecho.json","w"))
json.dump(casos,open("/tmp/ruido/casos.json","w"))
print(len(casos),"casos")
