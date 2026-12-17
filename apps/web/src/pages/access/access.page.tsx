import { type ReactNode, useEffect, useState } from "react";
import { authClient } from "../../shared/account/accessAuthClient.js";
import {
  getMyAccess,
  type MyAccessOutputDto,
} from "../../shared/modules/access/useCases/getMyAccess/getMyAccess.controller.js";
import {
  listPeople,
  type PersonOutputDto,
} from "../../shared/modules/access/useCases/listPeople/listPeople.controller.js";
import { changeAccess } from "../../shared/modules/access/useCases/changeAccess/changeAccess.controller.js";
import {
  getSignInOptions,
  type SignInOptionsOutputDto,
} from "../../shared/modules/access/useCases/getSignInOptions/getSignInOptions.controller.js";
import { useStageOptions } from "../../shared/account/stageOptions.js";
import { GuestSignIn } from "./components/guestSignIn.js";

type View =
  | { kind: "loading" }
  | { kind: "signedOut"; signInFailed: boolean; options: SignInOptionsOutputDto }
  | { kind: "failed" }
  | { kind: "access"; me: MyAccessOutputDto };

const statusLabels = { pending: "pendente", approved: "aprovado", revoked: "revogado" } as const;

// Token-coloured boxes: the messages, the panel and the administrator's table.
const box = "mb-4 max-w-3xl rounded-lg border border-line bg-panel p-5";
const panel = `${box} grid justify-items-start gap-4`;

const primaryButton =
  "cursor-pointer rounded-md border border-accent bg-accent px-4 py-2 text-onaccent";

const secondaryButton =
  "cursor-pointer rounded-md border border-accent bg-transparent px-4 py-2 text-accent";

// Better Auth sends a failed or cancelled Google sign-in back to this page with an `error` query.
function signInFailedFromUrl() {
  return new URLSearchParams(window.location.search).has("error");
}

// The sign-in gate. An approved person sees `children`, the page the route puts behind the gate (the
// administrator also gets the access table above it).
export function AccessPage({ children }: { children: ReactNode }) {
  const [view, setView] = useState<View>({ kind: "loading" });

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const session = await authClient.getSession();

        if (!session.data) {
          const options = await getSignInOptions();

          if (active) setView({ kind: "signedOut", signInFailed: signInFailedFromUrl(), options });

          return;
        }

        const me = await getMyAccess();

        if (active) setView({ kind: "access", me });
      } catch (error) {
        if (!active) return;

        // The session ended after the page loaded: show the sign-in screen again.
        if (!(error instanceof Response && error.status === 401)) {
          setView({ kind: "failed" });

          return;
        }

        try {
          const options = await getSignInOptions();

          if (active) setView({ kind: "signedOut", signInFailed: false, options });
        } catch {
          if (active) setView({ kind: "failed" });
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  async function signIn() {
    await authClient.signIn.social({
      provider: "google",
      callbackURL: "/",
      errorCallbackURL: "/",
    });
  }

  if (view.kind === "loading") return <p className={box}>A carregar…</p>;

  if (view.kind === "failed") return <p className={box}>Não foi possível carregar o seu acesso.</p>;

  if (view.kind === "signedOut")
    return (
      <section className={panel}>
        {view.signInFailed ? <p role="alert">Não foi possível entrar. Tente outra vez.</p> : null}
        {view.options.google ? (
          <button type="button" className={primaryButton} onClick={signIn}>
            Entrar com Google
          </button>
        ) : null}
        {view.options.guestRoles.length > 0 ? (
          <GuestSignIn roles={view.options.guestRoles} readOnly={view.options.readOnly} />
        ) : null}
      </section>
    );

  const { me } = view;

  if (me.status === "pending")
    return (
      <section className={panel}>
        <p>O seu acesso aguarda aprovação.</p>
      </section>
    );

  if (me.status === "revoked")
    return (
      <section className={panel}>
        <p>O seu acesso foi revogado.</p>
      </section>
    );

  return (
    <>
      {me.administrator ? <ManageAccess currentUserId={me.userId} /> : null}
      {children}
    </>
  );
}

function ManageAccess({ currentUserId }: { currentUserId: string }) {
  const [people, setPeople] = useState<PersonOutputDto[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // A read-only stage refuses every change of access, so it offers none.
  const readOnly = useStageOptions(getSignInOptions)?.readOnly;

  async function load() {
    try {
      setPeople(await listPeople());
    } catch {
      setMessage("Não foi possível carregar os acessos.");
    }
  }

  useEffect(() => {
    void load();
    // Loads once when the administrator opens the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function change(userId: string, action: "approve" | "revoke") {
    try {
      await changeAccess({ data: { userId, action } });
      setMessage(null);
      await load();
    } catch {
      setMessage("Não foi possível alterar o acesso.");
    }
  }

  return (
    <section className={box} aria-labelledby="manage-access-title">
      <h2 id="manage-access-title">Gerir acessos</h2>
      {message ? <p role="alert">{message}</p> : null}
      {people === null ? null : (
        <table>
          <thead>
            <tr>
              <th scope="col">Nome</th>
              <th scope="col">E-mail</th>
              <th scope="col">Estado</th>
              <th scope="col">Ação</th>
            </tr>
          </thead>
          <tbody>
            {people.map((person) => {
              const isSelf = person.userId === currentUserId;

              return (
                <tr key={person.userId}>
                  <td>{person.name}</td>
                  <td>{person.email}</td>
                  <td>{statusLabels[person.status]}</td>
                  <td>
                    {isSelf || readOnly !== false ? null : (
                      <>
                        {person.status === "approved" ? null : (
                          <button
                            type="button"
                            className={primaryButton}
                            onClick={() => change(person.userId, "approve")}
                          >
                            Aprovar
                          </button>
                        )}
                        {person.status === "revoked" ? null : (
                          <button
                            type="button"
                            className={secondaryButton}
                            onClick={() => change(person.userId, "revoke")}
                          >
                            Revogar
                          </button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
