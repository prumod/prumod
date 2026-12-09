type WithRefresh<T> = T & { refresh(): void };

export type SearchViewModel = WithRefresh<{ readonly label: string }>;
