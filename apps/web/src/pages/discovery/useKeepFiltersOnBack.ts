import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { DiscoveryView, discoverySearchSchema } from "../../shared/modules/discovery/discovery.js";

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
