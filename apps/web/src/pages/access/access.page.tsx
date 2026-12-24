import { getRouteApi } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import { authClient } from "../../shared/account/accessAuthClient.js";
import {
  getMyAccess,
  type MyAccessOutputDto,
} from "../../shared/modules/access/useCases/getMyAccess/getMyAccess.controller.js";
import { listPeople } from "../../shared/modules/access/useCases/listPeople/listPeople.controller.js";
import { changeAccess } from "../../shared/modules/access/useCases/changeAccess/changeAccess.controller.js";
import { usePageHints } from "../../shared/account/pageHints.js";
import { Placeholder } from "../../shared/placeholder/placeholder.js";
import {
  forgetSizes,
  hiddenIfRemembered,
  isRemembered,
  rememberSizes,
  visibleIfRemembered,
} from "../../shared/rememberedSizes/rememberedSizes.js";
import { GuestSignIn } from "./components/guestSignIn.js";
import { box, panel, primaryButton } from "./accessStyles.js";
import { ManageAccess, ManageAccessPlaceholder, peopleQuery } from "./manageAccessPanel.js";

const route = getRouteApi("/");

type View =
  | { kind: "loading" }
  | { kind: "signedOut"; signInFailed: boolean }
  | { kind: "failed" }
  | { kind: "access"; me: MyAccessOutputDto };

// The sign-in gate. An approved person sees `children`, the page the route puts behind the gate (the
// administrator also gets the access table above it). While the server says who the visitor is, a
// browser with a session shows `placeholder`, and one without shows the sign-in panel, disabled.
export function AccessPage({
  placeholder,
  children,
}: {
  placeholder: ReactNode;
  children: ReactNode;
}) {
  const { hasSessionCookie } = usePageHints();
  // Better Auth sends a failed or cancelled Google sign-in back to this page with an `error` query.
  const signInFailed = route.useSearch().error !== undefined;
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>({ kind: "loading" });

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const session = await authClient.getSession();

        if (!session.data) {
          if (active) setView({ kind: "signedOut", signInFailed });

          return;
        }

        const me = await getMyAccess();

        // A device that never showed the access table has no room for it: the page waits for the
        // list, so it does not appear first and then move down.
        if (me.administrator && !isRemembered("access"))
          await queryClient.prefetchQuery(peopleQuery(listPeople));

        // The next load keeps no room for the access table of someone who does not see it, and no
        // page at all for someone who is not let in.
        if (me.status !== "approved") forgetSizes("access");
        else if (!me.administrator) rememberSizes("access", {});

        if (active) setView({ kind: "access", me });
      } catch (error) {
        if (!active) return;

        // The session ended after the page loaded: show the sign-in screen again.
        if (!(error instanceof Response && error.status === 401)) {
          setView({ kind: "failed" });

          return;
        }

        setView({ kind: "signedOut", signInFailed: false });
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  if (view.kind === "loading")
    return hasSessionCookie ? (
      // Hidden on a device that has not shown the page yet: only the answer says whether the
      // administrator's table pushes it down.
      <div className="relative">
        <p
          className={`${box} absolute w-full`}
          style={{ visibility: hiddenIfRemembered("access") }}
        >
          A carregar…
        </p>
        <div style={{ visibility: visibleIfRemembered("access") }}>
          <ManageAccessPlaceholder />
          {placeholder}
        </div>
      </div>
    ) : (
      <Placeholder label="A carregar…">
        <SignInPanel failed={signInFailed} />
      </Placeholder>
    );

  if (view.kind === "failed") return <p className={box}>Não foi possível carregar o seu acesso.</p>;

  if (view.kind === "signedOut") return <SignInPanel failed={view.signInFailed} />;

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

async function signInWithGoogle() {
  await authClient.signIn.social({
    provider: "google",
    callbackURL: "/",
    errorCallbackURL: "/",
  });
}

function SignInPanel({ failed }: { failed: boolean }) {
  const { stage } = usePageHints();

  return (
    <section className={panel}>
      {failed ? <p role="alert">Não foi possível entrar. Tente outra vez.</p> : null}
      {stage.google ? (
        <button type="button" className={primaryButton} onClick={signInWithGoogle}>
          Entrar com Google
        </button>
      ) : null}
      {stage.guestRoles.length > 0 ? (
        <GuestSignIn roles={stage.guestRoles} readOnly={stage.readOnly} />
      ) : null}
    </section>
  );
}

function ManageAccessContainer({ currentUserId }: { currentUserId: string }) {
  const { stage } = usePageHints();

  return (
    <ManageAccess
      currentUserId={currentUserId}
      readOnly={stage.readOnly}
      listPeopleFn={listPeople}
      changeAccessFn={changeAccess}
    />
  );
}
