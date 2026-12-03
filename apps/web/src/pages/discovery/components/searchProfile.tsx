import { presentSearchProfile } from "../domain/searchProfile.js";
import type { SearchProfile } from "../domain/searchProfile.js";

const fields = [
  ["Nome", "nome"],
  ["Localização", "localizacao"],
  ["Raio", "raio"],
  ["Alvará", "alvara"],
] as const;

// The profile the search uses: always present on the discovery screen (PRD story 2).
export function SearchProfileHeader({ profile }: { profile: SearchProfile }) {
  const view = presentSearchProfile(profile);

  return (
    <dl
      aria-label="Perfil da empresa"
      className="mb-4 grid gap-x-8 gap-y-2 rounded-lg border border-line bg-panel px-4 py-3 sm:grid-cols-4"
    >
      {fields.map(([label, key]) => (
        <div key={key} className="min-w-0">
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="m-0 font-semibold">{view[key]}</dd>
        </div>
      ))}
    </dl>
  );
}
