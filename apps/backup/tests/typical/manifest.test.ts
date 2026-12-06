import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { countsDropped, parseManifest, sha256Of } from "../../src/manifest";

const rowCounts = {
  entidade_adjudicante: 1,
  entidade_designacao: 1,
  concurso: 1,
  anuncio: 1,
  lote: 2,
  recolha: 1,
  recolha_item: 1,
};

const manifest = {
  date: "2026-12-06",
  lastMigration: "20261206063757_lote_categoria_manual",
  rowCounts,
  checksum: "a".repeat(64),
};

describe("#270 manifest", () => {
  test("accepts a manifest with a count for each of the seven collection tables", () => {
    expect(parseManifest(JSON.stringify(manifest))).toEqual(manifest);
  });

  test("refuses a manifest that leaves out one collection table", () => {
    const withoutLote = Object.fromEntries(
      Object.entries(rowCounts).filter(([table]) => table !== "lote"),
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
    expect(countsDropped(rowCounts, { ...rowCounts, lote: 1, concurso: 3 })).toEqual(["lote"]);
  });

  test("names nothing when every count stays the same or grows", () => {
    expect(countsDropped(rowCounts, { ...rowCounts, lote: 5 })).toEqual([]);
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
