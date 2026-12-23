import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { useState } from "react";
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

/**
 * «Entrar como convidado», without Google. In local development a developer chooses to be the
 * administrator or an approved person; on a read-only stage (testing, demo) there is one guest,
 * an approved person who only reads. The server refuses any guest the stage does not let in.
 */
export function GuestSignIn({
  roles,
  readOnly,
}: {
  roles: readonly GuestRole[];
  readOnly: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signIn(role: GuestRole) {
    setPending(true);
    setFailed(false);

    try {
      await signInAsGuest({ data: { role } });
      // A full load shows the guest the page a signed-in person of that access level lands on.
      window.location.assign("/");
    } catch {
      setFailed(true);
      setPending(false);
    }
  }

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
