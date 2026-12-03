/** The entidade adjudicante as an anúncio identifies it (design #209). */
export type EntidadeAdjudicante = {
  readonly id: string;
  /** Nine digits; null when the anúncio prints none, or one that is malformed. */
  readonly nipc: string | null;
  readonly nipcRaw: string | null;
  /** The NIPC is missing, malformed or fails the mod-11 check. */
  readonly nipcFlag: boolean;
  readonly designacao: string;
  /** Whitespace collapsed: the match key of an entidade without a NIPC. */
  readonly designacaoNormalizada: string;
};

export type EntidadeKey = Omit<EntidadeAdjudicante, "id">;

function passesMod11(nipc: string) {
  const digits = [...nipc].map(Number);
  const sum = digits.slice(0, 8).reduce((total, digit, index) => total + digit * (9 - index), 0);
  const check = 11 - (sum % 11);

  return (check >= 10 ? 0 : check) === digits[8];
}

/** Reads the identity of an entidade from its printed designação and NIPC. */
export function entidadeKey(designacao: string, nipcRaw: string | null): EntidadeKey {
  const normalized = nipcRaw?.replace(/\s+/g, "").replace(/^PT/i, "").trim();
  const wellFormed = normalized !== undefined && /^\d{9}$/.test(normalized);
  const collapsed = designacao.replace(/\s+/g, " ").trim();

  return {
    nipc: wellFormed ? normalized : null,
    nipcRaw,
    nipcFlag: !wellFormed || !passesMod11(normalized),
    designacao: collapsed,
    designacaoNormalizada: collapsed,
  };
}
