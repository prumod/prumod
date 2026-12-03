/** What the discovery header says about the company that the search uses (PRD story 2). */
export type SearchProfile = {
  readonly name: string;
  readonly locationLabel: string;
  readonly radiusKm: number;
  readonly alvara: { readonly subcategorias: number; readonly categorias: readonly string[] };
};

export type SearchProfileView = {
  nome: string;
  localizacao: string;
  raio: string;
  alvara: string;
};

function joinList(items: readonly string[]) {
  if (items.length <= 1) return items.join("");

  return `${items.slice(0, -1).join(", ")} e ${items.at(-1)}`;
}

/** «3 subcategorias nas categorias 1.ª e 2.ª»; «sem subcategorias» for an empty alvará. */
export function presentSearchProfile(profile: SearchProfile): SearchProfileView {
  const { subcategorias, categorias } = profile.alvara;

  const alvara =
    subcategorias === 0
      ? "sem subcategorias"
      : `${subcategorias} ${subcategorias === 1 ? "subcategoria" : "subcategorias"} ` +
        `${categorias.length === 1 ? "na categoria" : "nas categorias"} ` +
        joinList(categorias.map((categoria) => `${categoria}.ª`));

  return {
    nome: profile.name,
    localizacao: profile.locationLabel,
    raio: `${profile.radiusKm} km`,
    alvara,
  };
}
