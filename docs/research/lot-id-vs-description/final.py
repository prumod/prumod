import glob,os,re,sys,collections,json,math
sys.path.insert(0,'/tmp/lotscan_scripts')
from lotclass import classify,FLAG
from pdflots import parse_lots
meta={r['IdIncm']:r for y in (2024,2025,2026) for r in json.load(open(f'/tmp/lotscan_data/anuncios{y}.json'))}
zero={l.split('\t')[0] for l in open('/tmp/lotscan_pdf/zero.list')}
anyref=0; jn=collections.Counter(); core=0
for f in glob.glob('/tmp/lotscan_pdf/all/*.txt'):
    idi=os.path.basename(f)[:-4]
    if idi in zero: continue
    lots=parse_lots(open(f,errors='replace').read())
    if not lots: continue
    cl=[classify(int(l[4:]),' '.join(d.split())) for l,d in dict(lots).items()]
    if any(c!='NO_REF' for c in cl): anyref+=1
    if any(c in('B_LABEL_DIFFERS','C_SUBLABEL_DIFFERS') for c in cl): core+=1
    r=meta[idi]; pdf={int(l[4:]) for l,_ in lots}
    js={int(n) for n in (str(l['numLot']) for l in r['Lotes'] or []) if n.isdigit()}|{int(n[4:]) for n in (str(l['numLot']) for l in r['Lotes'] or []) if n.startswith('LOT-')}
    jn['json_ids_equal_pdf' if js==pdf else ('json_no_lots' if not js or js=={0} else 'json_ids_differ')]+=1
print('notices with any numeric Lote ref',anyref,'| core B|C notices',core); print(jn)
def wilson(x,n,z=1.96):
    p=x/n; d=1+z*z/n; c=p+z*z/(2*n); h=z*math.sqrt(p*(1-p)/n+z*z/(4*n*n)); return (c-h)/d,(c+h)/d
for lab,x,n in (('notices B-E',171,20639),('notices B-F',193,20639),('notices B+C',133+20,20639),('lots B-E',992+140+294+42,180402),('notices B-E / anyref',171,anyref)):
    lo,hi=wilson(x,n); print(lab,x,n,f'{100*x/n:.2f}% [{100*lo:.2f},{100*hi:.2f}]')
# zero-sample bound
print('rule of three bound',3/400, 51434*3/400)
# pre-LOT-id era candidates
c=sum(1 for r in meta.values() if r['dataPublicacao']<'2024-03-05' and r['tipoActo'] in('Anúncio de procedimento','Anúncio de concurso urgente') and re.match(r'^\d+/\d{4}$',r['nAnuncio']) and r['Lotes'] and {str(l['numLot']) for l in r['Lotes']}!={'0'})
print('candidate notices before 2024-03-05 with JSON lots:',c)
