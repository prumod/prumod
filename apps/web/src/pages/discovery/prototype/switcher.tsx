import { useEffect, useState } from "react";
import type { PrototypeSearch } from "../prototypeSearch.js";

type Key = keyof PrototypeSearch;

const questions = [
  { key: "q6", name: "Q6 Seleção", rec: "Na lista", alt: "Só no concurso" },
  { key: "q7", name: "Q7 Lotes iguais", rec: "Um a um", alt: "Agrupados" },
  { key: "q9", name: "Q9 Categoria/Dist.", rec: "Lista e concurso", alt: "Só concurso" },
  { key: "q10", name: "Q10 Alterações", rec: "Na cronologia", alt: "Recolhido" },
] as const;

const pill = "m-0 rounded-full border-0 px-2.5 py-1 text-xs whitespace-nowrap";
const on = "bg-panel font-semibold text-fg";
const off = "bg-transparent text-panel opacity-80";

export function PrototypeSwitcher({
  search,
  onChange,
}: {
  search: PrototypeSearch;
  onChange: (key: Key, value: string) => void;
}) {
  const [hidden, setHidden] = useState(false);
  const ui = search.ui ?? "atual";

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;

      if (document.activeElement !== document.body) return;

      onChange("ui", ui === "novo" ? "atual" : "novo");
    }

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const frame =
    "fixed bottom-2 left-1/2 z-50 -translate-x-1/2 bg-fg text-panel shadow-[0_6px_24px_var(--shadow)]";

  if (hidden)
    return (
      <button
        type="button"
        data-prototype-switcher
        className={`${frame} m-0 rounded-full border-0 px-3 py-1.5 text-xs font-semibold`}
        onClick={() => setHidden(false)}
      >
        Protótipo · {ui === "novo" ? "Novo" : "Atual"}
      </button>
    );

  return (
    <div
      data-prototype-switcher
      role="group"
      aria-label="Variantes do protótipo"
      className={`${frame} flex w-max max-w-[calc(100vw-1rem)] flex-col gap-1 rounded-2xl px-3 py-2`}
    >
      <div className="flex items-center justify-center gap-1">
        <span className="mr-1 text-caption tracking-wide uppercase opacity-70">Protótipo</span>
        {(["atual", "novo"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={ui === value}
            className={`${pill} ${ui === value ? on : off}`}
            onClick={() => onChange("ui", value)}
          >
            {value === "novo" ? "Novo" : "Atual"}
          </button>
        ))}
        <button
          type="button"
          className={`${pill} ml-2 bg-transparent text-panel underline`}
          onClick={() => setHidden(true)}
        >
          Esconder
        </button>
      </div>
      {ui !== "novo" ? null : (
        <div className="grid grid-cols-1 gap-x-4 gap-y-0.5 sm:grid-cols-2">
          {questions.map((question) => (
            <div
              key={question.key}
              role="group"
              aria-label={question.name}
              className="flex items-center justify-between gap-1"
            >
              <span className="mr-1 text-caption whitespace-nowrap opacity-70">
                {question.name}
              </span>
              <span className="flex gap-0.5">
                {(["rec", "alt"] as const).map((value) => {
                  const preferred = question.key === "q6" ? "rec" : "alt";
                  const active = (search[question.key] ?? preferred) === value;

                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={active}
                      className={`${pill} ${active ? on : off}`}
                      onClick={() => onChange(question.key, value)}
                    >
                      {value === preferred ? "★ " : ""}
                      {question[value]}
                    </button>
                  );
                })}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
