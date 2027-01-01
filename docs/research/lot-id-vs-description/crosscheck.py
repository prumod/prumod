import json,re,glob,os,sys,collections
sys.path.insert(0,'/tmp/lotscan_scripts')
from pdflots import parse_lots
meta={r['IdIncm']:r for y in (2024,2025,2026) for r in json.load(open(f'/tmp/lotscan_data/anuncios{y}.json'))}
c=collections.Counter(); first=None; bad=[]
dates=[]
for f in sorted(glob.glob('/tmp/lotscan_pdf/all/*.txt')):
    idi=os.path.basename(f)[:-4]; r=meta[idi]; lots=parse_lots(open(f,errors='replace').read())
    if not lots: continue
    dates.append(r['dataPublicacao'])
    pdf={int(l[4:]):' '.join(d.split()) for l,d in lots}
    js={}
    for l in r['Lotes'] or []:
        n=str(l['numLot'])
        k=int(n[4:]) if n.startswith('LOT-') else (int(n) if n.isdigit() else None)
        if k is not None: js.setdefault(k,' '.join((l['designacaoLote'] or '').split()))
    same_ids = set(pdf)==set(js)
    same_desc = same_ids and all(pdf[k]==js[k] for k in pdf)
    c[('ids_equal',same_ids)]+=1; c[('desc_equal',same_desc)]+=1
    if not same_ids and len(bad)<5: bad.append((idi,sorted(pdf)[:5],sorted(js)[:5]))
print(c); print(bad); print(min(dates),max(dates))
byym=collections.Counter(d[:7] for d in dates); print(sorted(byym.items())[:6])
