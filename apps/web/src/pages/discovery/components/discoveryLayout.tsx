import type { ReactNode } from "react";

/** The discovery's title over its content, and the assistant beside it on a wide screen when the stage has one. */
export function DiscoveryLayout({
  options,
  assistant,
  children,
}: {
  /** What stands at the end of the title's line. */
  options: ReactNode;
  assistant: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className={
        assistant === null
          ? "grid gap-4"
          : "grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start"
      }
    >
      <section aria-labelledby="discovery-title" className="min-w-0">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h1 id="discovery-title" className="m-0 text-xl font-semibold">
            Concursos dentro do raio
          </h1>
          {options}
        </div>
        {children}
      </section>
      {assistant}
    </div>
  );
}
