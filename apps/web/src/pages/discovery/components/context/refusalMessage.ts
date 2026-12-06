import { z } from "zod";

const FALLBACK = "Não foi possível guardar o comentário.";

const refusalBody = z.object({ error: z.string() });

/** The reason a refused server function gave in its JSON body, or a plain sentence. */
export async function refusalMessage(refusal: Error | Response): Promise<Error> {
  if (!(refusal instanceof Response)) return new Error(FALLBACK);

  const body = refusalBody.safeParse(await refusal.json().catch(() => null));

  return new Error(body.success ? body.data.error : FALLBACK);
}
