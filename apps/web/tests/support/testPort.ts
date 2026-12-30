import { randomInt } from "node:crypto";
import { createServer, type Server } from "node:net";

const FIRST = 20_000;
const PAIRS = 6_000;

async function listen(port: number) {
  const server = createServer();

  return new Promise<Server | undefined>((resolve, reject) => {
    server.once("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "EADDRINUSE") resolve(undefined);
      else reject(error);
    });
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

async function close(server: Server) {
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

export async function reserveTestPort() {
  const start = randomInt(PAIRS);

  for (let offset = 0; offset < PAIRS; offset += 1) {
    const port = FIRST + 2 * ((start + offset) % PAIRS);
    const reservation = await listen(port + 1);

    if (!reservation) continue;

    const probe = await listen(port);

    if (probe) {
      await close(probe);
      reservation.unref();

      return { port, release: () => close(reservation) };
    }

    await close(reservation);
  }

  throw new Error("No free test port.");
}
