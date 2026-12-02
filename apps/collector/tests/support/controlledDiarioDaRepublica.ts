import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { idIncmOf } from "./anuncios";
import { textPdf } from "./textPdf";

// A local stand-in for files.diariodarepublica.pt: the Parte L feed of one day, with the ETag
// and 304 of a conditional GET, and each anúncio as a PDF built from its text.

const feedPath = "/rss/serie2&parte=l.xml";
const fixtures = new URL("../fixtures/diarioDaRepublica/", import.meta.url);

/** The real anúncio n.º 28442/2026 (419978880), with the number, designação and type replaced. */
export function anuncioText(numero: string, tipo: string, designacao: string) {
  return readFileSync(new URL("419978880.txt", fixtures), "utf8")
    .replaceAll("Anúncio de procedimento n.º 28442/2026", `Anúncio de procedimento n.º ${numero}`)
    .replace(
      "Designação do contrato: Empreitada: Reabilitação e Ampliação da Escola Básica de Madail",
      `Designação do contrato: ${designacao}`,
    )
    .replace(
      "Tipo de Contrato Principal: Empreitada de Obras Públicas",
      `Tipo de Contrato Principal: ${tipo}`,
    );
}

export class ControlledDiarioDaRepublica {
  private readonly published = new Map<string, { numero: string; text: string }>();
  private readonly pdfRequests = new Map<string, number>();
  /** The status of each feed response, in order: 200, or 304 for an unchanged feed. */
  readonly feedStatuses: number[] = [];
  private answering = true;

  private constructor(private readonly server: Server) {}

  static async start(publicationDate: string) {
    let controlled: ControlledDiarioDaRepublica | undefined;

    const server = createServer((request, response) => {
      controlled?.answer(publicationDate, request.url ?? "", request.headers, response);
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    controlled = new ControlledDiarioDaRepublica(server);

    return controlled;
  }

  get origin() {
    // SAFETY: listen() on a TCP port, never a pipe, so address() is an AddressInfo.
    const { port } = this.server.address() as AddressInfo;

    return `http://127.0.0.1:${port}`;
  }

  get feedUrl() {
    return this.origin + feedPath;
  }

  linkOf(numero: string) {
    return `${this.origin}/cp_hora/2026/12/233/${idIncmOf(numero)}.pdf`;
  }

  publish(numero: string, text: string) {
    this.published.set(idIncmOf(numero), { numero, text });
  }

  stopAnswering() {
    this.answering = false;
  }

  pdfRequestsOf(numero: string) {
    return this.pdfRequests.get(idIncmOf(numero)) ?? 0;
  }

  async close() {
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  private answer(
    publicationDate: string,
    url: string,
    headers: Record<string, string | string[] | undefined>,
    response: import("node:http").ServerResponse,
  ) {
    if (!this.answering) {
      response.writeHead(503).end();

      return;
    }

    if (url === feedPath) {
      const feed = this.feed(publicationDate);
      const etag = `"${createHash("sha256").update(feed).digest("hex").slice(0, 32)}"`;

      if (headers["if-none-match"] === etag) {
        this.feedStatuses.push(304);
        response.writeHead(304, { etag }).end();

        return;
      }

      this.feedStatuses.push(200);
      response.writeHead(200, { "content-type": "text/xml", etag }).end(feed);

      return;
    }

    const pdf = /^\/cp_hora\/2026\/12\/233\/(\d+)\.pdf$/.exec(url);
    const anuncio = pdf ? this.published.get(pdf[1]!) : undefined;

    if (pdf && anuncio) {
      this.pdfRequests.set(pdf[1]!, (this.pdfRequests.get(pdf[1]!) ?? 0) + 1);
      response.writeHead(200, { "content-type": "application/pdf" }).end(textPdf(anuncio.text));

      return;
    }

    response.writeHead(404).end();
  }

  private feed(publicationDate: string) {
    const items = [...this.published.values()].map(
      ({ numero }) => `<item>
     <title>Anúncio de procedimento  n.º ${numero}  -  Diário da República n.º 233/2026, Série II de ${publicationDate}</title>
    <description type="html"><![CDATA[Anúncio ${numero}]]></description>
    <link><![CDATA[${this.linkOf(numero)}]]></link>
</item>`,
    );

    return `<rss version='2.0'>
    <channel>
        <title> Diário do Dia - Série II  - Parte L</title>
        <description>Diário do Dia - Série II  - Parte L - ${publicationDate}</description>
        <ttl>60</ttl>
${items.join("\n")}
    </channel>
</rss>`;
  }
}
