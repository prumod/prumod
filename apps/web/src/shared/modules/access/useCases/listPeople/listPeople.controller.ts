import { createServerFn } from "@tanstack/react-start";
import type { AccessStatus } from "../../access.js";
import { accessRefusalResponse, approvedContext } from "../../access.server.js";
import { createAccessContextRepositories } from "../../../../../compositionRoot.server.js";
import { getRuntime } from "../../../../../runtime.server.js";
import { ListPeopleUseCase } from "./listPeople.useCase.js";

export type PersonOutputDto = {
  userId: string;
  name: string;
  email: string;
  status: AccessStatus;
  administrator: boolean;
};

export const listPeople = createServerFn({ method: "GET" }).handler(
  async (): Promise<PersonOutputDto[]> => {
    const runtime = getRuntime();

    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db), {
      administrator: true,
    });

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const result = await new ListPeopleUseCase({ repository: context.value.repository }).execute();

    return result.match({
      ok: (people) =>
        people.map((person) => ({
          userId: person.userId,
          name: person.name,
          email: person.email,
          status: person.access.status,
          administrator: person.access.administrator,
        })),
      err: (error: never) => error,
    });
  },
);
