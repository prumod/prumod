import { useQueryClient } from "@tanstack/react-query";
import { authClient } from "./accessAuthClient.js";
import { usePageHints } from "./pageHints.js";

/**
 * The signed-in person in the header: their Google picture, their name and «Sair». It renders
 * nothing while there is no session, so the sign-in screen keeps the header bare.
 */
export function AccountMenu() {
  const queryClient = useQueryClient();
  const session = authClient.useSession();
  const user = session.data?.user;

  const { hasSessionCookie } = usePageHints();

  // The room of the picture and of «Sair», so the theme toggle beside them stays in its place.
  if (session.isPending && hasSessionCookie)
    return (
      <div key="room" aria-hidden="true" className="flex items-center gap-2">
        <span className="size-7" />
        <span className="size-9" />
      </div>
    );

  if (!user) return null;

  async function signOut() {
    await authClient.signOut();
    // The next person to sign in on this tab must not see what the last person's queries held.
    queryClient.clear();
    // A full load puts every page, the sign-in gate included, back in its signed-out state.
    window.location.assign("/");
  }

  return (
    <div key="account" className="flex items-center gap-2 text-sm">
      {user.image ? (
        <img
          src={user.image}
          alt=""
          referrerPolicy="no-referrer"
          className="size-7 rounded-full object-cover"
        />
      ) : (
        <span
          aria-hidden="true"
          className="inline-flex size-7 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent"
        >
          {user.name.slice(0, 1).toUpperCase()}
        </span>
      )}
      <span className="hidden sm:inline" title={user.email}>
        {user.name}
      </span>
      <button
        type="button"
        aria-label="Sair"
        title="Sair"
        onClick={signOut}
        className="inline-flex size-9 items-center justify-center rounded-md border-0 bg-transparent p-0 text-muted hover:bg-panel2 hover:text-fg hover:filter-none"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="size-4.5"
        >
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <path d="M16 17l5-5-5-5" />
          <path d="M21 12H9" />
        </svg>
      </button>
    </div>
  );
}
