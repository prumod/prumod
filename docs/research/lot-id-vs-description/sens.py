import glob,os,re,sys,collections
sys.path.insert(0,'/tmp/lotscan_scripts')
from lotclass import classify
from pdflots import parse_lots
R={'I':1,'V':5,'X':10}
def roman(s):
    v=0
    for a,b in zip(s,s[1:]+' '):
        x=R[a]; v+= -x if R.get(b,0)>x else x
    return v
ROM=re.compile(r'(?i)^\W*lote\s+([IVX]{1,5})\b'); ENG=re.compile(r'(?i)^\W*lot\s*0*(\d+)\b')
C=collections.Counter(); nots=collections.defaultdict(set); ex=collections.defaultdict(list)
for f in glob.glob('/tmp/lotscan_pdf/all/*.txt'):
    idi=os.path.basename(f)[:-4]
    for lid,d in parse_lots(open(f,errors='replace').read()):
        k=int(lid[4:]); d=' '.join(d.split())
        if classify(k,d)!='NO_REF': continue
        m=ROM.match(d); e=ENG.match(d)
        if m and m.group(1).upper() in {'I','II','III','IV','V','VI','VII','VIII','IX','X'} or (m and re.fullmatch(r'[IVX]+',m.group(1).upper())):
            n=roman(m.group(1).upper()); key='roman'
        elif e: n=int(e.group(1)); key='english_lot'
        elif re.fullmatch(r'\d{1,3}',d): n=int(d); key='bare_number_<=3digits'
        else: continue
        C[(key,'lots')]+=1
        if n!=k:
            C[(key,'differs')]+=1; nots[key].add(idi)
            if len(ex[key])<5: ex[key].append((idi,lid,d[:60]))
for k in sorted(C): print(k,C[k])
for k,v in nots.items(): print(k,'notices with differing',len(v),ex[k])
