import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { DiscoveryView, discoverySearchSchema } from "../../shared/modules/discovery/discovery.js";

/**
 * Back and Forward move to an entry that holds the filters and the sort of its time, but they only
 * close or open the consulta and the comparison (PRD story 23): the filters and the sort the person
 * has now stay. When the browser reaches an entry, this replaces it with that entry's consulta and
 * comparison and the filters and the sort of `shown`, the view the person saw just before.
 */
export function useKeepFiltersOnBack(shown: DiscoveryView): void {
  const router = useRouter();
  const current = useRef(shown);

  useEffect(() => {
    current.current = shown;
  });

  useEffect(
    () =>
      router.history.subscribe(({ action, location }) => {
        if (action.type === "PUSH" || action.type === "REPLACE") return;

        const reached = discoverySearchSchema.safeParse(router.parseLocation(location).search);

        if (location.pathname !== "/" || !reached.success) return;

        const reachedView = DiscoveryView.make(reached.data);
        const kept = DiscoveryView.afterBack(reachedView, current.current);

        if (DiscoveryView.same(kept, reachedView)) return;

        void router.navigate({ to: "/", search: kept.search, replace: true, resetScroll: false });
      }),
    [router],
  );
}
