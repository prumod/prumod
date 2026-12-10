import { randomUUID } from "node:crypto";
import { createDb } from "@prumod/db";
import {
  anuncioTable,
  concursoTable,
  entidadeAdjudicanteTable,
  loteTable,
} from "@prumod/db/schema/concursos";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createDisposableDatabase,
  type DisposableDatabase,
} from "../../../../../../../tests/support/disposableDatabase.js";
import { Citation } from "../../domain/Citation.value.js";
import { CitationSource, type CitableField } from "../../domain/CitationSource.value.js";
import {
  ContextItem,
  type ContextAuthor,
  type ContextTargets,
} from "../../domain/ContextItem.entity.js";
import { defaultSearch } from "../../../../../../shared/modules/discovery/discovery.js";
import { ContextItemSent } from "../../domain/exceptions/contextItemSent.exception.js";
import { contextItemTable } from "../../infra/outgoing/drizzle/contextItemTable.server.js";
import type { SaveTurnRecord } from "../conversation/conversation.repository.js";
import { DrizzleConversationRepository } from "../conversation/DrizzleConversationRepository.server.js";
import { saveTurnUnderClaim } from "../../../../../../../tests/support/saveTurnUnderClaim.js";
import type { ContextItemRepository } from "./contextItem.repository.js";
import { InMemoryContextItemRepositorySpy } from "./InMemoryContextItemRepositorySpy.js";
import { DrizzleContextItemRepository } from "./DrizzleContextItemRepository.server.js";

// Shared contract test for both ContextItemRepository adapters: runs against
// InMemoryContextItemRepositorySpy and DrizzleContextItemRepository as cairn_web. A person's items
// are reachable only by that person, in that company.

/** The person whose request's turn sends items: their company and their account. */
interface TurnOwner {
  readonly companyId: string;
  readonly userId: string;
}

/** The items that a turn writes with its reply, and the reply's message id. */
interface TurnWrites {
  readonly messageId: string;
  readonly items: readonly ContextItem[];
}

interface ContextItemFixture {
  companyA: string;
  companyB: string;
  userA: string;
  userB: string;
  /** Three lotes that exist, for the items to refer to. */
  loteIds: readonly string[];
  /** A concurso and its current anúncio, that a citation refers to. */
  concursoId: string;
  anuncioId: string;
  repository(): ContextItemRepository;
  reset(): Promise<void>;
  /** Removes the person's account: their items stay with the company and no one can load them. */
  removeUser(userId: string): Promise<void>;
  removeCompany(companyId: string): Promise<void>;
  /** The items stored for every person and company, loadable or not. */
  storedCount(): Promise<number>;
  /** Marks the person's unsent item as sent with a message, as a request's turn does. */
  sendItem(item: ContextItem): Promise<void>;
  /**
   * A request's turn of the owner that sends the given item ids, whoever wrote them; with `writes`,
   * the turn's reply also writes those items.
   */
  sendTurn(owner: TurnOwner, sentIds: readonly string[], writes?: TurnWrites): Promise<void>;
  close(): Promise<void>;
}

/** The targets of a comment; a missing item has none, and a citation has none to read. */
function targetsOf(item: ContextItem | undefined): ContextTargets | undefined {
  if (item === undefined) return undefined;

  if (item.content.kind !== "comment") throw new Error("A citation has no targets.");

  return item.content.targets;
}

function createInMemoryFixture(): ContextItemFixture {
  let repo = new InMemoryContextItemRepositorySpy();

  const sendTurn = async (owner: TurnOwner, sentIds: readonly string[], writes?: TurnWrites) => {
    repo.attachTurn({
      companyId: owner.companyId,
      ownerUserId: owner.userId,
      messageId: writes?.messageId ?? randomUUID(),
      added: writes?.items ?? [],
      sentIds,
    });
  };

  return {
    companyA: randomUUID(),
    companyB: randomUUID(),
    userA: "user-ana",
    userB: "user-bruno",
    loteIds: [randomUUID(), randomUUID(), randomUUID()],
    concursoId: randomUUID(),
    anuncioId: randomUUID(),
    repository() {
      return repo;
    },
    async reset() {
      repo = new InMemoryContextItemRepositorySpy();
    },
    async removeUser(userId) {
      repo.anonymizeOwner(userId);
    },
    async removeCompany(companyId) {
      repo.removeCompany(companyId);
    },
    async storedCount() {
      return repo.storedCount();
    },
    sendTurn,
    async sendItem(item) {
      await sendTurn({ companyId: item.companyId, userId: item.ownerUserId }, [item.id]);
    },
    async close() {},
  };
}

