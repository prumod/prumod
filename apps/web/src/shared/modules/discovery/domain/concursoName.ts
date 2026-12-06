/** The most words of a name that find a concurso; a longer name is cut, so the query stays small. */
export const maxNameWords = 10;

/** Lowercase, without accents, with single spaces, for matching Portuguese titles. */
export function foldTitle(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * The words a concurso is searched by: the name, folded and split at everything that is not a
 * letter or a digit. A title matches the name when it holds every word, in any order.
 */
export function nameWords(name: string): string[] {
  return foldTitle(name)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0)
    .slice(0, maxNameWords);
}

export function titleHoldsWords(titulo: string, words: readonly string[]): boolean {
  const folded = foldTitle(titulo);

  return words.length > 0 && words.every((word) => folded.includes(word));
}

/**
 * The accented letters that the database folds with `translate`, and what each becomes, so its
 * search drops no title that `titleHoldsWords` keeps. Upper case is listed too: the database's
 * `lower` does not fold accented capitals in every locale.
 */
export const accentedLetters = "ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑáàâãäéèêëíìîïóòôõöúùûüçñ";
export const plainLetters = "AAAAAEEEEIIIIOOOOOUUUUCNaaaaaeeeeiiiiooooouuuucn";
