import { useQuery } from "@tanstack/react-query";

/**
 * Stage capabilities stay undefined until the server answers. Only an explicit readOnly=false
 * enables editing. Demo can still answer questions locally without enabling server writes.
 * Pages pass getSignInOptions because shared code cannot import the access module.
 */
export function useStageOptions<T extends { readOnly: boolean }>(
  getSignInOptions: () => Promise<T>,
) {
  const options = useQuery({
    queryKey: ["signInOptions"],
    queryFn: () => getSignInOptions(),
    staleTime: Number.POSITIVE_INFINITY,
  });

  return options.data;
}
