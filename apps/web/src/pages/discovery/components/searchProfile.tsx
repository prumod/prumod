import { Link } from "@tanstack/react-router";
import type { SearchProfile } from "../../../shared/modules/discovery/discovery.js";
import { SearchProfileViewModel } from "../viewModels/searchProfile.viewModel.js";

const fields = [
  ["Nome", "nome"],
  ["Localização", "localizacao"],
  ["Raio", "raio"],
  ["Alvará", "alvara"],
] as const;

// The profile the search uses: always present on the discovery screen (PRD story 2).
export function SearchProfileHeader({ profile }: { profile: SearchProfile }) {
  const view = SearchProfileViewModel.fromDomain(profile);

  return (
    <div data-size-name="profile" className="mb-4 rounded-lg border border-line bg-panel px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <dl
          aria-label="Perfil da empresa"
          className="m-0 grid flex-1 gap-x-8 gap-y-2 sm:grid-cols-4"
        >
          {fields.map(([label, key]) => (
            <div key={key} className="min-w-0">
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="m-0 font-semibold">{view[key]}</dd>
            </div>
          ))}
        </dl>
        <Link
          to="/empresa"
          className="shrink-0 rounded-md border border-line bg-panel2 px-3 py-1.5 text-xs font-medium text-fg no-underline hover:bg-accent-soft"
        >
          Editar perfil
        </Link>
      </div>
    </div>
  );
}
