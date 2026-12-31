import { createDb } from "@prumod/db";
import {
  anuncioTable,
  concursoTable,
  entidadeAdjudicanteTable,
  loteTable,
} from "@prumod/db/schema/concursos";
import { eq } from "drizzle-orm";
import {
  assistantUsageTable,
  DrizzleAssistantPreferenceRepository,
  DrizzleContextItemRepository,
  DrizzleConversationRepository,
} from "../../src/pages/discovery/modules/assistant/assistant.server.js";
import {
  DrizzleLoteCategoriaRepository,
  DrizzleLoteRepository,
  DrizzleRecolhaRepository,
} from "../../src/shared/modules/discovery/discovery.server.js";
import { Company } from "../../src/shared/modules/company/company.js";
import {
  companyAlvaraTable,
  companyTable,
  DrizzleCompanyRepository,
} from "../../src/shared/modules/company/company.server.js";
import { createDisposableDatabase, type DisposableDatabase } from "./disposableDatabase.js";
import {
  ANA_ID,
  BRUNO_ID,
  type ConcursoInput,
  type AssistantStore,
  seedConcursos,
} from "./assistantWorld.js";

export class DatabaseAssistantStore implements AssistantStore {
  private readonly webDb;
  private readonly companyRepo;
  private readonly conversationRepo;

  private constructor(private readonly database: DisposableDatabase) {
    this.webDb = createDb({ DATABASE_URL: database.urlAs("cairn_web") });
    this.companyRepo = new DrizzleCompanyRepository(this.webDb);
    this.conversationRepo = new DrizzleConversationRepository(this.webDb);
  }

  async refuseStepUpdates(when: string): Promise<() => Promise<void>> {
    const { admin } = this.database;

    await admin.query(
      `CREATE OR REPLACE FUNCTION refuse_step_update() RETURNS trigger LANGUAGE plpgsql AS
       $$ BEGIN RAISE EXCEPTION 'the test refuses this update of a step'; END $$`,
    );
    await admin.query(
      `CREATE TRIGGER refuse_step_update BEFORE UPDATE ON assistant_step
       FOR EACH ROW WHEN (${when}) EXECUTE FUNCTION refuse_step_update()`,
    );

    return async () => {
      await admin.query("DROP TRIGGER IF EXISTS refuse_step_update ON assistant_step");
    };
  }

  static async create() {
    return new DatabaseAssistantStore(await createDisposableDatabase());
  }

  async reset(company: Company, concursos: readonly ConcursoInput[]) {
    const { admin, db } = this.database;

    await admin.query(
      'TRUNCATE TABLE assistant_step, assistant_run, conversation_message, conversation, assistant_usage, assistant_preference, lote_categoria_manual, lote, concurso, entidade_adjudicante, company_alvara, company, session, account, verification, user_access, "user" RESTART IDENTITY CASCADE',
    );

    await db.insert(companyTable).values({
      id: company.id,
      name: company.name,
      morada: company.morada,
      locationLabel: company.location.value,
      latitude: company.location.latitude,
      longitude: company.location.longitude,
      radiusKm: company.radius,
    });

    if (company.alvara.entries.length > 0) {
      await db.insert(companyAlvaraTable).values(
        company.alvara.entries.map((entry) => ({
          companyId: company.id,
          subcategoria: entry.subcategoria,
          classe: entry.classe,
        })),
      );
    }

    await admin.query(
      `INSERT INTO "user" (id, name, email, "emailVerified")
       VALUES
         ($1, 'Ana', 'ana@exemplo.test', true),
         ($2, 'Bruno', 'bruno@exemplo.test', true)`,
      [ANA_ID, BRUNO_ID],
    );

    if (concursos.length === 0) return;

    const { candidates, records } = seedConcursos(concursos);

    const entidades = [
      ...new Map(
        candidates.map((candidate) => [
          candidate.concurso.entidadeId,
          { id: candidate.concurso.entidadeId, designacao: candidate.concurso.entidadeDesignacao },
        ]),
      ).values(),
    ];

    await db.insert(entidadeAdjudicanteTable).values(
      entidades.map((entidade) => ({
        id: entidade.id,
        nipcFlag: true,
        designacao: entidade.designacao,
        designacaoNormalizada: entidade.designacao.toLowerCase(),
      })),
    );

    await db.insert(concursoTable).values(
      records.map((record) => ({
        id: record.id,
        entidadeId: candidates.find((candidate) => candidate.concurso.id === record.id)!.concurso
          .entidadeId,
        titulo: record.titulo,
        plataforma: record.plataforma,
        texto: record.texto,
        publicationDate: record.publicationDate,
        deadline: record.deadline,
        alterado: record.alterado,
        intencaoCancelamento: false,
        lotesAlterados: false,
      })),
    );

    const anuncios = records
      .flatMap((record) => record.anuncios.map((anuncio) => ({ concursoId: record.id, anuncio })))
      .toSorted((one, other) => Number(one.anuncio.altera) - Number(other.anuncio.altera));

    await db.insert(anuncioTable).values(
      anuncios.map(({ concursoId, anuncio }) => {
        const original = records
          .find((record) => record.id === concursoId)
          ?.anuncios.find((each) => !each.altera);

        return {
          id: anuncio.id,
          concursoId,
          fonte: "dr",
          identificacao: anuncio.id,
          numero: anuncio.numero,
          publicationDate: anuncio.publicationDate,
          link: anuncio.link,
          altersAnuncioId: anuncio.altera ? (original?.id ?? null) : null,
          motivo: anuncio.motivo,
          descricaoAlteracoes: anuncio.descricaoAlteracoes,
          isCurrent: anuncio.isCurrent,
        };
      }),
    );

    await db.insert(loteTable).values(
      candidates.map((candidate) => ({
        id: candidate.id,
        concursoId: candidate.concurso.id,
        numero: candidate.numero,
        obra: candidate.obra,
        placeKind: candidate.placeKind,
        placeId: candidate.placeId,
        distritoCode: candidate.distritoCode,
        localAnuncio: [],
        latitude: candidate.latitude,
        longitude: candidate.longitude,
        pointApproximate: candidate.pointApproximate,
        valorCents: candidate.valorCents,
        categoriaCpv: candidate.categoriaCpv,
      })),
    );
  }

  async setDailyUsage(companyId: string, userId: string, day: string, requests: number) {
    await this.webDb
      .insert(assistantUsageTable)
      .values({ companyId, userId, day, requests })
      .onConflictDoUpdate({
        target: assistantUsageTable.userId,
        set: { companyId, day, requests },
      });
  }

  async renameConcurso(titulo: string, novoTitulo: string) {
    await this.database.db
      .update(concursoTable)
      .set({ titulo: novoTitulo })
      .where(eq(concursoTable.titulo, titulo));
  }

  lotes() {
    return new DrizzleLoteRepository(this.webDb);
  }

  recolhas() {
    return new DrizzleRecolhaRepository(this.webDb);
  }

  companies() {
    return this.companyRepo;
  }

  conversations() {
    return this.conversationRepo;
  }

  preferences() {
    return new DrizzleAssistantPreferenceRepository(this.webDb);
  }

  categorias() {
    return new DrizzleLoteCategoriaRepository(this.webDb);
  }

  contexts() {
    return new DrizzleContextItemRepository(this.webDb);
  }

  close() {
    return this.database.close();
  }
}
