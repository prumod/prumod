import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { AlvaraEntry } from "../../shared/modules/company/company.js";
import { usePageHints } from "../../shared/account/pageHints.js";
import { Placeholder, barsForValues } from "../../shared/placeholder/placeholder.js";
import { defaultSearch } from "../../shared/modules/discovery/discovery.js";
import { AlvaraEditor } from "./components/alvaraEditor.js";
import {
  getCompanyProfile,
  updateCompanyProfile,
  type CompanyProfileOutputDto,
} from "../../shared/modules/company/useCases/updateCompanyProfile/updateCompanyProfile.controller.js";
import { CompanyProfileViewModel } from "./viewModels/companyProfile.viewModel.js";

const primaryButton =
  "cursor-pointer rounded-md border border-accent bg-accent px-4 py-2 font-medium text-onaccent";

const secondaryLink =
  "inline-flex items-center rounded-md border border-line bg-panel px-3 py-1.5 text-xs font-medium text-fg no-underline hover:bg-panel2";

type CompanyProfilePatchPayload = {
  name?: string;
  morada?: string;
  radiusKm?: number;
  alvara?: AlvaraEntry[];
};

function sameAlvara(one: readonly AlvaraEntry[], other: readonly AlvaraEntry[]) {
  if (one.length !== other.length) return false;

  const bySubcategoria = new Map(other.map((entry) => [entry.subcategoria, entry.classe]));

  return one.every((entry) => bySubcategoria.get(entry.subcategoria) === entry.classe);
}

const signInFirst = "Inicie sessão para aceder ao perfil da empresa.";

// The form's own fields hold no text until the profile arrives.
const unreadProfile: CompanyProfileOutputDto = {
  name: "",
  morada: "",
  locationLabel: "Localização",
  radiusKm: 50,
  alvara: [],
};

function errorMessageFrom(error: Error | Response) {
  if (error instanceof Response) {
    if (error.status === 401) return signInFirst;

    if (error.status === 403) return "O seu acesso ainda não está aprovado.";
  }

  return "Não foi possível carregar o perfil da empresa.";
}

function ProfileUnavailable({ message }: { message: string }) {
  return (
    <section className="max-w-xl rounded-lg border border-line bg-panel p-5">
      <p role="alert" className="mt-0">
        {message}
      </p>
      <Link to="/" search={defaultSearch} className={secondaryLink}>
        Voltar ao início
      </Link>
    </section>
  );
}

export function CompanyProfilePage() {
  const queryClient = useQueryClient();
  // A read-only stage (testing, demo) shows the profile and refuses to save it.
  const { stage, hasSessionCookie } = usePageHints();
  const writable = !stage.readOnly;

  const profileQuery = useQuery({
    queryKey: ["companyProfile"],
    queryFn: () => getCompanyProfile(),
    retry: false,
  });

  if (profileQuery.isPending)
    return (
      <Placeholder label="A carregar o perfil da empresa…">
        {hasSessionCookie ? (
          <div className={barsForValues}>
            <CompanyProfileForm profile={unreadProfile} writable={writable} onSaved={() => {}} />
          </div>
        ) : (
          <div className="invisible">
            <ProfileUnavailable message={signInFirst} />
          </div>
        )}
      </Placeholder>
    );

  if (profileQuery.isError) {
    return <ProfileUnavailable message={errorMessageFrom(profileQuery.error)} />;
  }

  return (
    <CompanyProfileForm
      profile={profileQuery.data}
      writable={writable}
      onSaved={(updated) => {
        queryClient.setQueryData(["companyProfile"], updated);
        void queryClient.invalidateQueries({ queryKey: ["listLotes"] });
        // A consulta answered under the old radius, shown or refused, is not true under the new one.
        queryClient.removeQueries({ queryKey: ["getConcurso"] });
      }}
    />
  );
}

