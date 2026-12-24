import { guestRoles } from "@prumod/auth";
import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { HttpStatus } from "../../../../api/httpStatus.js";
import { accessRefusalResponse, OriginNotAllowed } from "../../access.server.js";
import { createAccessRepository } from "../../../../../compositionRoot.server.js";
import { ENV } from "../../../../../env.server.js";
import { getRuntime } from "../../../../../runtime.server.js";
import { SignInAsGuestUseCase } from "./signInAsGuest.useCase.js";
import { enforceRateLimit } from "../../../../api/rateLimit.server.js";
import { validInput } from "../../../../api/validInput.js";

const SignInAsGuestInput = z.object({ role: z.enum(guestRoles) });

// Local development (either guest) and the read-only stages (only `user`; config.server.ts,
// guestRolesOf): signs the browser in as the chosen guest and gives that guest the chosen access.
// A guest the stage does not let in gets 404, as if the function did not exist.
export const signInAsGuest = createServerFn({ method: "POST" })
  .validator(validInput(SignInAsGuestInput))
  .handler(async ({ data }) => {
    const runtime = getRuntime();

    await enforceRateLimit(ENV, getRequest(), [{ name: "guest-sign-in", max: 10 }]);

    setResponseHeader("Cache-Control", "no-store");

    if (!runtime.config.auth.GUEST_ROLES.includes(data.role))
      throw Response.json(
        { error: "Not found." },
        { status: HttpStatus.NotFound, headers: { "Cache-Control": "no-store" } },
      );

    const request = getRequest();

    if (request.headers.get("origin") !== runtime.config.origin)
      throw accessRefusalResponse(new OriginNotAllowed());

    const { userId } = await runtime.auth.api.signInGuest({
      body: { role: data.role },
      headers: request.headers,
    });

    const result = await new SignInAsGuestUseCase({
      repository: createAccessRepository(runtime.db),
    }).execute({ userId }, { administrator: data.role === "administrator" });

    return result.match({
      ok: (access) => ({ administrator: access.administrator, status: access.status }),
      err: (error: never) => error,
    });
  });
