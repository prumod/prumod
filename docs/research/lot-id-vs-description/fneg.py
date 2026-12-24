import glob,os,re,sys,collections,json
sys.path.insert(0,'/tmp/lotscan_scripts')
from lotclass import classify
from pdflots import parse_lots
pats={
 'bare_number_equal_k':None,'bare_number_differs':None,'empty_description':None,
 'ordinal_before_lote(1.º lote)':re.compile(r'(?i)\b\d+\s*\.?\s*[ºª°]\s*lote\b|\b(?:primeiro|segundo|terceiro|quarto|quinto)\s+lote\b'),
 'roman_numeral(Lote II)':re.compile(r'\blote\s+(?:[IVX]{1,5})\b',re.I),
 'english_lot':re.compile(r'(?i)\blot\s*\d'),
 'abbrev_LT_L':re.compile(r'\b(?:LT|Lt)\.?\s*\d|\bL\s?\d{1,3}\b'),
 'letter_label(Lote A)':re.compile(r'(?i)\blotes?\s*[-–_:]?\s*[A-Z](?![A-Za-zÀ-ÿ0-9])'),
 'lote_unico':re.compile(r'(?i)lote [uú]nico'),
 'other_ids(parcela|projeto|obra|grupo|zona|fase|n.º)':re.compile(r'(?i)\b(?:parcela|projeto|projecto|obra|grupo|zona|fase|n\.?[º°o])\s*\.?\s*\d+'),
}
C=collections.Counter(); ex=collections.defaultdict(list); total=0
for f in glob.glob('/tmp/lotscan_pdf/all/*.txt'):
    t=open(f,errors='replace').read()
    for lid,d in parse_lots(t):
        k=int(lid[4:]); d=' '.join(d.split())
        if classify(k,d)!='NO_REF': continue
        total+=1
        if not d: key='empty_description'
        elif re.fullmatch(r'\d+',d): key='bare_number_equal_k' if int(d)==k else 'bare_number_differs'
        else:
            key=next((n for n,p in pats.items() if p and p.search(d)),'none')
        C[key]+=1
        if len(ex[key])<4 and key not in('none','empty_description'): ex[key].append((os.path.basename(f)[:-4],lid,d[:90]))
print('NO_REF lots (deduped per notice)',total); 
for k,v in C.most_common(): print(v,k,ex.get(k,[])[:4])
