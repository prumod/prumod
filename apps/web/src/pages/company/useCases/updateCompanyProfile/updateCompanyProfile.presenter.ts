import type { DataChange } from "../../../../shared/actions/actions.js";

const fieldLabels = new Map([
  ["name", "nome"],
  ["morada", "morada"],
  ["radiusKm", "raio"],
  ["alvara", "alvará"],
]);

function joinLabels(labels: readonly string[]) {
  if (labels.length <= 1) return labels.join("");

  return `${labels.slice(0, -1).join(", ")} e ${labels.at(-1)}`;
}

/** Writes the Portuguese summary of an applied company profile update. */
export function presentUpdateCompanyProfileStep(changes: readonly DataChange[]): string {
  if (changes.length === 0) return "O perfil da empresa não tem alterações para guardar.";

  const labels = changes.map((change) => fieldLabels.get(change.field) ?? change.field);

  return `Perfil da empresa atualizado (${joinLabels(labels)}).`;
}
