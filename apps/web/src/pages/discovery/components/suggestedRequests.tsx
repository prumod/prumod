export const SUGGESTED_REQUESTS = [
  "Concursos até 30 km",
  "Os 2 prazos mais urgentes",
  "Compara a Escola e o Pavilhão",
  "Abre o mercado de Pombal",
  "Limpa os filtros",
] as const;

export function SuggestedRequests({
  disabled,
  onChoose,
}: {
  readonly disabled: boolean;
  readonly onChoose: (text: string) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Pedidos sugeridos"
      className="flex flex-wrap gap-[5px] px-3 pt-2.5 pb-2"
    >
      {SUGGESTED_REQUESTS.map((text) => (
        <button
          key={text}
          type="button"
          disabled={disabled}
          onClick={() => onChoose(text)}
          className="cursor-pointer rounded-md border border-line bg-panel2 px-[9px] py-[3px] text-xs text-fg hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default disabled:opacity-60"
        >
          {text}
        </button>
      ))}
    </div>
  );
}
