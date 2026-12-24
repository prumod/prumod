// @vitest-environment jsdom
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type {
  CitationItemView,
  CommentItemView,
  ContextItemView,
  ContextView,
} from "../../modules/assistant/assistant.js";
import { ContextList, contextQueryKey, type ContextOperations } from "./contextList.js";

// Typical test (risk decision; CODING_STANDARDS «Make failure behavior explicit»): the list of the
// person's unsent comments says when the server refused or failed a load, a delete or «Limpar
// tudo». The browser scenarios cover the happy path only.

const item = (overrides: Partial<CommentItemView> = {}): ContextItemView => ({
  id: "11111111-1111-4111-8111-111111111111",
  kind: "comment",
  author: "person",
  text: "",
  targetKind: "lotes",
  targets: [
    {
      id: "lote-1",
      name: "Escola Básica",
      label: "Lote 1 de «Escola Básica»",
      outsideRadius: false,
    },
  ],
  createdAt: "2026-12-02T10:00:00.000Z",
  updatedAt: "2026-12-02T10:00:00.000Z",
  ...overrides,
});

const viewOf = (...items: ContextItemView[]): ContextView => ({
  items,
  marks: { loteIds: [], placeIds: [] },
});

function operationsOf(overrides: Partial<ContextOperations>): ContextOperations {
  return {
    load: async () => viewOf(item()),
    remove: async () => undefined,
    clear: async () => undefined,
    edit: async () => undefined,
    ...overrides,
  };
}

function show(operations: ContextOperations) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  return render(
    <QueryClientProvider client={client}>
      <ContextList operations={operations} />
    </QueryClientProvider>,
  );
}

/** The panel around the list: it reads the same context, and the list keeps its room until then. */
function PanelAround({ operations }: { operations: ContextOperations }) {
  const context = useQuery({ queryKey: contextQueryKey, queryFn: () => operations.load() });

  return <ContextList operations={operations} unread={context.isPending} />;
}

async function openMenuAndChoose(choice: "Editar" | "Apagar") {
  // A comment without text is listed as a citação, so its trigger carries that name.
  const trigger = await screen.findByRole("button", {
    name: /^Opções d[oa] (comentário|citação)$/,
  });

  fireEvent.pointerDown(trigger, { button: 0, pointerType: "mouse" });
  fireEvent.click(trigger);
  fireEvent.click(await screen.findByText(choice));
}

async function deleteTheComment() {
  await openMenuAndChoose("Apagar");
}

// jsdom has no top layer and no animations, which the menu's popup uses.
beforeAll(() => {
  HTMLElement.prototype.showPopover = () => {};

  HTMLElement.prototype.hidePopover = () => {};

  HTMLElement.prototype.getAnimations = () => [];
});

afterEach(cleanup);

