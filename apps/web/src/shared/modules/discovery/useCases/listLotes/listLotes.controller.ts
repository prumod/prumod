import { createServerFn } from "@tanstack/react-start";
import { accessRefusalResponse, approvedContext } from "../../../access/access.server.js";
import { discoverySearchSchema } from "./discoverySearch.schema.controller.js";
import type { LoteList } from "../../domain/loteList.js";
import type { SearchProfile } from "../../domain/searchProfile.js";
import {
  createAccessContextRepositories,
  createServices,
} from "../../../../../compositionRoot.server.js";
import { getRuntime } from "../../../../../runtime.server.js";
import { ENV } from "../../../../../env.server.js";

export type ListLotesOutputDto = { profile: SearchProfile; list: LoteList };

type JsonValue =
  | string
  | number
  | boolean
  | null
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

const listLotesAsJson = createServerFn({ method: "GET" })
  .validator(discoverySearchSchema)
  .handler(async ({ data }) => {
    const runtime = getRuntime();
    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db));

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const result = await createServices(context.value.database, ENV).listLotes.execute(
      { company: context.value.company, now: new Date() },
      data,
    );

    const output: ListLotesOutputDto = {
      profile: context.value.company.profile(),
      list: result.match({ ok: (list) => list, err: (error: never) => error }),
    };

    return Response.json(output satisfies JsonValue);
  });

export async function fetchListLotes(
  options: Parameters<typeof listLotesAsJson>[0],
): Promise<ListLotesOutputDto> {
  const response = await listLotesAsJson(options);

  return response.json();
}
