import caop2025 from "./internal/caop2025.json";
import type { Attribution, CaopData } from "./internal/caopData";
import { concelhoKey, distritoKey, freguesiaKeys } from "./internal/normalizeName";

export type { Attribution } from "./internal/caopData";

export type PlaceId = string;

export type PlaceKind =
  | "todoPais"
  | "distrito"
  | "todoDistrito"
  | "concelho"
  | "todoConcelho"
  | "freguesiaPorIdentificar"
  | "freguesia";

export type Place = {
  readonly id: PlaceId;
  readonly kind: PlaceKind;
  readonly name: string;
  readonly parent: PlaceId | null;
};

export type Point = { readonly latitude: number; readonly longitude: number };

const TODO_PAIS: Place = Object.freeze({
  id: "pais:todo",
  kind: "todoPais",
  name: "Todo o país",
  parent: null,
});

type Concelho = { place: Place; point: Point };

export class PlaceCatalogue {
  readonly attribution: Attribution;

  private readonly byId = new Map<PlaceId, Place>();
  private readonly points = new Map<PlaceId, Point>();
  private readonly children = new Map<PlaceId, Place[]>();
  private readonly distritoByKey = new Map<string, Place>();
  private readonly concelhoByKey = new Map<string, Place>();
  private readonly freguesiaByKey = new Map<string, Place>();
  private readonly pointsOfDistrito = new Map<PlaceId, Point[]>();
  private readonly rootPlaces: Place[];

  constructor(data: CaopData) {
    this.attribution = data.attribution;
    this.rootPlaces = [TODO_PAIS];
    this.add(TODO_PAIS);

    for (const distrito of data.distritos) {
      const place: Place = {
        id: distrito.code,
        kind: "distrito",
        name: distrito.name,
        parent: null,
      };

      this.add(place);
      this.rootPlaces.push(place);
      this.index(this.distritoByKey, distritoKey(place.name), place);
      this.add({
        id: `${place.id}:todo`,
        kind: "todoDistrito",
        name: "Todo o distrito",
        parent: place.id,
      });
      this.pointsOfDistrito.set(place.id, []);
    }

    const concelhos = new Map<PlaceId, Concelho>();

    for (const raw of data.concelhos) {
      const place: Place = { id: raw.code, kind: "concelho", name: raw.name, parent: raw.distrito };
      const point: Point = Object.freeze({ latitude: raw.latitude, longitude: raw.longitude });

      this.requireKnown(raw.distrito, `the concelho ${raw.code}`);
      this.add(place);
      this.points.set(place.id, point);
      this.index(this.concelhoByKey, `${raw.distrito}|${concelhoKey(place.name)}`, place);
      this.pointsOfDistrito.get(raw.distrito)?.push(point);
      concelhos.set(place.id, { place, point });
      this.add({
        id: `${place.id}:todo`,
        kind: "todoConcelho",
        name: "Todo o concelho",
        parent: place.id,
      });
      this.add({
        id: `${place.id}:porIdentificar`,
        kind: "freguesiaPorIdentificar",
        name: "Freguesia por identificar",
        parent: place.id,
      });
    }

    for (const raw of data.freguesias) {
      const concelho = concelhos.get(raw.concelho);

      if (concelho === undefined) {
        throw new Error(`The freguesia ${raw.code} names the unknown concelho ${raw.concelho}.`);
      }

      const place: Place = {
        id: raw.code,
        kind: "freguesia",
        name: raw.name,
        parent: raw.concelho,
      };

      const point: Point = Object.freeze({ latitude: raw.latitude, longitude: raw.longitude });

      this.add(place);
      this.points.set(place.id, point);
      this.index(
        this.freguesiaByKey,
        `${raw.concelho}|${freguesiaKeys(place.name, concelho.place.name)[0]}`,
        place,
      );
      this.pointsOfDistrito.get(concelho.place.parent ?? "")?.push(point);
    }

    Object.freeze(this.rootPlaces);

    for (const list of this.children.values()) Object.freeze(list);

    for (const list of this.pointsOfDistrito.values()) Object.freeze(list);
  }

  private static instance: PlaceCatalogue | undefined;

  static caop2025(): PlaceCatalogue {
    PlaceCatalogue.instance ??= new PlaceCatalogue(caop2025);

    return PlaceCatalogue.instance;
  }

  roots(): readonly Place[] {
    return this.rootPlaces;
  }

  get(id: PlaceId): Place | undefined {
    return this.byId.get(id);
  }

  childrenOf(id: PlaceId): readonly Place[] {
    return this.children.get(id) ?? [];
  }

  parentsOf(id: PlaceId): Place[] {
    const parents: Place[] = [];
    let parent = this.byId.get(id)?.parent ?? null;

    while (parent !== null) {
      const place = this.byId.get(parent);

      if (place === undefined) break;

      parents.push(place);
      parent = place.parent;
    }

    return parents;
  }

  pointOf(id: PlaceId): Point | undefined {
    const place = this.byId.get(id);

    if (place?.kind === "todoConcelho" || place?.kind === "freguesiaPorIdentificar") {
      return this.points.get(place.parent ?? "");
    }

    return this.points.get(id);
  }

  distritoPoints(distritoId: PlaceId): readonly Point[] {
    return this.pointsOfDistrito.get(distritoId) ?? [];
  }

  findDistrito(name: string): Place | undefined {
    return this.distritoByKey.get(distritoKey(name));
  }

  findConcelho(distritoId: PlaceId, name: string): Place | undefined {
    return this.concelhoByKey.get(`${distritoId}|${concelhoKey(name)}`);
  }

  findFreguesia(concelhoId: PlaceId, name: string): Place | undefined {
    const concelho = this.byId.get(concelhoId);

    if (concelho?.kind !== "concelho") return undefined;

    for (const key of freguesiaKeys(name, concelho.name)) {
      const found = this.freguesiaByKey.get(`${concelhoId}|${key}`);

      if (found !== undefined) return found;
    }

    return undefined;
  }

  private add(place: Place) {
    if (this.byId.has(place.id)) throw new Error(`The place id ${place.id} is used twice.`);

    this.byId.set(place.id, Object.freeze(place));

    if (place.parent !== null) {
      const siblings = this.children.get(place.parent) ?? [];

      siblings.push(place);
      this.children.set(place.parent, siblings);
    }
  }

  private index(index: Map<string, Place>, key: string, place: Place) {
    if (index.has(key)) throw new Error(`Two places share the name key «${key}»: ${place.id}.`);

    index.set(key, place);
  }

  private requireKnown(id: PlaceId, what: string) {
    if (!this.byId.has(id)) throw new Error(`${what} names the unknown distrito ${id}.`);
  }
}
