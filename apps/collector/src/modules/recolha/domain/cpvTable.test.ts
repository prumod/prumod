import { cpvPrefixTable } from "@prumod/shared/categorias";
import { describe, expect, it } from "vitest";
import { CpvTable } from "./cpvTable";

describe("CpvTable", () => {
  it("hashes the same table to the same value, whatever the order of its rows", async () => {
    const reversed = new CpvTable([...cpvPrefixTable].reverse());

    expect(await reversed.hash()).toBe(await CpvTable.current().hash());
  });

  it("hashes a table with another categoria for a prefix to another value", async () => {
    const changed = new CpvTable([
      ...cpvPrefixTable.filter((row) => row.prefix !== "45453"),
      { prefix: "45453", categoria: "1", label: "Obras de revisão e recuperação" },
    ]);

    expect(await changed.hash()).not.toBe(await CpvTable.current().hash());
  });

  it("keeps the hash when only a label changes", async () => {
    const relabelled = new CpvTable(
      cpvPrefixTable.map((row) => ({ ...row, label: "Outro texto" })),
    );

    expect(await relabelled.hash()).toBe(await CpvTable.current().hash());
  });

  it("looks the categoria up by the longest prefix, and a missing CPV or an unlisted one is «Por classificar»", () => {
    const table = new CpvTable([
      { prefix: "453", categoria: "5", label: "Instalações" },
      { prefix: "45331", categoria: "1", label: "Aquecimento" },
    ]);

    expect(table.categoriaOf("45331100")).toBe("1");
    expect(table.categoriaOf("45310000")).toBe("5");
    expect(table.categoriaOf("71000000")).toBeNull();
    expect(table.categoriaOf(null)).toBeNull();
  });
});
