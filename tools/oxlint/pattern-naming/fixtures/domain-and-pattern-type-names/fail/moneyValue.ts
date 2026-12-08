type Value<K extends string, T> = { readonly key: K; readonly value: T };

export type MoneyValue = Value<"Money", number>;
