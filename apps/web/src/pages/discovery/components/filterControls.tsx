import { useState } from "react";
import {
  DiscoveryView,
  filterEstados,
  sorts,
} from "../../../shared/modules/discovery/discovery.js";
import type {
  DateRange,
  DiscoverySearch,
  FilterEstado,
  Sort,
} from "../../../shared/modules/discovery/discovery.js";

const estadoLabels = {
  aberto: "Aberto",
  prazoTerminado: "Prazo terminado",
  intencaoCancelamento: "Intenção de cancelamento",
} as const satisfies Record<FilterEstado, string>;

const sortLabels = {
  publicationDate: "Data de publicação",
  deadline: "Prazo de entrega",
} as const satisfies Record<Sort, string>;

// The panel of initial-visual's «Filtros»: a field is a label with its value, then the control.
const field = "min-w-40 flex-[1_1_180px]";

// The base rules give every label, input, form and button a roomy look; the panel is compact.
const fieldLabel = "mx-0 mt-0 mb-1 flex items-baseline justify-between text-xs font-semibold";

const input =
  "h-8 w-full rounded-[7px] border border-line bg-panel2 px-2.5 py-0 text-xs focus:border-accent";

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
  id: string;
  label: string;
  value: string | undefined;
  onChange: (text: string) => void;
}) {
  const [shown, setShown] = useMirrored(props.value ?? "");

  return (
    <div className={field}>
      <label htmlFor={props.id} className={fieldLabel}>
        {props.label}
      </label>
      <input
        id={props.id}
        type="date"
        className={input}
        value={shown}
        onChange={(event) => {
          setShown(event.target.value);
          props.onChange(event.target.value);
        }}
      />
    </div>
  );
}

/** A change to the view. The page applies it to the latest view, not to the one this render saw. */
export type ViewChange = (latest: DiscoveryView) => DiscoveryView;

/**
 * The controls of the filters and the sort: each change is a function from the latest view to the
 * next, so two quick changes to different controls both land. The distance goes from 1 km to the radius and starts at the radius.
 */
export function FilterControls(props: {
  search: DiscoverySearch;
  radiusKm: number;
  onChange: (change: ViewChange) => void;
}) {
  const { search, radiusKm, onChange } = props;
  const radius = radiusKm;
  const [km, setKm] = useMirrored(Math.min(search.distanceKm ?? radiusKm, radiusKm));
  const [estados, setEstados] = useMirrored(search.estado);
  const [sort, setSort] = useMirrored(search.sort);

  return (
    <form
      aria-label="Filtros"
      className="mt-0 mb-4 flex max-w-none flex-wrap gap-x-3.5 gap-y-2.5 rounded-lg border border-line bg-panel p-3"
      onSubmit={(event) => event.preventDefault()}
    >
      <div className="flex basis-full items-center justify-between">
        <h2 className="m-0 text-sm">Filtros</h2>
        <button
          type="button"
          className="mt-0 cursor-pointer rounded-[7px] border border-line bg-panel2 px-[7px] py-0.5 text-xs text-fg hover:border-accent"
          onClick={() => onChange((latest) => DiscoveryView.clearFilters(latest))}
        >
          Limpar filtros
        </button>
      </div>
      <div className={field}>
        <div className={fieldLabel}>
          <label htmlFor="distance-km">Distância até</label>
          <output htmlFor="distance-km">{km} km</output>
        </div>
        <input
          id="distance-km"
          type="range"
          min={1}
          max={radiusKm}
          step={1}
          value={km}
          aria-valuetext={`${km} km`}
          className="my-0.5 w-full border-0 bg-transparent p-0 accent-accent"
          onChange={(event) => {
            const next = Number(event.target.value);

            setKm(next);
            onChange((latest) => DiscoveryView.withFilters(latest, { distanceKm: next }, radius));
          }}
        />
        <div className="flex justify-between text-xs text-muted" aria-hidden="true">
          <span>1</span>
          <span>{radiusKm} km, o raio</span>
        </div>
      </div>
      <DateField
        id="publication-from"
        label="Publicação de"
        value={search.publicationDate.from}
        onChange={(text) =>
          onChange((latest) =>
            DiscoveryView.withFilters(
              latest,
              { publicationDate: withEnd(latest.search.publicationDate, "from", text) },
              radius,
            ),
          )
        }
      />
      <DateField
        id="publication-to"
        label="Publicação até"
        value={search.publicationDate.to}
        onChange={(text) =>
          onChange((latest) =>
            DiscoveryView.withFilters(
              latest,
              { publicationDate: withEnd(latest.search.publicationDate, "to", text) },
              radius,
            ),
          )
        }
      />
      <DateField
        id="deadline-from"
        label="Prazo de entrega de"
        value={search.deadline.from}
        onChange={(text) =>
          onChange((latest) =>
            DiscoveryView.withFilters(
              latest,
              { deadline: withEnd(latest.search.deadline, "from", text) },
              radius,
            ),
          )
        }
      />
      <DateField
        id="deadline-to"
        label="Prazo de entrega até"
        value={search.deadline.to}
        onChange={(text) =>
          onChange((latest) =>
            DiscoveryView.withFilters(
              latest,
              { deadline: withEnd(latest.search.deadline, "to", text) },
              radius,
            ),
          )
        }
      />
      <fieldset className={`${field} m-0 border-0 p-0`}>
        <legend className={`${fieldLabel} w-full p-0`}>Estado</legend>
        <div className="grid gap-1 text-xs">
          {filterEstados.map((estado) => (
            <label key={estado} className="m-0 flex items-center gap-2 font-normal">
              <input
                type="checkbox"
                className="m-0 inline-block w-auto p-0 accent-accent"
                checked={estados.includes(estado)}
                onChange={(event) => {
                  const toggled = (marked: readonly FilterEstado[]) =>
                    event.target.checked
                      ? [...marked, estado]
                      : marked.filter((each) => each !== estado);

                  setEstados(toggled(estados));
                  onChange((latest) =>
                    DiscoveryView.withFilters(
                      latest,
                      { estado: toggled(latest.search.estado) },
                      radius,
                    ),
                  );
                }}
              />
              {estadoLabels[estado]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className={field}>
        <label htmlFor="sort" className={fieldLabel}>
          Ordenar por
        </label>
        <select
          id="sort"
          className={input}
          value={sort}
          onChange={(event) => {
            const next = sorts.find((each) => each === event.target.value);

            if (next === undefined) return;

            setSort(next);
            onChange((latest) => DiscoveryView.withSort(latest, next));
          }}
        >
          {sorts.map((each) => (
            <option key={each} value={each}>
              {sortLabels[each]}
            </option>
          ))}
        </select>
      </div>
    </form>
  );
}
