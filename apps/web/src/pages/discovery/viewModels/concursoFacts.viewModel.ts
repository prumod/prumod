import {
  categoriaName,
  formatCount,
  formatEuros,
  type ConcursoGroup,
} from "../../../shared/modules/discovery/discovery.js";

export type ConcursoFieldViewModel = { label: string; value: string };

type Facts = ConcursoGroup["facts"];

function geography({ places, multiplePlaces }: Facts) {
  const paths = places.map((place) => [
    place.distrito === "Todo o país" ? null : place.distrito,
    place.concelho === "Todo o distrito" ? null : place.concelho,
    place.freguesia === "Todo o concelho" || place.freguesia === "Freguesia por identificar"
      ? null
      : place.freguesia,
  ]);

  const levels = ["Distrito", "Concelho", "Freguesia"].map((label, index) => {
    const known = paths.filter((path) => path[index] !== null);
    const distinct = new Set(known.map((path) => JSON.stringify(path.slice(0, index + 1))));

    if (distinct.size > 1) return [label, index === 2 ? "Várias" : "Vários"];

    if (known.length !== paths.length || !known.length)
      return [label, index === 2 ? "Indeterminada" : "Indeterminado"];

    return [label, known[0][index] ?? "Indeterminado"];
  });

  const names = places
    .map((place) => [place.distrito, place.concelho, place.freguesia].filter(Boolean).join(" › "))
    .filter(Boolean);

  if (multiplePlaces || names.length > 0) {
    levels.push([
      names.length === 1 && !multiplePlaces ? "Local da execução" : "Locais da execução",
      [...names, ...(multiplePlaces ? ["Vários locais sem detalhe"] : [])].join(" · "),
    ]);
  }

  return levels;
}

function distance({ distances, approximate, exact, missingDistance }: Facts) {
  if (distances === null) return "Indeterminada";
  const { min, max } = distances;
  const mixed = approximate && exact;
  const value = min === max ? String(min) : `${min}–${max}`;
  const known = `${approximate && !exact ? "≈ " : ""}${value} km`;

  const details = [
    mixed ? "precisão variável" : "",
    missingDistance ? "dados parciais" : "",
  ].filter(Boolean);

  if (!details.length) return known;
  const prefix = min === max ? "Indeterminada · " : "";

  return `${prefix}${known} (${details.join(", ")})`;
}

export function concursoFields({
  facts,
  lotes,
  titulo: groupTitle,
}: ConcursoGroup): ConcursoFieldViewModel[] {
  const { count, totalCents, values, categories, missingCategory, obra } = facts;
  const names = categories.map(categoriaName);

  if (missingCategory) names.push("Por classificar");

  const fields = [
    [
      "Lotes",
      count === lotes.length
        ? formatCount(count)
        : `${formatCount(count)} · ${lotes.length} na pesquisa`,
    ],
    ["Valor anunciado total", totalCents === null ? "Indeterminado" : formatEuros(totalCents)],
  ];

  if (values && count > 1) {
    fields.push([
      totalCents === null ? "Valores conhecidos" : "Valor por lote",
      values.min === values.max
        ? formatEuros(values.min)
        : `${formatEuros(values.min)} – ${formatEuros(values.max)}`,
    ]);
  }

  fields.push(["Distância", distance(facts)], ...geography(facts));
  fields.push([
    categories.length > 1 ? "Categorias" : "Categoria",
    missingCategory && categories.length < 2
      ? `Indeterminada · ${names.join(" · ")}`
      : names.join(" · "),
  ]);

  if (obra && obra !== groupTitle) fields.push(["Obra", obra]);

  return fields.map(([label, value]) => ({ label, value }));
}
