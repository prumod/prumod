import type { DataChange, DataChangeText } from "../../../../actions/actions.js";
import { Alvara, type AlvaraEntry } from "../../domain/Alvara.value.js";
import type { Company, CompanyFieldChange } from "../../domain/Company.entity.js";
import type {
  CompanyProfileFormInputDto,
  UpdateCompanyProfileInputDto,
} from "./updateCompanyProfile.schema.js";

export const companyFieldLabels = new Map([
  ["name", "nome"],
  ["morada", "morada"],
  ["radiusKm", "raio"],
  ["alvara", "alvará"],
]);

/** The page's form as an update of the company as it is now, with the person's alvará edit applied to it. */
export function profileInputOf(
  company: Company,
  { alvara, ...fields }: CompanyProfileFormInputDto,
): UpdateCompanyProfileInputDto {
  if (alvara === undefined) return fields;

  const { before, after } = alvara;

  return {
    ...fields,
    alvara: [
      ...Alvara.edited(company.alvara, {
        before: Alvara.make(before).entries,
        after: Alvara.make(after).entries,
      }).entries,
    ],
  };
}

function joinLabels(labels: readonly string[]) {
  if (labels.length <= 1) return labels.join("");

  return `${labels.slice(0, -1).join(", ")} e ${labels.at(-1)}`;
}

/** Writes the Portuguese summary of an applied company profile update. */
export function presentUpdateCompanyProfileStep(changes: readonly DataChange[]): string {
  if (changes.length === 0) return "O perfil da empresa não tem alterações para guardar.";

  const labels = changes.map((change) => companyFieldLabels.get(change.field) ?? change.field);

  return `Perfil da empresa atualizado (${joinLabels(labels)}).`;
}

/** The text of a pending profile update, before the person confirms it. */
export function presentUpdateCompanyProfilePending(changes: readonly DataChange[]): string {
  const labels = changes.map((change) => companyFieldLabels.get(change.field) ?? change.field);

  return `Atualizar o perfil da empresa (${joinLabels(labels)}).`;
}

function presentAlvara(entries: readonly AlvaraEntry[]): DataChangeText {
  const text = entries.map((entry) => `${entry.subcategoria} (classe ${entry.classe})`);

  return { text: text.length === 0 ? "sem alvará" : text.join(", ") };
}

/** A company field's old and new value as the step shows them: «50 km», «1.2 (classe 4)», «sem alvará». */
export function presentCompanyChange(change: CompanyFieldChange) {
  const label = companyFieldLabels.get(change.field) ?? change.field;

  switch (change.field) {
    case "radiusKm":
      return {
        label,
        from: { text: `${change.oldValue} km` },
        to: { text: `${change.newValue} km` },
      };
    case "alvara":
      return {
        label,
        from: presentAlvara(change.oldValue),
        to: presentAlvara(change.newValue),
      };
    default:
      return { label, from: { text: change.oldValue }, to: { text: change.newValue } };
  }
}
