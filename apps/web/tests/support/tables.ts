/** Two-column tables list a field and its value; the first row arrives as the header. */
export function fields(rows: readonly Readonly<Record<string, string>>[]) {
  const [first] = rows;

  if (first === undefined) throw new Error("Expected a two-column table.");

  const [field, value] = Object.keys(first);

  if (field === undefined || value === undefined) throw new Error("Expected a two-column table.");

  const map = new Map<string, string>([[field, value]]);

  for (const row of rows) map.set(row[field] ?? "", row[value] ?? "");

  return {
    /** The value of a field, or undefined when the table does not have it. */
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

/** «30,4 km» → 30.4. */
export function kilometres(text: string) {
  return Number(text.replace(" km", "").replace(",", "."));
}

/** «412 000 €» → 41200000 cents; «não indicado» → null. */
export function centsOf(text: string) {
  if (text === "não indicado") return null;

  const match = /^(\d+)(?:,(\d{1,2}))?$/.exec(text.replace(/[^\d,]/g, ""));

  if (!match) throw new Error(`«${text}» is not an amount in euros.`);

  return Number(match[1]! + (match[2] ?? "").padEnd(2, "0"));
}

/** «02/12/2026» → «2026-12-02». */
export function isoDate(portuguese: string) {
  const [day, month, year] = portuguese.split("/");

  return `${year}-${month}-${day}`;
}
