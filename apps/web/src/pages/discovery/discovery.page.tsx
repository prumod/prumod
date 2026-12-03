import { useQuery } from "@tanstack/react-query";
import { SearchProfileHeader } from "./components/searchProfile.js";
import { LoteTableView } from "./components/loteTable.js";
import { presentLoteList } from "./domain/loteList.presenter.js";
import { listLotes } from "./useCases/listLotes/listLotes.functions.js";

// The first screen of Now: the lotes within the company's radius in one table.
export function DiscoveryPage() {
  const result = useQuery({ queryKey: ["listLotes"], queryFn: () => listLotes() });

  if (result.isPending) return <p>A carregar os lotes…</p>;

  if (result.isError) return <p role="alert">Não foi possível carregar os lotes.</p>;

  const table = presentLoteList(result.data.list);

  return (
    <section aria-labelledby="discovery-title">
      <h1 id="discovery-title" className="mb-3 text-xl font-semibold">
        Concursos dentro do raio
      </h1>
      <SearchProfileHeader profile={result.data.profile} />
      <p role="status" className="mb-2 text-muted">
        {table.count}
      </p>
      <LoteTableView table={table} />
    </section>
  );
}
