import type {
  ComparedLote,
  ConcursoDetail,
  ConcursoGroup,
  ListedLote,
} from "../../../shared/modules/discovery/discovery.js";
import { Placeholder, barsForValues } from "../../../shared/placeholder/placeholder.js";
import { rememberedHeight } from "../../../shared/rememberedSizes/rememberedSizes.js";
import { ComparisonViewModel } from "../viewModels/comparison.viewModel.js";
import { ConcursoPanelViewModel } from "../viewModels/concursoPanel.viewModel.js";
import { ComparisonPanel, comparisonSizeName } from "./comparisonPanel.js";
import { ConcursoConsultaView } from "./consultaPanel.js";

// Stands in for a concurso that the listing does not hold, such as one opened from a link.
const unlistedLote: ListedLote = {
  id: "",
  numero: 1,
  obra: "Obra por carregar",
  categoria: "porClassificar",
  categoriaOrigem: "cpv",
  valorCents: 0,
  place: { distrito: "Distrito", concelho: "Concelho", freguesia: "Freguesia" },
  distanceKm: 10,
  pointApproximate: false,
  warnings: [],
};

const noop = () => {};

// The panel fills the height it had last time, when this device remembers one.
const bars = `[&>section]:h-full ${barsForValues} [&_h2]:text-transparent [&_th_span]:text-transparent`;

// The parts whose height only the concurso's own data gives, such as how many anúncios it has.
const consultaParts =
  "[&_[data-size-name$=-head]]:h-(--head) [&_[data-size-name$=-facts]]:h-(--facts) [&_[data-size-name$=-anuncios]]:h-(--anuncios) [&_[data-size-name$=-anuncios]]:overflow-hidden";

// An anúncio is as tall as the last one this device showed: its link wraps to a height that the stage's
// addresses decide. Before the first one, a phone uses the height of a Diário da República address.
const anuncioRows =
  "[--anuncio:15rem] md:[--anuncio:auto] [&_[data-anuncio-row]]:h-[var(--size-anuncio,var(--anuncio))]";

/** The consulta while it loads. The listing already has its title and its lotes, which set most of its height. */
export function ConsultaPlaceholder({
  concursoId,
  group,
  writable,
}: {
  concursoId: string;
  group: ConcursoGroup | undefined;
  writable: boolean;
}) {
  const lotes = group?.lotes ?? [unlistedLote];
  const publicationDate = group?.publicationDate ?? "2026-01-01";

  const anuncio = (id: string, altera: boolean): ConcursoDetail["anuncios"][number] => ({
    id,
    isCurrent: true,
    altera,
    numero: "0000/2026",
    publicationDate,
    motivo: null,
    descricaoAlteracoes: null,
    link: null,
  });

  const expected: ConcursoDetail = {
    id: "",
    titulo: group?.titulo ?? "Concurso por carregar",
    alterado: group?.alterado ?? false,
    entidade: "Entidade adjudicante",
    publicationDate,
    deadline: group?.deadline ?? null,
    plataforma: "Plataforma",
    estado: group?.estado ?? "aberto",
    anuncios: [
      anuncio("original", false),
      ...(group?.alterado === true ? [anuncio("alteracao", true)] : []),
    ],
    lotes: lotes.map((lote) => ({ ...lote, prazoExecucaoDias: 365 })),
  };

  const heights = {
    height: rememberedHeight(`consulta-${concursoId}`),
    "--head": rememberedHeight(`consulta-${concursoId}-head`),
    "--facts": rememberedHeight(`consulta-${concursoId}-facts`),
    "--anuncios": rememberedHeight(`consulta-${concursoId}-anuncios`),
  };

  return (
    <Placeholder label="A carregar o concurso…">
      <div
        className={`mb-4 overflow-hidden ${bars} ${consultaParts} ${anuncioRows}`}
        style={heights}
      >
        <ConcursoConsultaView
          panel={ConcursoPanelViewModel.fromDomain(expected)}
          onClose={noop}
          onSetCategoria={writable ? noop : undefined}
        />
      </div>
    </Placeholder>
  );
}

function placeKindOf({ place }: ListedLote): ComparedLote["placeKind"] {
  if (place.freguesia !== null) return "freguesia";

  if (place.concelho !== null) return "todoConcelho";

  return place.distrito === null ? "todoPais" : "todoDistrito";
}

/** The comparison while it loads: a column for each lote, with what the listing already says of it. */
export function ComparisonPlaceholder({
  loteIds,
  groups,
}: {
  loteIds: readonly string[];
  groups: readonly ConcursoGroup[];
}) {
  const expected = loteIds.map((id): ComparedLote => {
    const group = groups.find((each) => each.lotes.some((lote) => lote.id === id));
    const lote = group?.lotes.find((each) => each.id === id) ?? unlistedLote;

    return {
      ...lote,
      id,
      placeKind: placeKindOf(lote),
      prazoExecucaoDias: 365,
      concurso: {
        titulo: group?.titulo ?? "Concurso por carregar",
        estado: group?.estado ?? "aberto",
        plataforma: "Plataforma",
        deadline: group?.deadline ?? null,
      },
    };
  });

  return (
    <Placeholder label="A comparar os lotes…">
      <div
        className={`mb-4 overflow-hidden ${bars}`}
        style={{ height: rememberedHeight(comparisonSizeName(loteIds)) }}
      >
        <ComparisonPanel
          panel={ComparisonViewModel.fromDomain(expected)}
          onClose={noop}
          rowHeight={rememberedHeight}
        />
      </div>
    </Placeholder>
  );
}
