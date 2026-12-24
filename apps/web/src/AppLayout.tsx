import { Link, Outlet } from "@tanstack/react-router";
import { defaultSearch } from "./shared/modules/discovery/discovery.js";
import { AccountMenu } from "./shared/account/accountMenu.js";
import { ThemeToggle } from "./shared/theme/theme.js";

export function AppLayout() {
  return (
    <>
      <header>
        <Link className="text-2xl font-bold no-underline" to="/" search={defaultSearch}>
          Prumod
        </Link>
        {/* It spans the line, so the account that arrives after the page does not move its start. */}
        <div className="flex items-center gap-3 min-[601px]:grow min-[601px]:justify-end">
          <AccountMenu />
          <ThemeToggle />
        </div>
      </header>
      <main>
        <Outlet />
      </main>
      <footer>
        <nav aria-label="Informação legal">
          <Link to="/privacy">Política de privacidade</Link>
          <Link to="/terms">Termos de utilização</Link>
        </nav>
      </footer>
    </>
  );
}