async function createDrizzleFixture(): Promise<
  ContextItemFixture & {
    removeLote(id: string): Promise<void>;
    removeConcurso(id: string): Promise<void>;
    removeAnuncio(id: string): Promise<void>;
    /** Inserts a citation row of the fixture's concurso as cairn_web, bypassing the domain. */
    insertCitationRow(excerpt: string): Promise<void>;
  }
> {
  const database: DisposableDatabase = await createDisposableDatabase();
  const webDb = createDb({ DATABASE_URL: database.urlAs("cairn_web") });
  const repo = new DrizzleContextItemRepository(webDb);
  const companyA = randomUUID();
  const companyB = randomUUID();
  const userA = "user-ana";
  const userB = "user-bruno";
  const loteIds = [randomUUID(), randomUUID(), randomUUID()];
  const concursoId = randomUUID();
  const anuncioId = randomUUID();
  /** The conversation each person's turns go to: the first turn starts it, later ones continue it. */
  const conversations = new Map<string, { readonly id: string; readonly messages: number }>();

  async function seed() {
    conversations.clear();
    await database.admin.query(
      'TRUNCATE TABLE context_item_target, context_item, lote, concurso, entidade_adjudicante, company_alvara, company, session, account, verification, user_access, "user" RESTART IDENTITY CASCADE',
    );
    await database.admin.query(
      `INSERT INTO company (id, name, morada, location_label, latitude, longitude, radius_km)
       VALUES
         ($1, 'Empresa A', 'Rua A', 'Leiria', 39.7436, -8.8071, 50),
         ($2, 'Empresa B', 'Rua B', 'Faro', 37.0194, -7.9304, 40)`,
      [companyA, companyB],
    );
    await database.admin.query(
      `INSERT INTO "user" (id, name, email, "emailVerified")
       VALUES
         ($1, 'Ana', 'ana@exemplo.test', true),
         ($2, 'Bruno', 'bruno@exemplo.test', true)`,
      [userA, userB],
    );

    const [entidade] = await database.db
      .insert(entidadeAdjudicanteTable)
      .values({
        nipcFlag: true,
        designacao: "Município de teste",
        designacaoNormalizada: "municipio de teste",
      })
      .returning({ id: entidadeAdjudicanteTable.id });

    await database.db.insert(concursoTable).values({
      id: concursoId,
      entidadeId: entidade!.id,
      titulo: "Escola Básica de Marrazes",
      texto: "Anúncio público.",
      publicationDate: "2026-12-02",
      deadline: new Date("2026-12-14T17:00:00Z"),
      alterado: false,
      intencaoCancelamento: false,
      lotesAlterados: false,
    });

    await database.db.insert(anuncioTable).values({
      id: anuncioId,
      concursoId,
      fonte: "dr",
      identificacao: anuncioId,
      numero: "1001/2026",
      publicationDate: "2026-12-02",
      isCurrent: true,
    });

    await database.db.insert(loteTable).values(
      loteIds.map((id, index) => ({
        id,
        concursoId,
        numero: index + 1,
        obra: "Obra",
        placeKind: "freguesia" as const,
        placeId: "100000",
        distritoCode: "10",
        localAnuncio: [],
        latitude: 39.74,
        longitude: -8.8,
        pointApproximate: false,
        valorCents: 1_000_000,
        categoriaCpv: "1",
      })),
    );
  }

  await seed();

  const sendTurn = async (owner: TurnOwner, sentIds: readonly string[], writes?: TurnWrites) => {
    const key = `${owner.companyId}:${owner.userId}`;
    const open = conversations.get(key);
    const conversation = { id: open?.id ?? randomUUID(), position: (open?.messages ?? 0) + 1 };

    conversations.set(key, { id: conversation.id, messages: conversation.position });

    const saved = await saveTurnUnderClaim(
      new DrizzleConversationRepository(webDb),
      turnSending(owner, sentIds, conversation, writes),
    );

    if (!saved.isOk) throw new Error(saved.error.message);
  };

  return {
    companyA,
    companyB,
    userA,
    userB,
    loteIds,
    concursoId,
    anuncioId,
    repository() {
      return repo;
    },
    reset: seed,
    async removeUser(userId) {
      await database.admin.query('DELETE FROM "user" WHERE id = $1', [userId]);
    },
    async removeCompany(companyId) {
      await database.admin.query("DELETE FROM company WHERE id = $1", [companyId]);
    },
    async removeLote(id) {
      await database.admin.query("DELETE FROM lote WHERE id = $1", [id]);
    },
    async removeConcurso(id) {
      await database.admin.query("DELETE FROM concurso WHERE id = $1", [id]);
    },
    async removeAnuncio(id) {
      await database.admin.query("DELETE FROM anuncio WHERE id = $1", [id]);
    },
    async insertCitationRow(excerpt) {
      await webDb.insert(contextItemTable).values({
        id: randomUUID(),
        companyId: companyA,
        ownerUserId: userA,
        kind: "citation",
        author: "person",
        text: "",
        concursoId,
        anuncioId,
        loteId: null,
        field: "entidade",
        excerpt,
      });
    },
    async storedCount() {
      const { rows } = await database.admin.query(
        "SELECT count(*)::int AS count FROM context_item",
      );

      return rows[0].count;
    },
    sendTurn,
    async sendItem(item) {
      await sendTurn({ companyId: item.companyId, userId: item.ownerUserId }, [item.id]);
    },
    close: () => database.close(),
  };
}

