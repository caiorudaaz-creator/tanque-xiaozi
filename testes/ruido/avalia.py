import os, json, subprocess, numpy as np, collections
AQUI=os.path.dirname(os.path.abspath(__file__)); os.chdir("/tmp/ruido")
from pystoi import stoi
casos=json.load(open("casos.json"))
modos=["cru","antigo1","antigo2","novo1","novo2","novo3","novo2semfoco"]
gap=collections.defaultdict(lambda: collections.defaultdict(list))
res=collections.defaultdict(lambda: collections.defaultdict(list))
for b in casos:
    limpo=np.fromfile(b+"_limpo.f32",np.float32); suja=np.fromfile(b+"_suja.f32",np.float32)
    tipo=b.split("_",1)[1]
    for m in modos:
        if m=="cru": y=suja
        else:
            subprocess.run(["node",AQUI+"/filtra.mjs",b+"_suja.f32",b+"_"+m+".f32",m],check=True)
            y=np.fromfile(b+"_"+m+".f32",np.float32)
        res[tipo][m].append(stoi(limpo[48000:],y[48000:],16000,extended=False))
        fala=y[56000:-8000]; pausa=np.concatenate([y[48000:56000],y[-8000:]])
        gap[tipo][m].append(10*np.log10(np.mean(pausa**2)/np.mean(fala**2)+1e-12))
print("STOI (inteligibilidade 0..1, maior = melhor)")
print("%-18s"%"caso"+"".join("%13s"%m for m in modos))
tot=collections.defaultdict(list)
for t,d in res.items():
    print("%-18s"%t+"".join("%13.3f"%np.mean(d[m]) for m in modos))
    for m in modos: tot[m]+=d[m]
print("%-18s"%"MEDIA"+"".join("%13.3f"%np.mean(tot[m]) for m in modos))
print("\nFundo nas pausas (dB abaixo da fala; mais negativo = servidor percebe melhor o fim da frase)")
for t,d in gap.items(): print("%-18s"%t+"".join("%13.1f"%np.mean(d[m]) for m in modos))
