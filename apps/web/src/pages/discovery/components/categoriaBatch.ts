export type CategoriaWriteTarget = {
  readonly id: string;
  readonly numero: number;
};

export type CategoriaWriteOutcome = {
  readonly outcome: string;
  readonly message?: string;
};

export async function applyGroupCategoria(
  targets: readonly CategoriaWriteTarget[],
  write: (loteId: string) => Promise<CategoriaWriteOutcome>,
  refresh: () => Promise<void>,
): Promise<string | null> {
  const settled = await Promise.allSettled(targets.map((target) => write(target.id)));

  await refresh();

  const failures = settled.flatMap((result, index) => {
    const target = targets[index]!;

    if (result.status === "rejected")
      return [
        targets.length === 1
          ? "Não foi possível guardar a categoria do lote."
          : `Lote ${target.numero}: não foi possível guardar a categoria.`,
      ];

    if (result.value.outcome === "refused") {
      const message = result.value.message ?? "Não foi possível guardar a categoria do lote.";

      return [targets.length === 1 ? message : `Lote ${target.numero}: ${message}`];
    }

    return [];
  });

  if (failures.length === 0) return null;

  return failures.join(" ");
}
