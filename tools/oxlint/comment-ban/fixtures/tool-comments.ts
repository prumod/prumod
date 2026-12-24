const raw: unknown = JSON.parse("1");
// SAFETY: the literal above parses to a number,
// and nothing reassigns it
// before this line.
export const value = raw as number;
// @ts-expect-error the fixture proves the directive stays allowed.
export const wrong: string = 1;
// eslint-disable-next-line no-var
export var legacy = 1;
