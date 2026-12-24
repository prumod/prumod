const raw: unknown = JSON.parse("1");
// SAFETY: the literal above parses to a number.

// A blank line separates this comment.
export const value = raw as number;
// Code separates this comment.
export const other = 2;