const T0 = new Date("2026-12-02T10:00:00Z");
const T1 = new Date("2026-12-02T10:15:00Z");

function commentOf(
  fixture: ContextItemFixture,
  owner: { companyId: string; userId: string },
  input: {
    text?: string;
    targets?: ContextTargets;
    now?: Date;
    id?: string;
    author?: ContextAuthor;
  } = {},
) {
  const made = ContextItem.comment({
    id: input.id ?? randomUUID(),
    companyId: owner.companyId,
    ownerUserId: owner.userId,
    author: input.author ?? "person",
    text: input.text ?? "Vale a pena ver",
    targets: input.targets ?? { kind: "lotes", ids: [fixture.loteIds[0]!] },
    now: input.now ?? T0,
  });

  if (!made.isOk) throw new Error(made.error.message);

  return made.value;
}

/** A citation of the fixture's concurso and anúncio; an obra cites the lote it belongs to. */
function citationOf(
  fixture: ContextItemFixture,
  owner: { companyId: string; userId: string },
  input: {
    note?: string;
    excerpt?: string;
    field?: CitableField;
    loteId?: string;
    id?: string;
    author?: ContextAuthor;
    now?: Date;
  } = {},
) {
  const field = input.field ?? "entidade";

  const source = CitationSource.make({
    field,
    concursoId: fixture.concursoId,
    anuncioId: fixture.anuncioId,
    loteId: field === "obra" ? (input.loteId ?? fixture.loteIds[0]!) : null,
  });

  const citation = Citation.make({ source, excerpt: input.excerpt ?? "Município de teste" });

  const made = ContextItem.citation({
    id: input.id ?? randomUUID(),
    companyId: owner.companyId,
    ownerUserId: owner.userId,
    author: input.author ?? "person",
    note: input.note ?? "Confirmar a entidade",
    citation,
    now: input.now ?? T0,
  });

  if (!made.isOk) throw new Error(made.error.message);

  return made.value;
}

/** A request's turn of the owner that sends the ids with its message, as the request's batch writes it. */
function turnSending(
  owner: TurnOwner,
  sentIds: readonly string[],
  conversation: { readonly id: string; readonly position: number },
  writes?: TurnWrites,
): SaveTurnRecord {
  return {
    companyId: owner.companyId,
    ownerUserId: owner.userId,
    conversationId: conversation.id,
    createConversation: conversation.position === 1,
    message: {
      id: writes?.messageId ?? randomUUID(),
      position: conversation.position,
      kind: "request",
      text: "Pedido",
      viewAtSend: defaultSearch,
      turnInput: "Bloco + Pedido",
      createdAt: T0,
    },
    run: {
      id: randomUUID(),
      position: 1,
      modelMessages: [{ role: "assistant", content: "Resposta" }],
      outcome: "completed",
      reply: "Resposta",
      createdAt: T0,
    },
    steps: [],
    contextItems: { added: [...(writes?.items ?? [])], sentIds },
    usageDay: "2026-12-02",
    claimUntil: new Date("2026-12-02T10:03:00Z"),
  };
}

