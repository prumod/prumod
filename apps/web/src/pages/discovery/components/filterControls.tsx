import { useState } from "react";
import { DiscoveryView, filterEstados, sorts } from "../discovery.js";
import type { DateRange, DiscoverySearch, FilterEstado, Sort } from "../discovery.js";

const estadoLabels = {
  aberto: "Aberto",
  prazoTerminado: "Prazo terminado",
  intencaoCancelamento: "Intenção de cancelamento",
} as const satisfies Record<FilterEstado, string>;

const sortLabels = {
  publicationDate: "Data de publicação",
  deadline: "Prazo de entrega",
} as const satisfies Record<Sort, string>;

const field = "grid gap-1 text-sm";
const input = "rounded-md border border-line bg-panel px-2 py-1";

/** The value of a control that the URL owns, kept locally so that a change shows at once. */
function useMirrored<T>(value: T) {
  const key = JSON.stringify(value);
  const [shown, setShown] = useState({ key, value });

  if (shown.key !== key) setShown({ key, value });

  return [shown.value, (next: T) => setShown({ key, value: next })] as const;
}

function withEnd(range: DateRange, end: keyof DateRange, text: string): DateRange {
  const { [end]: _replaced, ...others } = range;

  return text === "" ? others : { ...others, [end]: text };
}

function DateField(props: {
  label: string;
  value: string | undefined;
  onChange: (text: string) => void;
}) {
  const [shown, setShown] = useMirrored(props.value ?? "");

  return (
    <label className={field}>
      {props.label}
      <input
        type="date"
        className={input}
        value={shown}
        onChange={(event) => {
          setShown(event.target.value);
          props.onChange(event.target.value);
        }}
      />
    </label>
  );
}

/**
 * The controls of the filters and the sort: each change builds the next DiscoveryView, which the
 * page puts in the URL. The distance goes from 1 km to the radius and starts at the radius.
 */
export function FilterControls(props: {
  search: DiscoverySearch;
  radiusKm: number;
  onChange: (view: DiscoveryView) => void;
}) {
  const { search, radiusKm, onChange } = props;
  const view = DiscoveryView.of(search);
  const radius = { km: radiusKm };
  const [km, setKm] = useMirrored(Math.min(search.distanceKm ?? radiusKm, radiusKm));
  const [estados, setEstados] = useMirrored(search.estado);
  const [sort, setSort] = useMirrored(search.sort);

  return (
    <form
      aria-label="Filtros"
      className="mb-4 grid gap-4 rounded-lg border border-line bg-panel px-4 py-3 sm:grid-cols-2 lg:grid-cols-4"
      onSubmit={(event) => event.preventDefault()}
    >
      <div className={field}>
        <span className="flex justify-between">
          <label htmlFor="distance-km">Distância até</label>
          <output htmlFor="distance-km">{km} km</output>
        </span>
        <input
          id="distance-km"
          type="range"
          min={1}
          max={radiusKm}
          step={1}
          value={km}
          aria-valuetext={`${km} km`}
          onChange={(event) => {
            const next = Number(event.target.value);

            setKm(next);
            onChange(view.withFilters({ distanceKm: next }, radius));
          }}
        />
      </div>
      <DateField
        label="Publicação de"
        value={search.publicationDate.from}
        onChange={(text) =>
          onChange(
            view.withFilters(
              { publicationDate: withEnd(search.publicationDate, "from", text) },
              radius,
            ),
          )
        }
      />
      <DateField
        label="Publicação até"
        value={search.publicationDate.to}
        onChange={(text) =>
          onChange(
            view.withFilters(
              { publicationDate: withEnd(search.publicationDate, "to", text) },
              radius,
            ),
          )
        }
      />
      <DateField
        label="Prazo de entrega de"
        value={search.deadline.from}
        onChange={(text) =>
          onChange(view.withFilters({ deadline: withEnd(search.deadline, "from", text) }, radius))
        }
      />
      <DateField
        label="Prazo de entrega até"
        value={search.deadline.to}
        onChange={(text) =>
          onChange(view.withFilters({ deadline: withEnd(search.deadline, "to", text) }, radius))
        }
      />
      <fieldset className="m-0 grid gap-1 border-0 p-0 text-sm">
        <legend className="mb-1 p-0">Estado</legend>
        {filterEstados.map((estado) => (
          <label key={estado} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={estados.includes(estado)}
              onChange={(event) => {
                const next = event.target.checked
                  ? [...estados, estado]
                  : estados.filter((each) => each !== estado);

                setEstados(next);
                onChange(view.withFilters({ estado: next }, radius));
              }}
            />
            {estadoLabels[estado]}
          </label>
        ))}
      </fieldset>
      <label className={field}>
        Ordenar por
        <select
          className={input}
          value={sort}
          onChange={(event) => {
            const next = sorts.find((each) => each === event.target.value);

            if (next === undefined) return;

            setSort(next);
            onChange(view.withSort(next));
          }}
        >
          {sorts.map((each) => (
            <option key={each} value={each}>
              {sortLabels[each]}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="cursor-pointer self-end rounded-md border border-accent bg-transparent px-4 py-2 text-accent"
        onClick={() => onChange(view.clearFilters())}
      >
        Limpar filtros
      </button>
    </form>
  );
}
