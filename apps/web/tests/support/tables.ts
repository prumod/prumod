export function fields(rows: readonly Readonly<Record<string, string>>[]) {
  const [first] = rows;

  if (first === undefined) throw new Error("Expected a two-column table.");

  const [field, value] = Object.keys(first);

  if (field === undefined || value === undefined) throw new Error("Expected a two-column table.");

  const map = new Map<string, string>([[field, value]]);

  for (const row of rows) map.set(row[field] ?? "", row[value] ?? "");

  return {
    find(name: string) {
      return map.get(name);
    },
    get(name: string) {
      const found = map.get(name);

      if (found === undefined) throw new Error(`The table has no «${name}».`);

      return found;
    },
  };
}

export function kilometres(text: string) {
  return Number(text.replace(" km", "").replace(",", "."));
}

export function centsOf(text: string) {
  if (text === "não indicado") return null;

  return Math.round(Number(text.replace(/[^\d,]/g, "").replace(",", ".")) * 100);
}

export function isoDate(portuguese: string) {
  const [day, month, year] = portuguese.split("/");

  return `${year}-${month}-${day}`;
}
