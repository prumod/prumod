import { createColorScheme, createLocalStorage, preferencesScript } from "@ui-sdk/core";
import { usePreference } from "@ui-sdk/react/preferences";

// The visitor's choice, saved on this device. "system" follows the browser until the visitor picks light or dark.
export const colorScheme = createColorScheme({
  global: true,
  storage: createLocalStorage("cairn-theme"),
});

// Runs inline in <head>, before first paint. It sets data-color-scheme on <html> from the saved choice.
export const themeInitScript = preferencesScript([colorScheme]);

export function ThemeToggle() {
  // The icon comes from CSS. The label and aria-pressed use the server's state until hydration.
  const { resolved, system } = usePreference(colorScheme);
  const dark = resolved === "dark";
  const next = dark ? "light" : "dark";

  return (
    <button
      type="button"
      className="inline-flex size-9 items-center justify-center rounded-md border border-line bg-panel p-0 text-fg hover:bg-panel2 hover:filter-none"
      aria-pressed={dark}
      aria-label="Modo escuro"
      title={dark ? "Ativar modo claro" : "Ativar modo escuro"}
      // Choosing the theme the system already prefers returns to following the system.
      onClick={() => colorScheme.set(next === system ? "system" : next)}
    >
      <SunIcon />
      <MoonIcon />
    </button>
  );
}

function SunIcon() {
  return (
    <svg
      data-theme-icon="sun"
      className="size-4.5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      data-theme-icon="moon"
      className="size-4.5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z" />
    </svg>
  );
}
