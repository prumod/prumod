import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { countsDiffering, countsDropped, parseManifest, sha256Of } from "../../src/manifest";

const rowCounts = {
  "public.entidade_adjudicante": 1,
  "public.entidade_designacao": 1,
  "public.concurso": 1,
  "public.anuncio": 1,
  "public.lote": 2,
  "public.recolha": 1,
  "public.recolha_item": 1,
  "public.session": 3,
};

const manifest = {
  date: "2026-12-06",
  rowCounts,
  checksum: "a".repeat(64),
};

describe("#270 manifest", () => {
  test("accepts a manifest that counts the seven collection tables and others", () => {
    expect(parseManifest(JSON.stringify(manifest))).toEqual(manifest);
  });

  test("refuses a manifest that leaves out one collection table", () => {
    const withoutLote = Object.fromEntries(
      Object.entries(rowCounts).filter(([table]) => table !== "public.lote"),
    );

    expect(() => parseManifest(JSON.stringify({ ...manifest, rowCounts: withoutLote }))).toThrow();
  });

  test("refuses a checksum that is not a SHA-256 hex digest", () => {
    expect(() =>
      parseManifest(JSON.stringify({ ...manifest, checksum: "not-a-digest" })),
    ).toThrow();
  });

  test("refuses a date that is not a calendar day", () => {
    expect(() => parseManifest(JSON.stringify({ ...manifest, date: "2026-13-40" }))).toThrow();
  });
});

describe("#270 counts a backup must not drop below the previous backup", () => {
  test("names only the tables whose count fell", () => {
    expect(
      countsDropped(rowCounts, { ...rowCounts, "public.lote": 1, "public.concurso": 3 }),
    ).toEqual(["public.lote"]);
  });

  test("lets a table outside the collection shrink: sessions end", () => {
    expect(countsDropped(rowCounts, { ...rowCounts, "public.session": 0 })).toEqual([]);
  });

  test("names nothing when every count stays the same or grows", () => {
    expect(countsDropped(rowCounts, { ...rowCounts, "public.lote": 5 })).toEqual([]);
  });
});

describe("#497 the restored counts against the manifest's", () => {
  test("names the tables that differ, and a table that only one side has", () => {
    expect(countsDiffering({ a: 1, b: 2, c: 3 }, { a: 1, b: 9, d: 0 })).toEqual(["b", "c", "d"]);
  });

  test("names nothing when every count is the same", () => {
    expect(countsDiffering(rowCounts, { ...rowCounts })).toEqual([]);
  });
});

describe("#270 checksum of the dump file", () => {
  test("gives the SHA-256 digest of the file's bytes", async () => {
    const folder = await mkdtemp(join(tmpdir(), "backup-manifest-"));

    try {
      const file = join(folder, "abc.bin");

      await writeFile(file, "abc");

      // The published SHA-256 test vector for "abc".
      expect(await sha256Of(file)).toBe(
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
      );
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
