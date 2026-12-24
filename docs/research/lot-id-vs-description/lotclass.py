"""Classifier: compare the number k of a structured lot id (LOT-000k) with the lot numbers named in its description.

Classes (mutually exclusive, evaluated in this order)
  NO_REF               description names no 'Lote <number>' (includes empty descriptions and letter labels 'Lote A')
  F_CADASTRAL          description names a 'lote' that is a plot of land / dwelling (street, loteamento, alvará, bairro, moradia...) AND some number != k
  CONSISTENT           every 'Lote <number>' named has base number k (suffixes such as 2A, 2.1 allowed)
  B_LABEL_DIFFERS      description starts with plain 'Lote N', N != k
  C_SUBLABEL_DIFFERS   description starts with 'Lote N<suffix>' / 'Lote N (Grupo g)' / 'Lote N Sublote m', base N != k
  D_EMBEDDED_DIFFERS   description names a 'Lote N' (N != k) but does not start with a 'Lote' label
  E_LABEL_OK_PLUS_OTHER description starts with 'Lote k' and also names another 'Lote N' (N != k)
"""
import re
_SEP = r'\s*[-–_:]?\s*(?:n\.?\s*[º°o]\.?\s*)?'
REF = re.compile(r'(?i)\b(?:sub-?)?lotes?' + _SEP + r'(\d+)((?:[.,]\d+|\.[A-Za-z]|-?[A-Za-z](?![A-Za-zÀ-ÿ]))?)(?!\d)')
LEAD = re.compile(r'(?i)^\W*lotes?' + _SEP + r'(\d+)((?:[.,]\d+|\.[A-Za-z]|-?[A-Za-z](?![A-Za-zÀ-ÿ]))?)(?!\d)')
LETTER = re.compile(r'(?i)\blotes?\s*[-–_:]?\s*([A-Z])(?![A-Za-zÀ-ÿ0-9])')
CADASTRAL = re.compile(r'(?i)alvar[aá]|loteament|\br(?:ua)?\.?\s|\brua\b|\bbairro\b|\bav(?:enida|\.)|\btravessa\b|\bmoradias?\b|\bfra[cç][aã]o\b|\bfogos\b|\bsitas?\b|\bparcela|\bpr[eé]dio|\bandar\b|\b[1-9]\s*[º.]?\s*(?:esq|dto|rd)|edif[ií]cio habitacional|\bELH\b|\bHCC\b')
CLASSES = ['NO_REF', 'F_CADASTRAL', 'CONSISTENT', 'B_LABEL_DIFFERS', 'C_SUBLABEL_DIFFERS', 'D_EMBEDDED_DIFFERS', 'E_LABEL_OK_PLUS_OTHER']

def classify(k, text):
    refs = [(int(n), s) for n, s in REF.findall(text)]
    if not refs:
        return 'NO_REF'
    others = {n for n, _ in refs if n != k}
    lead = LEAD.match(text)
    if others and CADASTRAL.search(text) and not (lead and int(lead.group(1)) != k):
        return 'F_CADASTRAL'   # the other number names a plot of land / dwelling, not a procurement lot
    if lead:
        n, suf = int(lead.group(1)), lead.group(2)
        if n != k:
            sub = bool(suf) or re.search(r'(?i)\(\s*grupo|sub-?lote', text)
            return 'C_SUBLABEL_DIFFERS' if sub else 'B_LABEL_DIFFERS'
        if others:
            return 'E_LABEL_OK_PLUS_OTHER'
        return 'CONSISTENT'
    return 'D_EMBEDDED_DIFFERS' if others else 'CONSISTENT'

FLAG = lambda c: c in ('B_LABEL_DIFFERS', 'C_SUBLABEL_DIFFERS', 'D_EMBEDDED_DIFFERS', 'E_LABEL_OK_PLUS_OTHER')
