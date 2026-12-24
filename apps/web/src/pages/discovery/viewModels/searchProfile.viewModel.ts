import type { SearchProfile } from "../../../shared/modules/discovery/discovery.js";

export type SearchProfileViewModel = {
  readonly nome: string;
  readonly localizacao: string;
  readonly raio: string;
  readonly alvara: string;
};

function joinList(items: readonly string[]) {
  if (items.length <= 1) return items.join("");

  return `${items.slice(0, -1).join(", ")} e ${items.at(-1)}`;
}

export const SearchProfileViewModel = {
  fromDomain(profile: SearchProfile): SearchProfileViewModel {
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
  },
};
