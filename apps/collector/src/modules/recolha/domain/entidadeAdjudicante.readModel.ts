/** The entidade adjudicante as an anúncio identifies it (design #209). */
export type EntidadeAdjudicanteReadModel = {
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
