import { PlaceCatalogue } from "@prumod/shared/places";
import type { Place } from "@prumod/shared/places";

const places = PlaceCatalogue.caop2025();

function distritos() {
  return places.roots().filter((place) => place.kind === "distrito");
}

function concelhos() {
  return distritos().flatMap((distrito) =>
    places.childrenOf(distrito.id).filter((place) => place.kind === "concelho"),
  );
}

function required(place: Place | undefined, label: string): Place {
  if (place === undefined) throw new Error(`The scenario names an unknown place: ${label}`);

  return place;
}

function distritoNamed(name: string) {
  return required(places.findDistrito(name), `distrito de ${name}`);
}

function concelhoNamed(name: string) {
  const found = distritos()
    .map((distrito) => places.findConcelho(distrito.id, name))
    .find((place) => place !== undefined);

  return required(found, `concelho de ${name}`);
}

function freguesiaNamed(name: string) {
  const found = concelhos()
    .map((concelho) => places.findFreguesia(concelho.id, name))
    .find((place) => place !== undefined);

  return required(found, `freguesia de ${name}`);
}

/**
 * The place id that a scenario names, in the words the person reads: «distrito de Leiria»,
 * «concelho de Pombal», «freguesia de Marrazes e Barosa», «Todo o concelho de Pombal»,
 * «Todo o distrito de Coimbra», «Freguesia por identificar de Pombal» and «Todo o país».
 */
export function placeIdOf(label: string): string {
  if (label === "Todo o país") return "pais:todo";

  const parts = [
    [/^Todo o concelho de (.+)$/, (name: string) => `${concelhoNamed(name).id}:todo`],
    [/^Todo o distrito de (.+)$/, (name: string) => `${distritoNamed(name).id}:todo`],
    [
      /^Freguesia por identificar de (.+)$/,
      (name: string) => `${concelhoNamed(name).id}:porIdentificar`,
    ],
    [/^distrito de (.+)$/, (name: string) => distritoNamed(name).id],
    [/^concelho de (.+)$/, (name: string) => concelhoNamed(name).id],
    [/^freguesia de (.+)$/, (name: string) => freguesiaNamed(name).id],
  ] as const;

  for (const [pattern, idOf] of parts) {
    const match = pattern.exec(label);

    if (match !== null) return idOf(match[1]!);
  }

  throw new Error(`The scenario names an unknown place: ${label}`);
}
