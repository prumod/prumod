declare function createServerFn(config: { method: string }): { handler: (fn: () => void) => void };

export const example = createServerFn({ method: "GET" }).handler(() => {});
