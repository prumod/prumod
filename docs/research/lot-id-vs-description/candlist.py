#!/usr/bin/env python3
"""Emit 'IdIncm<TAB>url' for DR procedure announcements to be fetched.
Usage: candlist.py MODE files...  MODE = cand (strata LOT, digit_lots, None) | zero:N:SEED (seeded sample of the '0 only' stratum)"""
import json,re,sys,random
mode,files=sys.argv[1],sys.argv[2:]
rows=[r for f in files for r in json.load(open(f)) if re.match(r'^\d+/\d{4}$',r['nAnuncio']) and r['tipoActo'] in('Anúncio de procedimento','Anúncio de concurso urgente')]
def zero(r):
    L=r['Lotes']; return bool(L) and {str(l['numLot']) for l in L}=={'0'}
rows.sort(key=lambda r:r['IdIncm'])
if mode=='cand': sel=[r for r in rows if not zero(r)]
else:
    _,n,seed=mode.split(':'); z=[r for r in rows if zero(r)]; random.Random(int(seed)).shuffle(z); sel=z[:int(n)]
for r in sel: print(r['IdIncm'],r['url'],sep='\t')
