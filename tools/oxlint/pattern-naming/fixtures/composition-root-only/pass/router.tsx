import { QueryClient } from "@tanstack/react-query";

export function getRouter() {
  return { queryClient: new QueryClient() };
}
