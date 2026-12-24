import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
} from "@ui-sdk/react/autocomplete";
import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";
import { useState } from "react";
import type { CategoriaOfCpv } from "@prumod/shared/categorias";
import {
  DiscoveryView,
  categoriaFilterLabel,
  filterCategorias,
  filterEstados,
  formatCount,
  formatEuros,
  isValorInverted,
  sorts,
} from "../../../shared/modules/discovery/discovery.js";
import type {
  DateRange,
  DiscoverySearch,
  EntidadeOption,
  FilterEstado,
  Sort,
  ValorRange,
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

const VALOR_SUGGESTIONS = [50_000, 100_000, 200_000, 500_000] as const;

// The panel of initial-visual's «Filtros»: a field is a label with its value, then the control.
const field = "min-w-40 flex-[1_1_180px]";

// The base rules give every label, input, form and button a roomy look; the panel is compact.
const fieldLabel = "mx-0 mt-0 mb-1 flex items-baseline justify-between gap-2 text-xs font-semibold";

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

function withValorEnd(
  range: ValorRange,
  end: keyof ValorRange,
  amount: number | undefined,
): ValorRange {
  const { [end]: _replaced, ...others } = range;

  return amount === undefined ? others : { ...others, [end]: amount };
}

function parseWholeEuros(text: string): number | undefined {
  const stripped = text.replace(/[\s\u00a0€]/g, "");

  if (stripped === "" || !/^\d+$/.test(stripped)) return undefined;

  const value = Number(stripped);

  return Number.isSafeInteger(value) ? value : undefined;
}

function formatValorEnd(amount: number | undefined): string {
  return amount === undefined ? "" : formatEuros(amount * 100);
}

function valorSummary(valor: ValorRange): string {
  if (valor.min === undefined && valor.max === undefined) return "qualquer";

  const left = valor.min === undefined ? "0 €" : formatEuros(valor.min * 100);
  const right = valor.max === undefined ? "∞" : formatEuros(valor.max * 100);

  return `${left} – ${right}`;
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

/** What the valor field says when it cannot read its text as a whole number of euros. */
const UNREADABLE_VALOR = "Valor não reconhecido: escreva só algarismos, em euros inteiros.";

/** Text that is not empty and is not a whole number of euros, such as «100.000» or «100,5». */
function isUnreadableValor(text: string): boolean {
  return text.trim() !== "" && parseWholeEuros(text) === undefined;
}

function ValorEndField(props: {
  id: string;
  placeholder: string;
  ariaLabel: string;
  listLabel: string;
  value: number | undefined;
  onChange: (amount: number | undefined) => void;
}) {
  const [state, setState] = useState(() => ({
    propValue: props.value,
    text: formatValorEnd(props.value),
  }));

  if (state.propValue !== props.value) {
    const nextText =
      parseWholeEuros(state.text) === props.value ? state.text : formatValorEnd(props.value);

    setState({ propValue: props.value, text: nextText });
  }

  const unreadable = isUnreadableValor(state.text);
  const messageId = `${props.id}-unreadable`;

  // An unreadable text changes no end: the field says why, and the end that was applied stays.
  return (
    <div className="grid gap-1">
      <Autocomplete
        openOnFocus
        filter={false}
        value={state.text}
        onValueChange={(next) => {
          setState({ propValue: props.value, text: next });

          // A blank field clears the end and a whole number sets it. Text that is neither leaves the
          // end that is applied as it is; the message under the field says so.
          if (isUnreadableValor(next)) return;

          const amount = parseWholeEuros(next);

          // Only a new end changes the filters: a change of filters also closes the comparison.
          if (amount !== props.value) props.onChange(amount);
        }}
      >
        <AutocompleteInput
          id={props.id}
          inputMode="numeric"
          placeholder={props.placeholder}
          aria-label={props.ariaLabel}
          aria-invalid={unreadable}
          aria-describedby={unreadable ? messageId : undefined}
          className={`${input} font-mono tabular-nums`}
        />
        <AutocompleteContent
          side="bottom"
          align="start"
          sideOffset={4}
          className="z-20 min-w-(--anchor-width) rounded-lg border border-line bg-panel p-1 text-xs text-fg shadow-md"
        >
          <AutocompleteList aria-label={props.listLabel}>
            {VALOR_SUGGESTIONS.map((amount) => {
              const label = formatEuros(amount * 100);

              return (
                <AutocompleteItem
                  key={amount}
                  value={label}
                  className="min-h-0 cursor-pointer rounded-[5px] px-2 py-1 font-mono text-xs tabular-nums text-fg data-highlighted:bg-accent-soft data-highlighted:text-accent"
                >
                  {label}
                </AutocompleteItem>
              );
            })}
          </AutocompleteList>
        </AutocompleteContent>
      </Autocomplete>
      {unreadable ? (
        <p id={messageId} className="text-xs text-amber">
          {UNREADABLE_VALOR}
        </p>
      ) : null}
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
  entidadeOptions: readonly EntidadeOption[];
  categoriaOptions: readonly CategoriaOfCpv[];
  onChange: (change: ViewChange) => void;
}) {
  const { search, radiusKm, entidadeOptions, categoriaOptions, onChange } = props;
  const radius = radiusKm;
  const [km, setKm] = useMirrored(Math.min(search.distanceKm ?? radiusKm, radiusKm));
  const [estados, setEstados] = useMirrored(search.estado);
  const [valor, setValor] = useMirrored(search.valor);
  const [entidadeIds, setEntidadeIds] = useMirrored(search.entidadeIds);
  const [selectedCategorias, setSelectedCategorias] = useMirrored(search.categorias);
  const [sort, setSort] = useMirrored(search.sort);

  const valorInverted = isValorInverted(valor);

  return (
    <form
      aria-label="Filtros"
      data-size-name="filters"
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
      <div className="min-w-64 flex-[1_1_260px]">
        <div className={fieldLabel}>
          <span className="whitespace-nowrap">Valor anunciado</span>
          <output
            htmlFor="valor-min valor-max"
            className="whitespace-nowrap font-mono font-normal tabular-nums text-muted"
          >
            {valorSummary(valor)}
          </output>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <ValorEndField
            id="valor-min"
            placeholder="Mín €"
            ariaLabel="Valor mínimo em euros"
            listLabel="Sugestões de valor mínimo"
            value={valor.min}
            onChange={(amount) => {
              const next = withValorEnd(valor, "min", amount);

              setValor(next);
              onChange((latest) =>
                DiscoveryView.withFilters(
                  latest,
                  { valor: withValorEnd(latest.search.valor, "min", amount) },
                  radius,
                ),
              );
            }}
          />
          <ValorEndField
            id="valor-max"
            placeholder="Máx €"
            ariaLabel="Valor máximo em euros"
            listLabel="Sugestões de valor máximo"
            value={valor.max}
            onChange={(amount) => {
              const next = withValorEnd(valor, "max", amount);

              setValor(next);
              onChange((latest) =>
                DiscoveryView.withFilters(
                  latest,
                  { valor: withValorEnd(latest.search.valor, "max", amount) },
                  radius,
                ),
              );
            }}
          />
        </div>
        {valorInverted ? (
          <p role="status" className="mt-1 mb-0 min-h-0 text-xs text-amber">
            O mínimo é superior ao máximo.
          </p>
        ) : null}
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
      <fieldset
        aria-label="Entidade adjudicante"
        className="m-0 min-w-52 flex-[1_1_240px] border-0 p-0"
      >
        <legend className={`${fieldLabel} w-full p-0`}>
          <span>Entidade adjudicante</span>
          <span className="font-normal text-muted">
            {entidadeIds.length === 0
              ? "todas"
              : `${entidadeIds.length} ${entidadeIds.length === 1 ? "escolhida" : "escolhidas"}`}
          </span>
        </legend>
        <div
          data-size-name="entidades"
          className="max-h-40 overflow-y-auto rounded-[7px] border border-line bg-panel2 p-1.5"
        >
          {entidadeOptions.length === 0 ? (
            <p className="m-0 px-1 py-0.5 text-xs text-muted">Nenhuma entidade</p>
          ) : (
            <div className="grid gap-0.5">
              {entidadeOptions.map((option) => (
                <label
                  key={option.id}
                  data-entidade-id={option.id}
                  className={`m-0 flex cursor-pointer items-center justify-between gap-2 rounded-[5px] px-1.5 py-0.5 text-xs font-normal hover:bg-panel ${option.lotes === 0 ? "text-muted" : ""}`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <input
                      type="checkbox"
                      aria-label={option.designacao}
                      className="m-0 inline-block w-auto shrink-0 p-0 accent-accent"
                      checked={entidadeIds.includes(option.id)}
                      onChange={(event) => {
                        const toggled = (marked: readonly string[]) =>
                          event.target.checked
                            ? [...marked, option.id]
                            : marked.filter((each) => each !== option.id);

                        setEntidadeIds(toggled(entidadeIds));
                        onChange((latest) =>
                          DiscoveryView.withFilters(
                            latest,
                            { entidadeIds: toggled(latest.search.entidadeIds) },
                            radius,
                          ),
                        );
                      }}
                    />
                    <span className="truncate">{option.designacao}</span>
                  </span>
                  <span className="shrink-0 font-mono text-xs tabular-nums text-muted">
                    {formatCount(option.lotes)}
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>
      </fieldset>
      <div className="basis-full">
        <div className={fieldLabel}>
          <span id="categoria-filter-label">Categoria</span>
          <span className="font-normal text-muted">
            {selectedCategorias.length === 0
              ? "todas"
              : `${selectedCategorias.length} ${selectedCategorias.length === 1 ? "escolhida" : "escolhidas"}`}
          </span>
        </div>
        <ToggleGroup
          multiple
          aria-labelledby="categoria-filter-label"
          className="flex flex-wrap gap-1.5 pl-0"
          value={selectedCategorias}
          onValueChange={(next) => {
            const valid = filterCategorias.filter((each) => next.includes(each));

            setSelectedCategorias(valid);
            onChange((latest) => DiscoveryView.withFilters(latest, { categorias: valid }, radius));
          }}
        >
          {categoriaOptions.map((categoria) => (
            <Toggle
              key={categoria}
              value={categoria}
              className="ms-0 mt-0 cursor-pointer rounded-[6px] border border-line bg-panel2 px-2.5 py-1 text-left text-xs font-normal text-muted hover:border-accent data-pressed:border-accent data-pressed:bg-accent-soft data-pressed:font-semibold data-pressed:text-accent"
            >
              {categoriaFilterLabel(categoria)}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>
    </form>
  );
}
