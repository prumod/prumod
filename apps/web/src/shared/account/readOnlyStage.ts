import { useQuery } from "@tanstack/react-query";

/**
 * Whether this stage is read-only (testing and demo, packages/infra/src/deployment.ts), or
 * undefined until the server has answered. A page shows what writes only when it is false, so
 * nothing that writes appears on a read-only stage even for a moment. The server refuses every
 * write there anyway (`approvedContext`); hiding the controls only spares the person a refusal.
 * The page passes the access module's `getSignInOptions`, which this shared code may not import.
 */
export function useReadOnlyStage(
  getSignInOptions: () => Promise<{ readOnly: boolean }>,
): boolean | undefined {
  const options = useQuery({
    queryKey: ["signInOptions"],
    queryFn: () => getSignInOptions(),
    staleTime: Number.POSITIVE_INFINITY,
  });

  return options.data?.readOnly;
}
