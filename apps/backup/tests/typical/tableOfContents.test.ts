import { describe, expect, test } from "vitest";
import { assertCollectionDump } from "../../src/tableOfContents";

const header = [
  "; Archive created at 2026-12-06 03:40:00 UTC",
  ";     Format: CUSTOM",
  ";",
  "; Selected TOC Entries:",
  ";",
  "3; 0 0 ENCODING - ENCODING",
  "4; 0 0 STDSTRINGS - STDSTRINGS",
  "5; 0 0 SEARCHPATH - SEARCHPATH",
];

const dataOf = (table: string, id: number) =>
  `${id}; 0 16400 TABLE DATA public ${table} cairn_backup`;

const collectionData = [
  "entidade_adjudicante",
  "entidade_designacao",
  "concurso",
  "anuncio",
  "lote",
  "recolha",
  "recolha_item",
].map((table, index) => dataOf(table, 100 + index));

const tocOf = (entries: string[]) => [...header, ...entries].join("\n");

describe("#270 the dump's table of contents holds the collection tables and nothing else", () => {
  test("accepts the data of the seven collection tables, with the dump's header", () => {
    expect(() => assertCollectionDump(tocOf(collectionData))).not.toThrow();
  });

  test("refuses a private table's data, and names the table", () => {
    expect(() => assertCollectionDump(tocOf([...collectionData, dataOf("session", 200)]))).toThrow(
      /session/,
    );
  });

  test("refuses an entry that is not the data of a table", () => {
    expect(() =>
      assertCollectionDump(
        tocOf([...collectionData, "300; 1259 16500 SEQUENCE public lote_id_seq cairn_backup"]),
      ),
    ).toThrow(/not table data/);
  });

  test("refuses a dump that lacks one collection table", () => {
    expect(() => assertCollectionDump(tocOf(collectionData.slice(1)))).toThrow(
      /entidade_adjudicante/,
    );
  });

  test("refuses a dump that holds a collection table twice", () => {
    expect(() => assertCollectionDump(tocOf([...collectionData, dataOf("lote", 201)]))).toThrow(
      /more than once/,
    );
  });
});
