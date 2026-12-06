import { categorias, POR_CLASSIFICAR, type CategoriaOfCpv } from "@prumod/shared/categorias";
import { DiscoveryView, filterEstados } from "../../src/shared/modules/discovery/discovery.js";
import type { FiltersPatch, FilterEstado } from "../../src/shared/modules/discovery/discovery.js";
import { fields, isoDate, kilometres } from "./tables.js";
import { winterInstant } from "./discoveryWorld.js";
import type { DiscoveryWorld } from "./discoveryWorld.js";

const estadoByLabel = new Map<string, FilterEstado>([
  ["Aberto", "aberto"],
  ["Prazo terminado", "prazoTerminado"],
  ["Intenção de cancelamento", "intencaoCancelamento"],
]);

/** «Aberto, Prazo terminado» → the estados; «nenhum» → none marked. */
export function estadosOf(text: string) {
  if (text === "nenhum") return [];

  return text.split(", ").map((label) => {
    const estado = estadoByLabel.get(label);

    if (estado === undefined || !filterEstados.includes(estado))
      throw new Error("Unknown estado: " + label);

    return estado;
  });
}

/** «1.ª Edifícios e património construído, Por classificar» → the filter categoria ids; «nenhuma» → []. */
export function categoriasOf(text: string): CategoriaOfCpv[] {
  if (text === "nenhuma") return [];

  return text.split(", ").map((label) => {
    if (label === "Por classificar") return POR_CLASSIFICAR;

    const found = categorias.find(
      (categoria) => categoria.name === label || `${categoria.id}.ª ${categoria.name}` === label,
    );

    if (found === undefined) throw new Error("Unknown categoria: " + label);

    return found.id;
  });
}

function eurosEnd(value: string | undefined) {
  if (value === undefined || value === "sem limite") return undefined;

  return Number(value.replace(/[^\d.-]/g, ""));
}

function range(table: ReturnType<typeof fields>, fromField: string, toField: string) {
  const from = table.find(fromField);
  const to = table.find(toField);

  return {
    from: from === undefined || from === "sem limite" ? undefined : isoDate(from),
    to: to === undefined || to === "sem limite" ? undefined : isoDate(to),
  };
}

/** The two-column «filtro | valor» table of the filter steps, as the change it asks for. */
export function patchOf(rows: readonly Readonly<Record<string, string>>[]): FiltersPatch {
  const table = fields(rows);
  const patch: { -readonly [K in keyof FiltersPatch]: FiltersPatch[K] } = {};

  const distance = table.find("distância");

  if (distance !== undefined) patch.distanceKm = kilometres(distance);

  if (table.find("publicação de") !== undefined || table.find("publicação até") !== undefined)
    patch.publicationDate = range(table, "publicação de", "publicação até");

  if (
    table.find("prazo de entrega de") !== undefined ||
    table.find("prazo de entrega até") !== undefined
  )
    patch.deadline = range(table, "prazo de entrega de", "prazo de entrega até");

  const estado = table.find("estado");

  if (estado !== undefined) patch.estado = estadosOf(estado);

  if (table.find("valor mínimo") !== undefined || table.find("valor máximo") !== undefined) {
    patch.valor = {
      min: eurosEnd(table.find("valor mínimo")),
      max: eurosEnd(table.find("valor máximo")),
    };
  }

  const categoria = table.find("categoria");

  if (categoria !== undefined) patch.categorias = categoriasOf(categoria);

  return patch;
}

/** The person changes the filters of the view the world keeps. */
export function applyFilters(
  world: DiscoveryWorld,
  rows: readonly Readonly<Record<string, string>>[],
) {
  const patch = { ...patchOf(rows) };
  const entidade = fields(rows).find("entidade adjudicante");

  if (entidade !== undefined) {
    patch.entidadeIds =
      entidade === "nenhuma" ? [] : entidade.split(", ").map((name) => world.entidadeIdOf(name));
  }

  world.view = DiscoveryView.withFilters(world.view, patch, world.company.radius);
}

/** «14/12/2026 17:00» → that Lisbon winter instant; «não indicado» → null. */
export function deadlineOf(text: string) {
  if (text === "não indicado") return null;

  const [date, time] = text.split(" ");
  const [day, month] = (date ?? "").split("/").map(Number);
  const [hour, minute] = (time ?? "").split(":").map(Number);

  return winterInstant(day!, month!, hour!, minute!);
}