function describeContract(name: string, createFixture: () => Promise<ContextItemFixture>) {
  describe(name, () => {
    let fixture: ContextItemFixture;

    beforeAll(async () => {
      fixture = await createFixture();
    });

    beforeEach(async () => {
      await fixture.reset();
    });

    afterAll(async () => {
      await fixture?.close();
    });

    const ana = () => ({ companyId: fixture.companyA, userId: fixture.userA });
    const bruno = () => ({ companyId: fixture.companyA, userId: fixture.userB });
    const anaInB = () => ({ companyId: fixture.companyB, userId: fixture.userA });

    it("finds an added item with its text, its targets and its times", async () => {
      const repo = fixture.repository();

      const item = commentOf(fixture, ana(), {
        targets: { kind: "lotes", ids: [fixture.loteIds[0]!, fixture.loteIds[1]!] },
      });

      await repo.add(item);

      const found = await repo.find(fixture.companyA, fixture.userA, item.id);

      expect(found?.text).toBe("Vale a pena ver");
      expect(targetsOf(found)).toEqual(targetsOf(item));
      expect(found?.createdAt).toEqual(T0);
      expect(found?.updatedAt).toEqual(T0);
    });

    it("keeps the places of an item as places", async () => {
      const repo = fixture.repository();
      const item = commentOf(fixture, ana(), { targets: { kind: "places", ids: ["1003", "11"] } });

      await repo.add(item);

      expect(targetsOf(await repo.find(fixture.companyA, fixture.userA, item.id))).toEqual(
        targetsOf(item),
      );
    });

    it("keeps who wrote the item: the person or the assistant", async () => {
      const repo = fixture.repository();
      const byPerson = commentOf(fixture, ana(), { author: "person" });
      const byAssistant = commentOf(fixture, ana(), { author: "assistant" });

      await repo.add(byPerson);
      await repo.add(byAssistant);

      expect((await repo.find(fixture.companyA, fixture.userA, byPerson.id))?.author).toBe(
        "person",
      );
      expect((await repo.find(fixture.companyA, fixture.userA, byAssistant.id))?.author).toBe(
        "assistant",
      );
    });

    it("never shows an item to another person of the same company", async () => {
      const repo = fixture.repository();
      const item = commentOf(fixture, ana());

      await repo.add(item);

      expect(await repo.find(fixture.companyA, fixture.userB, item.id)).toBeUndefined();
      expect(await repo.unsentOf(fixture.companyA, fixture.userB)).toEqual([]);
    });

    it("never shows an item to the same person in another company", async () => {
      const repo = fixture.repository();
      const item = commentOf(fixture, ana());

      await repo.add(item);

      expect(await repo.find(fixture.companyB, fixture.userA, item.id)).toBeUndefined();
      expect(await repo.unsentOf(fixture.companyB, fixture.userA)).toEqual([]);
    });

    it("lists the person's items oldest first, equal times by id", async () => {
      const repo = fixture.repository();

      const first = commentOf(fixture, ana(), {
        id: "00000000-0000-4000-8000-000000000002",
        now: T0,
      });

      const second = commentOf(fixture, ana(), {
        id: "00000000-0000-4000-8000-000000000001",
        now: T0,
      });

      const later = commentOf(fixture, ana(), {
        id: "00000000-0000-4000-8000-000000000000",
        now: T1,
      });

      await repo.add(later);
      await repo.add(first);
      await repo.add(second);

      expect((await repo.unsentOf(fixture.companyA, fixture.userA)).map((item) => item.id)).toEqual(
        [second.id, first.id, later.id],
      );
    });

    it("saves the text and the edit time and nothing else", async () => {
      const repo = fixture.repository();

      const item = commentOf(fixture, ana(), {
        targets: { kind: "lotes", ids: [fixture.loteIds[0]!, fixture.loteIds[1]!] },
      });

      await repo.add(item);

      const edited = item.edit("Outro texto", T1);

      if (!edited.isOk) throw new Error(edited.error.message);

      await repo.save(edited.value);

      const found = await repo.find(fixture.companyA, fixture.userA, item.id);

      expect(found?.text).toBe("Outro texto");
      expect(found?.updatedAt).toEqual(T1);
      expect(found?.createdAt).toEqual(T0);
      expect(targetsOf(found)).toEqual(targetsOf(item));
    });

    it("makes the person the author of an assistant's comment that they edit", async () => {
      const repo = fixture.repository();
      const item = commentOf(fixture, ana(), { author: "assistant" });

      await repo.add(item);

      const edited = item.edit("Corrigido pela Ana", T1);

      if (!edited.isOk) throw new Error(edited.error.message);

      await repo.save(edited.value);

      const found = await repo.find(fixture.companyA, fixture.userA, item.id);

      expect(found?.author).toBe("person");
      expect(found?.text).toBe("Corrigido pela Ana");
    });

    it("does not let a save of another person change the item", async () => {
      const repo = fixture.repository();
      const item = commentOf(fixture, ana());

      await repo.add(item);

      await repo.save(
        new ContextItem(
          item.id,
          fixture.companyA,
          fixture.userB,
          item.author,
          "Do Bruno",
          item.content,
          T0,
          T1,
        ),
      );

      const found = await repo.find(fixture.companyA, fixture.userA, item.id);

      expect(found?.text).toBe("Vale a pena ver");
      expect(found?.ownerUserId).toBe(fixture.userA);
      expect(await repo.unsentOf(fixture.companyA, fixture.userB)).toEqual([]);
    });

    it("does not let a save in another company change the item", async () => {
      const repo = fixture.repository();
      const item = commentOf(fixture, ana());

      await repo.add(item);

      await repo.save(
        new ContextItem(
          item.id,
          fixture.companyB,
          fixture.userA,
          item.author,
          "Da outra empresa",
          item.content,
          T0,
          T1,
        ),
      );

      const found = await repo.find(fixture.companyA, fixture.userA, item.id);

      expect(found?.text).toBe("Vale a pena ver");
      expect(found?.companyId).toBe(fixture.companyA);
      expect(await repo.unsentOf(fixture.companyB, fixture.userA)).toEqual([]);
    });

    it("removes only the person's item", async () => {
      const repo = fixture.repository();
      const item = commentOf(fixture, ana());

      await repo.add(item);
      await repo.remove(fixture.companyA, fixture.userB, item.id);
      await repo.remove(fixture.companyB, fixture.userA, item.id);

      expect(await repo.find(fixture.companyA, fixture.userA, item.id)).toBeDefined();

      await repo.remove(fixture.companyA, fixture.userA, item.id);

      expect(await repo.find(fixture.companyA, fixture.userA, item.id)).toBeUndefined();
    });

    it("clears only the unsent items of that person in that company", async () => {
      const repo = fixture.repository();
      const mine = commentOf(fixture, ana());
      const brunos = commentOf(fixture, bruno());
      const inOther = commentOf(fixture, anaInB());

      await repo.add(mine);
      await repo.add(brunos);
      await repo.add(inOther);

      await repo.clearUnsent(fixture.companyA, fixture.userA);

      expect(await repo.unsentOf(fixture.companyA, fixture.userA)).toEqual([]);
      expect((await repo.unsentOf(fixture.companyA, fixture.userB)).map((item) => item.id)).toEqual(
        [brunos.id],
      );
      expect((await repo.unsentOf(fixture.companyB, fixture.userA)).map((item) => item.id)).toEqual(
        [inOther.id],
      );
    });

    it("keeps the items of a removed account with the company, and no one can load them", async () => {
      const repo = fixture.repository();
      const item = commentOf(fixture, ana());

      await repo.add(item);
      await fixture.removeUser(fixture.userA);

      expect(await fixture.storedCount()).toBe(1);
      expect(await repo.find(fixture.companyA, fixture.userA, item.id)).toBeUndefined();
      expect(await repo.unsentOf(fixture.companyA, fixture.userA)).toEqual([]);
      expect(await repo.unsentOf(fixture.companyA, fixture.userB)).toEqual([]);
    });

    it("deletes the items of a removed company", async () => {
      const repo = fixture.repository();

      await repo.add(commentOf(fixture, ana()));
      await repo.add(commentOf(fixture, anaInB()));
      await fixture.removeCompany(fixture.companyA);

      expect(await fixture.storedCount()).toBe(1);
      expect(await repo.unsentOf(fixture.companyA, fixture.userA)).toEqual([]);
    });

    describe("a sent item", () => {
      it("is not saved: a save that the send overtook is refused, and the text stays", async () => {
        const repo = fixture.repository();
        const item = commentOf(fixture, ana());

        await repo.add(item);

        const edited = item.edit("Outro texto", T1);

        if (!edited.isOk) throw new Error(edited.error.message);

        await fixture.sendItem(item);

        const saved = await repo.save(edited.value);

        expect(saved.isOk ? undefined : saved.error).toBeInstanceOf(ContextItemSent);

        const found = await repo.find(fixture.companyA, fixture.userA, item.id);

        expect(found?.text).toBe("Vale a pena ver");
        expect(found?.isUnsent).toBe(false);
      });

      it("is not removed: a remove that the send overtook is refused, and the item stays", async () => {
        const repo = fixture.repository();
        const item = commentOf(fixture, ana());

        await repo.add(item);
        await fixture.sendItem(item);

        const removed = await repo.remove(fixture.companyA, fixture.userA, item.id);

        expect(removed.isOk ? undefined : removed.error).toBeInstanceOf(ContextItemSent);
        expect(await repo.find(fixture.companyA, fixture.userA, item.id)).toBeDefined();
      });
    });

    describe("what a turn sends", () => {
      it("sends only the owner's unsent items: another person's, another company's and a sent one stay as they are", async () => {
        const repo = fixture.repository();
        const mine = commentOf(fixture, ana());
        const brunos = commentOf(fixture, bruno());
        const inOther = commentOf(fixture, anaInB());

        await repo.add(mine);
        await repo.add(brunos);
        await repo.add(inOther);
        await fixture.sendTurn(ana(), [mine.id, brunos.id, inOther.id, mine.id]);

        expect((await repo.find(fixture.companyA, fixture.userA, mine.id))?.isUnsent).toBe(false);
        expect((await repo.find(fixture.companyA, fixture.userB, brunos.id))?.isUnsent).toBe(true);
        expect((await repo.find(fixture.companyB, fixture.userA, inOther.id))?.isUnsent).toBe(true);
      });

      it("keeps the message an item was first sent with, when a later turn names it again", async () => {
        const repo = fixture.repository();
        const item = commentOf(fixture, ana());

        await repo.add(item);
        await fixture.sendTurn(ana(), [item.id]);

        const first = await repo.find(fixture.companyA, fixture.userA, item.id);

        await fixture.sendTurn(ana(), [item.id]);

        const again = await repo.find(fixture.companyA, fixture.userA, item.id);

        expect(first?.sentWithMessageId).toEqual(expect.any(String));
        expect(again?.sentWithMessageId).toBe(first?.sentWithMessageId);
      });

      it("lists the person's sent items oldest first, with no unsent item and no one else's", async () => {
        const repo = fixture.repository();

        const first = commentOf(fixture, ana(), {
          id: "00000000-0000-4000-8000-000000000002",
          now: T0,
        });

        const second = commentOf(fixture, ana(), {
          id: "00000000-0000-4000-8000-000000000001",
          now: T0,
        });

        const unsent = commentOf(fixture, ana(), { now: T0 });
        const brunos = commentOf(fixture, bruno(), { now: T0 });

        await repo.add(first);
        await repo.add(second);
        await repo.add(unsent);
        await repo.add(brunos);
        await fixture.sendTurn(ana(), [first.id, second.id]);
        await fixture.sendTurn(bruno(), [brunos.id]);

        expect((await repo.sentOf(fixture.companyA, fixture.userA)).map((item) => item.id)).toEqual(
          [second.id, first.id],
        );
      });

      it("clears only the unsent items: a sent one stays sent and listed", async () => {
        const repo = fixture.repository();
        const sent = commentOf(fixture, ana());
        const unsent = commentOf(fixture, ana());

        await repo.add(sent);
        await repo.add(unsent);
        await fixture.sendTurn(ana(), [sent.id]);
        await repo.clearUnsent(fixture.companyA, fixture.userA);

        expect(await repo.unsentOf(fixture.companyA, fixture.userA)).toEqual([]);
        expect((await repo.sentOf(fixture.companyA, fixture.userA)).map((item) => item.id)).toEqual(
          [sent.id],
        );
      });
    });

    describe("an assistant's item", () => {
      it("is no longer written by its reply once the person edits it, on both adapters", async () => {
        const repo = fixture.repository();
        const messageId = randomUUID();
        const item = commentOf(fixture, ana(), { author: "assistant" });

        await fixture.sendTurn(ana(), [], { messageId, items: [item.writtenIn(messageId)] });

        const edited = item.edit("Corrigido pela Ana", T1);

        if (!edited.isOk) throw new Error(edited.error.message);

        await repo.save(edited.value);

        const found = await repo.find(fixture.companyA, fixture.userA, item.id);

        // result verification: the edit clears the reply that wrote the item, and the store keeps that
        expect(found?.writtenInMessageId).toBeNull();
        expect(found?.author).toBe("person");
      });
    });

    describe("a citation", () => {
      it("finds an added citation with its excerpt, its source, its note and its times", async () => {
        const repo = fixture.repository();
        const item = citationOf(fixture, ana(), { field: "obra", note: "Confirmar a obra" });

        await repo.add(item);

        const found = await repo.find(fixture.companyA, fixture.userA, item.id);

        expect(found?.kind).toBe("citation");
        expect(found?.content).toEqual(item.content);
        expect(found?.text).toBe("Confirmar a obra");
        expect(found?.createdAt).toEqual(T0);
        expect(found?.updatedAt).toEqual(T0);
      });

      it("saves the note and nothing else", async () => {
        const repo = fixture.repository();
        const item = citationOf(fixture, ana(), { note: "Confirmar a entidade" });

        await repo.add(item);

        const edited = item.edit("Outra nota", T1);

        if (!edited.isOk) throw new Error(edited.error.message);

        await repo.save(edited.value);

        const found = await repo.find(fixture.companyA, fixture.userA, item.id);

        expect(found?.text).toBe("Outra nota");
        expect(found?.updatedAt).toEqual(T1);
        expect(found?.createdAt).toEqual(T0);
        expect(found?.content).toEqual(item.content);
      });

      it("makes the person the author of an assistant's citation that they edit", async () => {
        const repo = fixture.repository();
        const item = citationOf(fixture, ana(), { author: "assistant" });

        await repo.add(item);

        const edited = item.edit("Corrigido pela Ana", T1);

        if (!edited.isOk) throw new Error(edited.error.message);

        await repo.save(edited.value);

        expect((await repo.find(fixture.companyA, fixture.userA, item.id))?.author).toBe("person");
      });

      it("never shows a citation to another person or to the same person in another company", async () => {
        const repo = fixture.repository();
        const item = citationOf(fixture, ana());

        await repo.add(item);

        expect(await repo.find(fixture.companyA, fixture.userB, item.id)).toBeUndefined();
        expect(await repo.find(fixture.companyB, fixture.userA, item.id)).toBeUndefined();
        expect(await repo.unsentOf(fixture.companyA, fixture.userB)).toEqual([]);
        expect(await repo.unsentOf(fixture.companyB, fixture.userA)).toEqual([]);
      });

      it("does not let a save of another person or company change its excerpt, source or text", async () => {
        const repo = fixture.repository();

        const item = citationOf(fixture, ana(), {
          field: "obra",
          note: "Confirmar a obra",
          excerpt: "Requalificação",
        });

        await repo.add(item);

        await repo.save(
          citationOf(fixture, bruno(), {
            id: item.id,
            field: "entidade",
            excerpt: "Outro excerto",
            note: "Do Bruno",
          }),
        );
        await repo.save(
          citationOf(fixture, anaInB(), {
            id: item.id,
            field: "entidade",
            excerpt: "Outro excerto",
            note: "Da outra empresa",
          }),
        );

        const found = await repo.find(fixture.companyA, fixture.userA, item.id);

        expect(found?.text).toBe("Confirmar a obra");
        expect(found?.content).toEqual(item.content);
        expect(found?.ownerUserId).toBe(fixture.userA);
      });

      it("removes only the person's citation", async () => {
        const repo = fixture.repository();
        const item = citationOf(fixture, ana());

        await repo.add(item);
        await repo.remove(fixture.companyA, fixture.userB, item.id);
        await repo.remove(fixture.companyB, fixture.userA, item.id);

        expect(await repo.find(fixture.companyA, fixture.userA, item.id)).toBeDefined();

        await repo.remove(fixture.companyA, fixture.userA, item.id);

        expect(await repo.find(fixture.companyA, fixture.userA, item.id)).toBeUndefined();
      });

      it("clears the unsent citations and comments of that person in that company, and no others", async () => {
        const repo = fixture.repository();
        const mine = citationOf(fixture, ana());
        const brunos = commentOf(fixture, bruno());
        const inOther = citationOf(fixture, anaInB());

        await repo.add(mine);
        await repo.add(brunos);
        await repo.add(inOther);

        await repo.clearUnsent(fixture.companyA, fixture.userA);

        expect(await repo.unsentOf(fixture.companyA, fixture.userA)).toEqual([]);
        expect(
          (await repo.unsentOf(fixture.companyA, fixture.userB)).map((item) => item.id),
        ).toEqual([brunos.id]);
        expect(
          (await repo.unsentOf(fixture.companyB, fixture.userA)).map((item) => item.id),
        ).toEqual([inOther.id]);
      });

      it("lists citations and comments oldest first, equal times by id", async () => {
        const repo = fixture.repository();

        const first = citationOf(fixture, ana(), {
          id: "00000000-0000-4000-8000-000000000002",
          now: T0,
        });

        const second = commentOf(fixture, ana(), {
          id: "00000000-0000-4000-8000-000000000001",
          now: T0,
        });

        const later = citationOf(fixture, ana(), {
          id: "00000000-0000-4000-8000-000000000000",
          now: T1,
        });

        await repo.add(later);
        await repo.add(first);
        await repo.add(second);

        expect(
          (await repo.unsentOf(fixture.companyA, fixture.userA)).map((item) => item.id),
        ).toEqual([second.id, first.id, later.id]);
      });

      it("keeps the citations of a removed account with the company, and no one can load them", async () => {
        const repo = fixture.repository();

        await repo.add(citationOf(fixture, ana()));
        await fixture.removeUser(fixture.userA);

        expect(await fixture.storedCount()).toBe(1);
        expect(await repo.unsentOf(fixture.companyA, fixture.userA)).toEqual([]);
        expect(await repo.unsentOf(fixture.companyA, fixture.userB)).toEqual([]);
      });

      it("deletes the citations of a removed company", async () => {
        const repo = fixture.repository();

        await repo.add(citationOf(fixture, ana()));
        await repo.add(citationOf(fixture, anaInB()));
        await fixture.removeCompany(fixture.companyA);

        expect(await fixture.storedCount()).toBe(1);
        expect(await repo.unsentOf(fixture.companyA, fixture.userA)).toEqual([]);
      });
    });
  });
}

