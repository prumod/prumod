import { getRouteApi } from "@tanstack/react-router";
import { usePageHints } from "../../../shared/account/pageHints.js";
import { DiscoveryView } from "../../../shared/modules/discovery/discovery.js";
import { Placeholder, barsForValues } from "../../../shared/placeholder/placeholder.js";
import { rememberedHeight } from "../../../shared/rememberedSizes/rememberedSizes.js";
import { AssistantPanel } from "./assistantPanel.js";
import { DiscoveryLayout } from "./discoveryLayout.js";
import { FilterControls } from "./filterControls.js";
import { REMEMBERED_ROWS } from "./loteTable.js";
import { ComparisonPlaceholder, ConsultaPlaceholder } from "./openPanelPlaceholders.js";
import { SearchProfileHeader } from "./searchProfile.js";

const route = getRouteApi("/");

const expectedRadiusKm = 50;

const expectedProfile = {
  name: "Nome da empresa",
  locationLabel: "Localização",
  location: { latitude: 0, longitude: 0 },
  radiusKm: expectedRadiusKm,
  alvara: { subcategorias: 0, categorias: [] },
};

// More entidades than the filter's list shows at once, so the list has its full height.
const expectedEntidades = Array.from({ length: 8 }, (_, index) => ({
  id: String(index),
  designacao: "Entidade adjudicante",
  lotes: 1,
}));

const noop = () => {};

const bar = "block rounded bg-line";

// A framed part fills the height remembered for it, whatever its stand-in values would take.
const framed = "mb-4 [&>*]:mb-0 [&>*]:h-full [&>*]:overflow-hidden";

// The entidades' list is as tall as last time, so that the categorias below it stand where they will.
const entidadesHeight = "[&_[data-size-name=entidades]]:h-(--size-entidades)";

function RowPlaceholder({ index }: { index: number }) {
  return (
    <div
      className="overflow-hidden border-b border-line bg-panel2 px-2 py-4 [--row:18rem] lg:[--row:9.5rem]"
      style={{ height: rememberedHeight(`row-${index}`, "var(--row)") }}
    >
      <span className={`${bar} h-4 w-2/5`} />
      <span className={`${bar} mt-5 h-3 w-4/5`} />
      <span className={`${bar} mt-3 h-3 w-3/5`} />
    </div>
  );
}

/**
 * The discovery while the sign-in gate or the listing loads. It has the loaded page's parts, in the
 * same order and with the same heights: those it had last time on this device, or its own.
 */
export function DiscoveryPlaceholder() {
  const { stage } = usePageHints();
  const view = DiscoveryView.make(route.useSearch());
  const { consultaId, comparisonLoteIds } = view.search;
  const writable = !stage.readOnly;

  return (
    <Placeholder label="A carregar os lotes…">
      <DiscoveryLayout
        options={writable ? <span className="size-9" /> : null}
        assistant={
          writable || stage.demoAssistant ? (
            <AssistantPanel loading demo={stage.demoAssistant} view={view} onShow={noop} />
          ) : null
        }
      >
        <div
          className={`${framed} ${barsForValues}`}
          style={{ height: rememberedHeight("profile") }}
        >
          <SearchProfileHeader profile={expectedProfile} />
        </div>
        {consultaId === undefined ? null : (
          <ConsultaPlaceholder concursoId={consultaId} group={undefined} writable={writable} />
        )}
        {comparisonLoteIds === undefined ? null : (
          <ComparisonPlaceholder loteIds={comparisonLoteIds} groups={[]} />
        )}
        <div
          className={`${framed} ${entidadesHeight} ${barsForValues} [&>form]:content-start [&_[aria-hidden]]:text-transparent [&_[data-entidade-id]_span]:text-transparent`}
          style={{ height: rememberedHeight("filters") }}
        >
          <FilterControls
            search={view.search}
            radiusKm={expectedRadiusKm}
            entidadeOptions={expectedEntidades}
            categoriaOptions={["porClassificar"]}
            onChange={noop}
          />
        </div>
        <div
          data-size-name="places"
          className="mb-4 min-h-[22px]"
          style={{ height: rememberedHeight("places") }}
        >
          <span className={`${bar} h-[22px] w-14`} />
        </div>
        <div className="h-6">
          <span className={`${bar} h-4 w-16`} />
        </div>
        <div
          className="overflow-hidden rounded-lg border border-line bg-panel"
          style={{
            height: rememberedHeight("table"),
            marginTop: rememberedHeight("table-gap", "0.5rem"),
          }}
        >
          {Array.from({ length: REMEMBERED_ROWS }, (_, index) => (
            <RowPlaceholder key={index} index={index} />
          ))}
        </div>
      </DiscoveryLayout>
    </Placeholder>
  );
}
