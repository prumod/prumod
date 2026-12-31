import fc from "fast-check";
import { z } from "zod";

const replay = z
  .object({ FC_SEED: z.coerce.number().int().optional(), FC_PATH: z.string().optional() })
  .parse(process.env);

const settings: fc.GlobalParameters & Pick<fc.Parameters, "path"> = {};

if (replay.FC_SEED !== undefined) settings.seed = replay.FC_SEED;

if (replay.FC_PATH !== undefined) settings.path = replay.FC_PATH;

fc.configureGlobal(settings);
