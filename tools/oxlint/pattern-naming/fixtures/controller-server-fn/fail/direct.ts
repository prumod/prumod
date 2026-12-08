declare function createServerFn(config: { method: string }): { handler: (fn: () => void) => void };

export const bad = createServerFn({ method: "GET" }).handler(() => {});