describeContract("InMemoryContextItemRepositorySpy", async () => createInMemoryFixture());

describeContract("DrizzleContextItemRepository", createDrizzleFixture);

describe("DrizzleContextItemRepository, what a citation refers to", () => {
  let fixture: Awaited<ReturnType<typeof createDrizzleFixture>>;

  beforeAll(async () => {
    fixture = await createDrizzleFixture();
  });

  afterAll(async () => {
    await fixture?.close();
  });

  it("cannot be deleted: its concurso, while a citation refers to it", async () => {
    const item = citationOf(fixture, { companyId: fixture.companyA, userId: fixture.userA });

    await fixture.repository().add(item);

    await expect(fixture.removeConcurso(fixture.concursoId)).rejects.toThrow();

    expect(await fixture.repository().find(fixture.companyA, fixture.userA, item.id)).toBeDefined();
  });

  it("cannot be deleted: its anúncio, while a citation refers to it", async () => {
    const item = citationOf(fixture, { companyId: fixture.companyA, userId: fixture.userA });

    await fixture.repository().add(item);

    await expect(fixture.removeAnuncio(fixture.anuncioId)).rejects.toThrow();

    expect(await fixture.repository().find(fixture.companyA, fixture.userA, item.id)).toBeDefined();
  });

  it("cannot be deleted: its lote, while an obra citation refers to it", async () => {
    const item = citationOf(
      fixture,
      { companyId: fixture.companyA, userId: fixture.userA },
      { field: "obra", loteId: fixture.loteIds[1]! },
    );

    await fixture.repository().add(item);

    await expect(fixture.removeLote(fixture.loteIds[1]!)).rejects.toThrow();

    expect(await fixture.repository().find(fixture.companyA, fixture.userA, item.id)).toBeDefined();
  });
});

