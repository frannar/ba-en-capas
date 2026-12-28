#!/usr/bin/env python3
"""Paso 5. Junta los mosaicos .pbf en paquetes de 2x2 (menos pedidos): largo del indice (4 bytes) + indice JSON + datos."""
import os, json, struct, shutil, collections
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "estudios"); P = collections.defaultdict(list); O = f"{R}/paquetes"; shutil.rmtree(O, True); os.makedirs(O)
for r, _, F in os.walk(f"{R}/mosaicos"):
    for f in F:
        c, z, x = os.path.relpath(r, f"{R}/mosaicos").split(os.sep); y = f[:-4]; n = f"{c}-{z}" if int(z) < 13 else f"{c}-{z}-{int(x)//2}-{int(y)//2}"; P[n].append((f"{z}/{x}/{y}", open(f"{r}/{f}", "rb").read()))
for n, l in P.items():
    i, o = {}, 0
    for k, b in l: i[k] = [o, len(b)]; o += len(b)
    h = json.dumps(i).encode(); open(f"{O}/{n}.bin", "wb").write(struct.pack("<I", len(h)) + h + b"".join(b for _, b in l))
shutil.rmtree(f"{R}/mosaicos"); print(len(P), "paquetes", max(os.path.getsize(f"{O}/{f}") for f in os.listdir(O)) // 1024, "KB el mayor")
