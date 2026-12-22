import { type ReactNode, useEffect, useState } from "react";
import { authClient } from "../../shared/account/accessAuthClient.js";
import {
  getMyAccess,
  type MyAccessOutputDto,
} from "../../shared/modules/access/useCases/getMyAccess/getMyAccess.controller.js";
import { listPeople } from "../../shared/modules/access/useCases/listPeople/listPeople.controller.js";
import { changeAccess } from "../../shared/modules/access/useCases/changeAccess/changeAccess.controller.js";
import {
  getSignInOptions,
  type SignInOptionsOutputDto,
} from "../../shared/modules/access/useCases/getSignInOptions/getSignInOptions.controller.js";
import { useStageOptions } from "../../shared/account/stageOptions.js";
import { GuestSignIn } from "./components/guestSignIn.js";
import { box, panel, primaryButton } from "./accessStyles.js";
import { ManageAccess } from "./manageAccessPanel.js";

type View =
  | { kind: "loading" }
  | { kind: "signedOut"; signInFailed: boolean; options: SignInOptionsOutputDto }
  | { kind: "failed" }
  | { kind: "access"; me: MyAccessOutputDto };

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
      {me.administrator ? <ManageAccessContainer currentUserId={me.userId} /> : null}
      {children}
    </>
  );
}

function ManageAccessContainer({ currentUserId }: { currentUserId: string }) {
  const stageOptions = useStageOptions(getSignInOptions);

  return (
    <ManageAccess
      currentUserId={currentUserId}
      readOnly={stageOptions?.readOnly}
      listPeopleFn={listPeople}
      changeAccessFn={changeAccess}
    />
  );
}
