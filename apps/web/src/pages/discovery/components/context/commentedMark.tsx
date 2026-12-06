// The mark of a lote or a place that one of the person's comments refers to (PRD story 30). Its
// accessible name is «Comentado», so a screen reader and a browser test both find it.
export function CommentedMark() {
  return (
    <span
      role="img"
      aria-label="Comentado"
      title="Comentado"
      className="ml-1.5 inline-flex align-middle text-accent"
    >
      <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="currentColor">
        <path d="M2 2.5A1.5 1.5 0 0 1 3.5 1h9A1.5 1.5 0 0 1 14 2.5v7a1.5 1.5 0 0 1-1.5 1.5H7l-3 3v-3h-.5A1.5 1.5 0 0 1 2 9.5v-7Z" />
      </svg>
    </span>
  );
}