function CompanyProfileForm({
  profile,
  writable,
  onSaved,
}: {
  readonly profile: CompanyProfileOutputDto;
  /** False on a read-only stage, or until the server says: the fields are then disabled, with no «Guardar perfil». */
  readonly writable: boolean;
  readonly onSaved: (updated: CompanyProfileOutputDto) => void;
}) {
  // One view model per answer: the fields below reset when it changes.
  const initial = useMemo(() => CompanyProfileViewModel.fromDto(profile), [profile]);

  const [name, setName] = useState(initial.name);
  const [morada, setMorada] = useState(initial.morada);
  const [radiusText, setRadiusText] = useState(String(initial.radiusKm));
  const [alvara, setAlvara] = useState<AlvaraEntry[]>([...initial.alvara]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setName(initial.name);
    setMorada(initial.morada);
    setRadiusText(String(initial.radiusKm));
    setAlvara([...initial.alvara]);
  }, [initial]);

  const saveMutation = useMutation({
    mutationFn: (payload: CompanyProfilePatchPayload) => updateCompanyProfile({ data: payload }),
    onSuccess(response) {
      setErrorMessage(null);
      setStatusMessage(response.message);
      onSaved(response.profile);
    },
    onError() {
      setStatusMessage(null);
      setErrorMessage("Não foi possível guardar o perfil da empresa. Verifique os dados.");
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatusMessage(null);
    setErrorMessage(null);

    const trimmedName = name.trim();
    const trimmedMorada = morada.trim();
    const parsedRadius = Number(radiusText);

    if (trimmedName.length === 0) {
      setErrorMessage("Indique o nome da empresa.");

      return;
    }

    if (trimmedMorada.length === 0) {
      setErrorMessage("Indique a morada da empresa.");

      return;
    }

    if (!Number.isInteger(parsedRadius) || parsedRadius < 1 || parsedRadius > 200) {
      setErrorMessage("O raio de pesquisa deve ser um número inteiro entre 1 e 200 km.");

      return;
    }

    const payload: CompanyProfilePatchPayload = {};

    if (trimmedName !== initial.name) payload.name = trimmedName;

    if (trimmedMorada !== initial.morada) payload.morada = trimmedMorada;

    if (parsedRadius !== initial.radiusKm) payload.radiusKm = parsedRadius;

    if (!sameAlvara(alvara, initial.alvara)) payload.alvara = alvara;

    saveMutation.mutate(payload);
  }

  return (
    <section aria-labelledby="company-profile-title" className="w-full">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 id="company-profile-title" className="mb-1 text-xl font-semibold">
            Perfil da empresa
          </h1>
          <p className="m-0 text-xs text-muted">
            O perfil define o raio e o alvará usados na descoberta de concursos.
          </p>
        </div>
        <Link to="/" search={defaultSearch} className={secondaryLink}>
          Voltar à descoberta
        </Link>
      </div>

      <dl
        aria-label="Localização da instalação"
        className="mb-5 flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-line bg-panel2 px-4 py-3"
      >
        <div>
          <dt className="text-xs text-muted">Localização</dt>
          <dd className="m-0 font-semibold">{initial.locationLabel}</dd>
        </div>
        <p className="m-0 text-xs text-muted">
          Fixada na instalação; a distância dos lotes é medida a partir deste ponto.
        </p>
      </dl>

      <form onSubmit={handleSubmit} className="mt-0 max-w-none" noValidate>
        <fieldset disabled={!writable} className="m-0 min-w-0 border-0 p-0">
          <div className="grid gap-4 rounded-lg border border-line bg-panel p-5 sm:grid-cols-2">
            <div>
              <label htmlFor="company-name" className="mt-0 mb-1.5 text-xs">
                Nome
              </label>
              <input
                id="company-name"
                name="name"
                type="text"
                required
                maxLength={200}
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="border-line bg-panel px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="company-radius" className="mt-0 mb-1.5 text-xs">
                Raio de pesquisa (km)
              </label>
              <input
                id="company-radius"
                name="radiusKm"
                type="number"
                min={1}
                max={200}
                step={1}
                required
                value={radiusText}
                onChange={(event) => setRadiusText(event.target.value)}
                className="border-line bg-panel px-3 py-2 font-mono text-sm"
              />
              <p className="mt-1 mb-0 text-xs text-muted">Número inteiro de 1 a 200 km.</p>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="company-morada" className="mt-0 mb-1.5 text-xs">
                Morada
              </label>
              <input
                id="company-morada"
                name="morada"
                type="text"
                required
                maxLength={500}
                value={morada}
                onChange={(event) => setMorada(event.target.value)}
                className="border-line bg-panel px-3 py-2 text-sm"
              />
            </div>
          </div>

          <AlvaraEditor value={alvara} onChange={setAlvara} />
        </fieldset>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-4">
          {writable ? (
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className={`mt-0 ${primaryButton}`}
            >
              {saveMutation.isPending ? "A guardar…" : "Guardar perfil"}
            </button>
          ) : null}

          {statusMessage ? (
            <p role="status" className="m-0 text-sm">
              {statusMessage}
            </p>
          ) : null}

          {errorMessage ? (
            <p role="alert" className="m-0 text-sm">
              {errorMessage}
            </p>
          ) : null}
        </div>
      </form>
    </section>
  );
}