describe("DrizzleContextItemRepository, an excerpt that is only whitespace", () => {
  let fixture: Awaited<ReturnType<typeof createDrizzleFixture>>;

  beforeAll(async () => {
    fixture = await createDrizzleFixture();
  });

  afterAll(async () => {
    await fixture?.close();
  });

  // Every character that String.prototype.trim() removes: isValidExcerpt refuses a text of only these.
  const trimmed = Array.from({ length: 0x10000 }, (_, code) => String.fromCharCode(code)).filter(
    (char) => char.trim() === "",
  );

  it.each([...trimmed, "\t\n\r ", "\u00A0 \u3000"])(
    "refuses, as cairn_web, the excerpt %j, which holds only whitespace",
    async (excerpt) => {
      // The wrapper's message names only the query; its cause is the database's check violation.
      await expect(fixture.insertCitationRow(excerpt)).rejects.toMatchObject({
        cause: { code: "23514", constraint: "context_item_citation_check" },
      });
    },
  );
});

describe("DrizzleContextItemRepository, a lote that an item refers to", () => {
  let fixture: Awaited<ReturnType<typeof createDrizzleFixture>>;

  beforeAll(async () => {
    fixture = await createDrizzleFixture();
  });

  afterAll(async () => {
    await fixture?.close();
  });

  it("cannot be deleted while an item refers to it", async () => {
    const item = commentOf(fixture, { companyId: fixture.companyA, userId: fixture.userA });

    await fixture.repository().add(item);

    await expect(fixture.removeLote(fixture.loteIds[0]!)).rejects.toThrow();

    expect(await fixture.repository().find(fixture.companyA, fixture.userA, item.id)).toBeDefined();
  });
});
