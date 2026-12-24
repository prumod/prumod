#!/usr/bin/env python3
"""JSON-only shortcut: scan the IMPIC/BASE 'Anúncios' yearly JSON (dados.gov.pt) without downloading any PDF.
Lot number k = numLot ('LOT-000k' or plain digits; '0' = no lots is skipped); description = designacaoLote + descricaoLote.
Caveat (see report): the JSON hides most LOT- ids as digits, renumbers some lots and drops 1,949 lot-bearing notices; the PDF scan is the primary result.
Usage: python3 -I lotscan.py OUT_DIR anuncios2024.json [...]"""
import json, re, sys, os, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lotclass import classify, FLAG
out_dir, files = sys.argv[1], sys.argv[2:]
PROC = {'Anúncio de procedimento', 'Anúncio de concurso urgente'}
rows = [r for f in files for r in json.load(open(f)) if re.match(r'^\d+/\d{4}$', r['nAnuncio']) and r['tipoActo'] in PROC]
S = collections.Counter()
for form in ('LOT-prefixed numLot only', 'LOT-prefixed or plain-digit numLot'):
    nots = lots = flagged_n = flagged_l = 0; cls = collections.Counter()
    for r in rows:
        seen = {}
        for l in r['Lotes'] or []:
            n = str(l['numLot']); m = re.fullmatch(r'LOT-(\d+)', n) or (None if form.startswith('LOT-prefixed numLot') else re.fullmatch(r'(\d+)', n))
            if m and int(m.group(1)) > 0: seen.setdefault(int(m.group(1)), ' '.join(filter(None, [l['designacaoLote'], l['descricaoLote']])))
        if not seen: continue
        nots += 1; lots += len(seen)
        c = [classify(k, ' '.join(d.split())) for k, d in seen.items()]
        cls.update(c); n_f = sum(FLAG(x) for x in c); flagged_l += n_f; flagged_n += n_f > 0
    print(f'{form}: notices {nots}, lots {lots}; flagged (B-E) notices {flagged_n} = {100*flagged_n/nots:.2f}%, lots {flagged_l} = {100*flagged_l/lots:.2f}%; classes {dict(cls)}')
