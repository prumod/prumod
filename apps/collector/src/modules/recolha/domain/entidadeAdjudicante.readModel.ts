export type EntidadeAdjudicanteReadModel = {
  readonly id: string;
  readonly nipc: string | null;
  readonly nipcRaw: string | null;
  readonly nipcFlag: boolean;
  readonly designacao: string;
  readonly designacaoNormalizada: string;
};
