import type { PlaceCatalogue, PlaceId, Point } from "@prumod/shared/places";
import type { PrintedLocal } from "./anuncio";

export const lotePlaceKinds = [
  "freguesia",
  "todoConcelho",
  "freguesiaPorIdentificar",
  "todoDistrito",
  "todoPais",
  "variosLocais",
  "localizacaoDesconhecida",
] as const;

export type LotePlaceKind = (typeof lotePlaceKinds)[number];

/** Where a lote's obra is: its leaf in the place tree, the CAOP codes above it and its point. */
export type LotePlace = {
  readonly kind: LotePlaceKind;
  /** The leaf; null exactly for «Vários locais» and «Localização desconhecida». */
  readonly placeId: PlaceId | null;
  readonly distritoCode: string | null;
  readonly concelhoCode: string | null;
  readonly freguesiaCode: string | null;
  /** Null for «Todo o distrito», «Todo o país» and the two ⚠ kinds. */
  readonly point: Point | null;
  /** The concelho's point stands in for a freguesia the catalogue does not know («≈»). */
  readonly pointApproximate: boolean;
  /** Section 9 as printed. */
  readonly localAnuncio: readonly PrintedLocal[];
};

const todos = /^todos$/i;
const todas = /^todas$/i;

function sameLocal(one: PrintedLocal, other: PrintedLocal) {
  const key = (local: PrintedLocal) =>
    [local.distrito, local.concelho, local.freguesia]
      .map((part) => part.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim())
      .join("|");

  return key(one) === key(other);
}

function unplaced(
  kind: "variosLocais" | "localizacaoDesconhecida",
  locais: readonly PrintedLocal[],
) {
  return {
    kind,
    placeId: null,
    distritoCode: null,
    concelhoCode: null,
    freguesiaCode: null,
    point: null,
    pointApproximate: false,
    localAnuncio: locais,
  } satisfies LotePlace;
}

/** Places a lote from its printed section 9 (PRD rules 11 and 15, design #196). */
export function placeLote(locais: readonly PrintedLocal[], places: PlaceCatalogue): LotePlace {
  const [first, ...others] = locais;

  if (first === undefined) return unplaced("localizacaoDesconhecida", locais);

  if (others.some((other) => !sameLocal(first, other))) return unplaced("variosLocais", locais);

  const common = { localAnuncio: locais, pointApproximate: false };

  if (todos.test(first.distrito.trim()))
    return {
      ...common,
      kind: "todoPais",
      placeId: "pais:todo",
      distritoCode: null,
      concelhoCode: null,
      freguesiaCode: null,
      point: null,
    };

  const distrito = places.findDistrito(first.distrito);

  if (distrito === undefined) return unplaced("localizacaoDesconhecida", locais);

  if (todos.test(first.concelho.trim()))
    return {
      ...common,
      kind: "todoDistrito",
      placeId: `${distrito.id}:todo`,
      distritoCode: distrito.id,
      concelhoCode: null,
      freguesiaCode: null,
      point: null,
    };

  const concelho = places.findConcelho(distrito.id, first.concelho);
  const concelhoPoint = concelho === undefined ? undefined : places.pointOf(concelho.id);

  if (concelho === undefined || concelhoPoint === undefined)
    return unplaced("localizacaoDesconhecida", locais);

  const inConcelho = { ...common, distritoCode: distrito.id, concelhoCode: concelho.id };

  if (todas.test(first.freguesia.trim()))
    return {
      ...inConcelho,
      kind: "todoConcelho",
      placeId: `${concelho.id}:todo`,
      freguesiaCode: null,
      point: concelhoPoint,
    };

  const freguesia = places.findFreguesia(concelho.id, first.freguesia);
  const freguesiaPoint = freguesia === undefined ? undefined : places.pointOf(freguesia.id);

  if (freguesia === undefined || freguesiaPoint === undefined)
    return {
      ...inConcelho,
      kind: "freguesiaPorIdentificar",
      placeId: `${concelho.id}:porIdentificar`,
      freguesiaCode: null,
      point: concelhoPoint,
      pointApproximate: true,
    };

  return {
    ...inConcelho,
    kind: "freguesia",
    placeId: freguesia.id,
    freguesiaCode: freguesia.id,
    point: freguesiaPoint,
  };
}
