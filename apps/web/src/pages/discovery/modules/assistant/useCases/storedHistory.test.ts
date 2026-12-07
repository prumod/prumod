import { describe, expect, it } from "vitest";
import { storedInput, storedModelMessages, storedSteps } from "./storedHistory.js";

// Typical tests of what a run keeps of a context action's input (design «History stored as sent»,
// #200): the references stay, the text, the excerpt and the note do not, so an item the person
// never sends, edits or deletes never reaches a later turn or a compaction.

describe("a context action's input as the history keeps it", () => {
  it("keeps the lotes or the places of a comment, and drops its text", () => {
    expect(storedInput("comment", { loteIds: ["lote-a"], text: "Texto por enviar" })).toEqual({
      loteIds: ["lote-a"],
    });

    expect(storedInput("comment", { placeIds: ["place-a"], text: "Texto por enviar" })).toEqual({
      placeIds: ["place-a"],
    });
  });

  it("keeps the references of a citation, and drops its excerpt and its note", () => {
    expect(
      storedInput("cite", {
        concursoId: "concurso-a",
        field: "texto",
        excerpt: "Trecho por enviar",
        note: "Nota por enviar",
      }),
    ).toEqual({ concursoId: "concurso-a", field: "texto" });
  });

  it("keeps the input of every other action as it is", () => {
    expect(storedInput("searchLotes", { distanceKm: 10, sort: "deadline" })).toEqual({
      distanceKm: 10,
      sort: "deadline",
    });
  });

  it("drops the content of a call in the stored messages, and keeps its result", () => {
    const messages = storedModelMessages([
      {
        role: "assistant",
        content: "",
        toolCalls: [
          {
            toolCallId: "call_1",
            toolName: "comment",
            input: { loteIds: ["lote-a"], text: "SEGREDO do assistente" },
          },
        ],
      },
      {
        role: "tool",
        toolCallId: "call_1",
        toolName: "comment",
        result: { outcome: "applied", effect: "Comentário guardado." },
      },
    ]);

    expect(JSON.stringify(messages)).not.toContain("SEGREDO do assistente");
    expect(messages[0]).toEqual({
      role: "assistant",
      content: "",
      toolCalls: [{ toolCallId: "call_1", toolName: "comment", input: { loteIds: ["lote-a"] } }],
    });
    expect(messages[1]).toEqual({
      role: "tool",
      toolCallId: "call_1",
      toolName: "comment",
      result: { outcome: "applied", effect: "Comentário guardado." },
    });
  });

  it("drops the content of a refused call's input in the steps too", () => {
    const steps = storedSteps([
      {
        action: "cite",
        kind: "context",
        input: {
          concursoId: "concurso-a",
          field: "texto",
          excerpt: "SEGREDO do assistente",
          note: "NOTA do assistente",
        },
        outcome: "refused",
        reason: "outsideRadius",
        effect: "O concurso está fora do raio de pesquisa da empresa.",
      },
    ]);

    expect(JSON.stringify(steps)).not.toContain("SEGREDO do assistente");
    expect(JSON.stringify(steps)).not.toContain("NOTA do assistente");
    expect(steps[0]?.input).toEqual({ concursoId: "concurso-a", field: "texto" });
    expect(steps[0]?.effect).toBe("O concurso está fora do raio de pesquisa da empresa.");
  });
});
