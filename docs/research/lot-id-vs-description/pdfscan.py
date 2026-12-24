#!/usr/bin/env python3
"""Scan DR PDF texts (pdftotext -layout) for lots whose LOT-000k id disagrees with the 'Lote N' in the lot description.
Usage: pdfscan.py TXT_DIR OUT_DIR ZERO_LIST META_JSON...
  ZERO_LIST = candidate list of the random sample of notices whose JSON has no lots (numLot '0' only); META_JSON = IMPIC yearly JSON."""
import json, re, sys, os, glob, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lotclass import classify, FLAG, CLASSES
from pdflots import parse_lots, has_lots
txt_dir, out_dir, zero_list, metas = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4:]
meta = {r['IdIncm']: r for f in metas for r in json.load(open(f))}
zero = {l.split('\t')[0] for l in open(zero_list)}
S = collections.Counter(); hits = []; mism = []
by_year = collections.defaultdict(collections.Counter)
for f in sorted(glob.glob(os.path.join(txt_dir, '*.txt'))):
    idi = os.path.basename(f)[:-4]; t = open(f, errors='replace').read(); r = meta[idi]
    st = 'zero_sample' if idi in zero else 'candidate'; y = r['dataPublicacao'][:4]
    S[(st, 'notices')] += 1
    ids = set(re.findall(r'LOT-\d+', t)); lots = parse_lots(t)
    if has_lots(t): S[(st, 'pdf_lotes_sim')] += 1
    if ids: S[(st, 'pdf_has_LOT_id')] += 1
    if len(ids) != len({l for l, _ in lots}): S[(st, 'parse_count_mismatch')] += 1; mism.append((idi, len(ids), len(lots)))
    if not lots: continue
    S[(st, 'notices_with_lots')] += 1; by_year[y]['notices_with_lots'] += 1
    flagged = False; cls_n = set(); seen = set()
    for lid, desc in lots:
        if lid in seen: continue
        seen.add(lid); d = ' '.join(desc.split()); c = classify(int(lid[4:]), d)
        S[(st, 'lots')] += 1; S[(st, 'lot_class:' + c)] += 1; by_year[y]['lots'] += 1; by_year[y]['lot_class:' + c] += 1
        cls_n.add(c)
        if c != 'NO_REF' and c != 'CONSISTENT':
            hits.append((r['nAnuncio'], idi, r['dataPublicacao'], r['tipoActo'], lid, c, d[:200], r['url']))
        if FLAG(c): flagged = True
    for c in cls_n: S[(st, 'notice_class:' + c)] += 1; by_year[y]['notice_class:' + c] += 1
    if flagged: S[(st, 'notices_flagged_BCDE')] += 1; by_year[y]['notices_flagged_BCDE'] += 1
    if flagged or 'F_CADASTRAL' in cls_n: S[(st, 'notices_flagged_BCDEF')] += 1
with open(os.path.join(out_dir, 'pdf_hits.tsv'), 'w') as fh:
    fh.write('nAnuncio\tIdIncm\tdataPublicacao\ttipoActo\tlotId\tclass\tlotDescription\turl\n')
    for h in hits: fh.write('\t'.join(h) + '\n')
open(os.path.join(out_dir, 'pdf_parse_mismatch.tsv'), 'w').write(''.join('\t'.join(map(str, m)) + '\n' for m in mism))
out = open(os.path.join(out_dir, 'pdf_summary.txt'), 'w')
def P(*a): print(*a); print(*a, file=out)
for k in sorted(S): P(k, S[k])
for y in sorted(by_year):
    P('YEAR', y, dict(sorted(by_year[y].items())))
