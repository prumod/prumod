const localObject = { createServerFn: () => "not TanStack" };

export const value = localObject.createServerFn();
