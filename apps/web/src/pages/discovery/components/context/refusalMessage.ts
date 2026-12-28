import { z } from "zod";
import { saveFailureText } from "../../../../shared/api/serverFunction.js";

const refusalBody = z.object({ error: z.string() });

/** The reason a refused server function gave in its JSON body, or the sentence for the action. */
export async function refusalMessage(refusal: Error | Response, fallback: string): Promise<Error> {
  if (!(refusal instanceof Response)) return new Error(saveFailureText(refusal, fallback));

  const body = refusalBody.safeParse(await refusal.json().catch(() => null));

  return new Error(body.success ? body.data.error : fallback);
}
