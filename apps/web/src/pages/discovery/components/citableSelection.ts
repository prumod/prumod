import { citableFieldLabels, type CitableField } from "../modules/assistant/assistant.js";

/**
 * The text a person selected inside one citable field of the consulta, with the ids the field
 * came from. «Citar excerto» appears only for such a selection (design «Comments and citations»).
 */
export type CitableSelection = {
  readonly excerpt: string;
  readonly field: CitableField;
  readonly concursoId: string;
  readonly anuncioId: string | undefined;
  readonly loteId: string | undefined;
  /** The field's name as the person reads it: «entidade adjudicante». */
  readonly label: string;
};

function ownerOf(node: Node): HTMLElement | null {
  const element = node instanceof Element ? node : node.parentElement;

  return element?.closest<HTMLElement>("[data-citable]") ?? null;
}

/**
 * The selection, when it lies entirely inside one citable field of the consulta `root`; otherwise
 * null: outside every field, across two fields, or empty.
 */
export function citableSelectionIn(
  root: HTMLElement,
  selection: Selection | null,
): CitableSelection | null {
  if (selection === null || selection.isCollapsed || selection.rangeCount !== 1) return null;

  const range = selection.getRangeAt(0);
  const start = ownerOf(range.startContainer);
  const end = ownerOf(range.endContainer);

  if (start === null || start !== end || !root.contains(start)) return null;

  // The range keeps the field's own characters; the selection's string collapses rendered whitespace.
  const excerpt = range.toString().trim();

  if (excerpt === "") return null;

  // SAFETY: only the consulta's markup sets data-citable, and it sets it to a citable field's name.
  const field = start.dataset.citable as CitableField;

  return {
    excerpt,
    field,
    concursoId: root.dataset.concursoId ?? "",
    label: citableFieldLabels[field],
    anuncioId: start.dataset.anuncioId,
    loteId: start.dataset.loteId,
  };
}
