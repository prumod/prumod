import { createServerFn } from "@tanstack/react-start";
import type { AccessStatus } from "../../access.js";
import { accessRefusalResponse } from "../../access.server.js";
import { requestApprovedContext } from "../../../../../compositionRoot.server.js";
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
    const context = await requestApprovedContext({ administrator: true });

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const people = await new ListPeopleUseCase({ repository: context.value.repository }).execute();

    return people.map((person) => ({
      userId: person.userId,
      name: person.name,
      email: person.email,
      status: person.access.status,
      administrator: person.access.administrator,
    }));
  },
);
