import { describe, expect, it } from "vitest";
import { Spy } from "./spy";

interface Notebook {
  write(page: number, text: string): Promise<void>;
  read(page: number): Promise<string | undefined>;
}

class InMemoryNotebookSpy extends Spy<Notebook> implements Notebook {
  private readonly pages = new Map<number, string>();

  constructor(private readonly title: string) {
    super();
  }

  async write(page: number, text: string) {
    this.record("write", page, text);
    this.pages.set(page, text);
  }

  async read(page: number) {
    this.record("read", page);

    return this.pages.get(page);
  }

  heading() {
    return this.title;
  }
}

describe("a spy", () => {
  it("keeps the behaviour and the state of the double", async () => {
    const notebook = new InMemoryNotebookSpy("Obras");

    await notebook.write(1, "Leiria");

    expect(await notebook.read(1)).toBe("Leiria");
    expect(await notebook.read(2)).toBeUndefined();
    expect(notebook.heading()).toBe("Obras");
  });

  it("records each call to the double's methods, in order", async () => {
    const notebook = new InMemoryNotebookSpy("Obras");

    await notebook.write(1, "Leiria");
    await notebook.read(1);

    expect(notebook.calls).toEqual([
      { method: "write", args: [1, "Leiria"] },
      { method: "read", args: [1] },
    ]);
  });

  it("lists the arguments of the calls to one method", async () => {
    const notebook = new InMemoryNotebookSpy("Obras");

    await notebook.write(1, "Leiria");
    await notebook.write(2, "Pombal");
    await notebook.read(1);

    expect(notebook.callsTo("write")).toEqual([
      [1, "Leiria"],
      [2, "Pombal"],
    ]);
  });

  it("does not record a method that does not call record", () => {
    const notebook = new InMemoryNotebookSpy("Obras");

    notebook.heading();
    notebook.callsTo("read");

    expect(notebook.calls).toEqual([]);
  });
});
