import { describe, expect, it } from "vitest";
import { httpsLinkOf } from "./concursoPanel.viewModel.js";

describe("the link of an anúncio in the consulta", () => {
  it("opens an https address", () => {
    // result verification
    expect(httpsLinkOf("https://diariodarepublica.pt/dr/detalhe/anuncio/1")).toBe(
      "https://diariodarepublica.pt/dr/detalhe/anuncio/1",
    );
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,<p>x</p>",
    "http://diariodarepublica.pt/x",
    "no link",
    "",
  ])("does not open «%s»", (link) => {
    // result verification
    expect(httpsLinkOf(link)).toBeNull();
  });

  it("has no link when the anúncio has none", () => {
    // result verification
    expect(httpsLinkOf(null)).toBeNull();
  });
});
