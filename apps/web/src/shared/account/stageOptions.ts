import { useQuery } from "@tanstack/react-query";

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
