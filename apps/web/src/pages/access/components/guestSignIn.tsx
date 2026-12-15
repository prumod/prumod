import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { useState } from "react";
import { signInAsGuest } from "../../../shared/modules/access/useCases/signInAsGuest/signInAsGuest.controller.js";

const roles = [
  { role: "administrator", label: "Administrador" },
  { role: "user", label: "Utilizador" },
] as const;

const triggerClass =
  "cursor-pointer rounded-md border border-accent bg-transparent px-4 py-2 text-accent";

const optionClass =
  "m-0 cursor-pointer rounded-[7px] border border-line bg-panel px-3 py-1 text-left text-xs text-fg hover:border-accent disabled:cursor-wait";

/**
 * «Entrar como convidado»: local development only, so a developer can sign in without Google as an
 * administrator or as an approved person. The server refuses it on any other stage.
 */
export function GuestSignIn() {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signIn(role: (typeof roles)[number]["role"]) {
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

  return (
    <Popover>
      <PopoverTrigger className={triggerClass}>Entrar como convidado</PopoverTrigger>
      <PopoverContent
        sideOffset={6}
        className="grid w-[240px] gap-2 rounded-[10px] border border-line bg-panel p-3 text-fg shadow-[0_4px_16px_var(--shadow)]"
      >
        <PopoverTitle className="m-0 text-[13px]">Entrar como convidado</PopoverTitle>
        {roles.map(({ role, label }) => (
          <button
            key={role}
            type="button"
            className={optionClass}
            disabled={pending}
            onClick={() => signIn(role)}
          >
            {label}
          </button>
        ))}
        {failed ? (
          <p role="alert" className="m-0 text-xs">
            Não foi possível entrar. Tente outra vez.
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
