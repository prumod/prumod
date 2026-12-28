import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { useEffect, useRef, useState } from "react";
import type { SignInOptionsOutputDto } from "../../../shared/modules/access/useCases/getSignInOptions/getSignInOptions.controller.js";
import { signInAsGuest } from "../../../shared/modules/access/useCases/signInAsGuest/signInAsGuest.controller.js";

type GuestRole = SignInOptionsOutputDto["guestRoles"][number];

const labels = { administrator: "Administrador", user: "Utilizador" } as const;

const triggerClass =
  "cursor-pointer rounded-md border border-accent bg-transparent px-4 py-2 text-accent";

const optionClass =
  "m-0 cursor-pointer rounded-[7px] border border-line bg-panel px-3 py-1 text-left text-xs text-fg hover:border-accent disabled:cursor-wait";

const failure = (
  <p role="alert" className="m-0 text-xs">
    Não foi possível entrar. Tente outra vez.
  </p>
);

type SignInState = "idle" | "pending" | "failed";

export function GuestSignIn({
  roles,
  readOnly,
}: {
  roles: readonly GuestRole[];
  readOnly: boolean;
}) {
  const [state, setState] = useState<SignInState>("idle");
  const mounted = useRef(true);
  const inFlight = useRef(false);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  async function signIn(role: GuestRole) {
    if (inFlight.current) return;

    inFlight.current = true;
    setState("pending");

    try {
      await signInAsGuest({ data: { role } });
      window.location.assign("/");
    } catch {
      inFlight.current = false;

      if (mounted.current) setState("failed");
    }
  }

  const pending = state === "pending";
  const failed = state === "failed";

  if (readOnly)
    return (
      <>
        <button
          type="button"
          className={triggerClass}
          disabled={pending}
          onClick={() => signIn("user")}
        >
          Entrar como convidado (só leitura)
        </button>
        {failed ? failure : null}
      </>
    );

  return (
    <Popover>
      <PopoverTrigger className={triggerClass}>Entrar como convidado</PopoverTrigger>
      <PopoverContent
        sideOffset={6}
        className="grid w-[240px] gap-2 rounded-[10px] border border-line bg-panel p-3 text-fg shadow-[0_4px_16px_var(--shadow)]"
      >
        <PopoverTitle className="m-0 text-popover-title">Entrar como convidado</PopoverTitle>
        {roles.map((role) => (
          <button
            key={role}
            type="button"
            className={optionClass}
            disabled={pending}
            onClick={() => signIn(role)}
          >
            {labels[role]}
          </button>
        ))}
        {failed ? failure : null}
      </PopoverContent>
    </Popover>
  );
}
