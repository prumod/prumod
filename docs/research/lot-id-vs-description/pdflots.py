#!/usr/bin/env python3
"""Parse lots from the text of a DR 'Anúncio de procedimento' PDF (pdftotext -layout output).
Functions: parse_lots(text) -> list[(lot_id, description)] ; has_lots(text)."""
import re
NOISE = re.compile(r'^\s*(?:Anúncio de .* n\.º \d+/\d{4}|\d{1,3}|2\.ª série|N\.º \d+|\d{2}-\d{2}-\d{4}|Diário da República.*)\s*$')
STOP = re.compile(r'^\s*(?:Preço base|Valor Estimado do Lote|Valor estimado|Classificação CPV|Objeto principal|Vocabulário|Nº:|\d+ - [A-ZÇÃÕÁÉÍÓÚ ]+$|Lotes:|Identificador do Lote|Duração|Critério|Descrição:|Lote\b.*:\s*$)')
def has_lots(t): return 'Procedimento com lotes? Sim' in t
def parse_lots(t):
    lines = [l for l in t.splitlines() if not NOISE.match(l)]
    out, i = [], 0
    while i < len(lines):
        m = re.match(r'^\s*Nº:\s*(LOT-\d+)\s*$', lines[i])
        if m:
            lid, desc, j = m.group(1), None, i + 1
            while j < len(lines) and not lines[j].strip(): j += 1
            if j < len(lines) and lines[j].lstrip().startswith('Descrição do Lote:'):
                parts = [lines[j].split(':', 1)[1].strip()]
                j += 1
                while j < len(lines) and not STOP.match(lines[j]) and lines[j].strip():
                    parts.append(lines[j].strip()); j += 1
                desc = ' '.join(p for p in parts if p)
            out.append((lid, desc or ''))
            i = j
        else:
            i += 1
    return out
if __name__ == '__main__':
    import sys
    for lid, d in parse_lots(open(sys.argv[1]).read()): print(lid, '|', d)