describe("the list of unsent comments", () => {
  it("says so when the context cannot be loaded", async () => {
    show(operationsOf({ load: async () => Promise.reject(new Error("offline")) }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Não foi possível carregar o contexto.",
    );
  });

  it("reads a context that cannot be loaded only once, and keeps saying so", async () => {
    const load = vi.fn(async () => Promise.reject(new Error("offline")));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={client}>
        <PanelAround operations={operationsOf({ load })} />
      </QueryClientProvider>,
    );

    await screen.findByRole("alert");
    // Time for a read that starts again because the last one failed.
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(load).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert").textContent).toBe("Não foi possível carregar o contexto.");
  });

  it("says so when «Limpar tudo» fails", async () => {
    show(operationsOf({ clear: async () => Promise.reject(new Error("offline")) }));

    fireEvent.click(await screen.findByRole("button", { name: "Limpar tudo" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Não foi possível limpar o contexto.",
    );
  });

  it("gives the reason that the server answered when «Limpar tudo» is refused", async () => {
    show(
      operationsOf({
        clear: async () =>
          Promise.reject(Response.json({ error: "Sessão terminada." }, { status: 401 })),
      }),
    );

    fireEvent.click(await screen.findByRole("button", { name: "Limpar tudo" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Sessão terminada.");
  });

  it("says so when an item without text cannot be deleted", async () => {
    show(operationsOf({ remove: async () => Promise.reject(new Error("offline")) }));

    await deleteTheComment();

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Não foi possível apagar a citação.",
    );
  });

  it("shows no message once a later action works", async () => {
    let fails = true;

    show(
      operationsOf({
        clear: async () => {
          if (fails) throw new Error("offline");
        },
      }),
    );

    fireEvent.click(await screen.findByRole("button", { name: "Limpar tudo" }));
    await screen.findByRole("alert");

    fails = false;
    fireEvent.click(await screen.findByRole("button", { name: "Limpar tudo" }));

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("clears the message of a failed delete once a later edit is saved", async () => {
    show(
      operationsOf({
        load: async () => viewOf(item({ text: "Vale a pena ver" })),
        remove: async () => Promise.reject(new Error("offline")),
      }),
    );

    await openMenuAndChoose("Apagar");
    fireEvent.click(await screen.findByRole("button", { name: "Apagar", hidden: true }));
    await screen.findByRole("alert");

    await openMenuAndChoose("Editar");
    fireEvent.click(await screen.findByRole("button", { name: "Guardar", hidden: true }));

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  describe("a comment on a lote that the radius leaves outside", () => {
    const outside = {
      id: "lote-2",
      name: "Mercado Municipal de Pombal",
      label: "«Mercado Municipal de Pombal» · fora do raio (27 km; raio de 10 km)",
      outsideRadius: true,
    };

    const load = async () => viewOf(item({ text: "Do mercado", targets: [outside] }));

    it("lists it with its count, its label and its aria-label", async () => {
      show(operationsOf({ load }));

      expect(await screen.findByText("1 lote (1 fora do raio)")).toBeTruthy();
      expect(screen.getByText(outside.label)).toBeTruthy();
      expect(screen.getByLabelText(`Comentário · lotes: ${outside.label}`)).toBeTruthy();
    });

    it("names it in the edit dialog", async () => {
      show(operationsOf({ load }));

      await openMenuAndChoose("Editar");

      expect((await screen.findByRole("dialog", { hidden: true })).textContent).toContain(
        `Sobre ${outside.label}`,
      );
    });

    it("names it in the confirmation before deleting", async () => {
      show(operationsOf({ load }));

      await openMenuAndChoose("Apagar");

      expect((await screen.findByRole("alertdialog", { hidden: true })).textContent).toContain(
        "Vai apagar o comentário sobre Mercado Municipal de Pombal. Nada disto foi enviado.",
      );
    });
  });

  it("renders two lotes that read the same without a duplicate key", async () => {
    const warned = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      show(
        operationsOf({
          load: async () =>
            viewOf(
              item({
                targets: [
                  {
                    id: "lote-1",
                    name: "Escola",
                    label: "Lote 1 de «Escola»",
                    outsideRadius: false,
                  },
                  {
                    id: "lote-2",
                    name: "Escola",
                    label: "Lote 1 de «Escola»",
                    outsideRadius: false,
                  },
                ],
              }),
            ),
        }),
      );

      await screen.findByText("Citação · lotes");

      expect(warned.mock.calls.flat().join(" ")).not.toContain("same key");
    } finally {
      warned.mockRestore();
    }
  });

  it("names an empty comment «Editar citação» in its edit dialog", async () => {
    show(operationsOf({ load: async () => viewOf(item({ text: "" })) }));

    await openMenuAndChoose("Editar");

    const dialog = await screen.findByRole("dialog", { hidden: true });

    expect(dialog.textContent).toContain("Editar citação");
    expect(dialog.textContent).not.toContain("Editar comentário");
    expect(screen.getByLabelText("Nota da citação")).toBeTruthy();
  });
});

const citation = (overrides: Partial<CitationItemView> = {}): ContextItemView => ({
  id: "22222222-2222-4222-8222-222222222222",
  kind: "citation",
  author: "person",
  text: "Confirmar a entidade",
  createdAt: "2026-12-02T10:00:00.000Z",
  updatedAt: "2026-12-02T10:00:00.000Z",
  field: "entidade",
  origin: "Escola Básica de Marrazes · Anúncio 1001/2026 · entidade adjudicante",
  excerpt: "Município de Leiria",
  outsideRadius: false,
  ...overrides,
});

async function openCitationMenuAndChoose(choice: "Editar" | "Apagar") {
  const trigger = await screen.findByRole("button", { name: "Opções da citação" });

  fireEvent.pointerDown(trigger, { button: 0, pointerType: "mouse" });
  fireEvent.click(trigger);
  fireEvent.click(await screen.findByText(choice));
}

describe("who wrote an item, in the list", () => {
  it("shows «Assistente» on an item the assistant wrote", async () => {
    show(
      operationsOf({ load: async () => viewOf(item({ author: "assistant", text: "Ver isto" })) }),
    );

    const row = (await screen.findByText("Ver isto")).closest("[data-context-item-id]");

    expect(row?.textContent).toContain("Assistente");
  });

  it("shows no «Assistente» on an item the person wrote", async () => {
    show(operationsOf({ load: async () => viewOf(item({ text: "Ver isto" })) }));

    await screen.findByText("Ver isto");

    expect(screen.queryByText("Assistente")).toBeNull();
  });
});

describe("the list of unsent citations", () => {
  it("says so, in the citation's words, when a citation cannot be deleted", async () => {
    show(
      operationsOf({
        load: async () => viewOf(citation()),
        remove: async () => Promise.reject(new Error("offline")),
      }),
    );

    await openCitationMenuAndChoose("Apagar");

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Não foi possível apagar a citação.",
    );
  });

  it("says so, in the note's words, when a citation's note cannot be saved", async () => {
    show(
      operationsOf({
        load: async () => viewOf(citation()),
        edit: async () => Promise.reject(new Error("offline")),
      }),
    );

    await openCitationMenuAndChoose("Editar");
    fireEvent.click(await screen.findByRole("button", { name: "Guardar", hidden: true }));

    expect((await screen.findByRole("alert", { hidden: true })).textContent).toBe(
      "Não foi possível guardar a nota.",
    );
  });

  it("shows an outside-radius citation with its origin, and without its excerpt", async () => {
    const origin = "«Mercado Municipal de Pombal» · fora do raio (27 km; raio de 10 km)";

    show(
      operationsOf({
        load: async () => viewOf(citation({ origin, excerpt: null, outsideRadius: true })),
      }),
    );

    expect(await screen.findByText(origin)).toBeTruthy();
    expect(screen.getByText("Fora do raio: o excerto não se mostra.")).toBeTruthy();
    expect(screen.queryByText("Município de Leiria")).toBeNull();
  });
});
