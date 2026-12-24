import { getRouteApi } from "@tanstack/react-router";

const root = getRouteApi("__root__");

/**
 * What the root route's loader read before the first HTML: whether the browser sent a session cookie
 * (a hint for placeholders, not a sign-in check) and what the stage offers. Only an explicit
 * `stage.readOnly === false` enables editing.
 */
export function usePageHints() {
  return root.useLoaderData();
}
