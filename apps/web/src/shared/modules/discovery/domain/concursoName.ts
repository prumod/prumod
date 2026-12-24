export const maxNameWords = 10;

export function foldTitle(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

export const minNameWordLength = 3;

export function nameWords(name: string): string[] {
  return foldTitle(name)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= minNameWordLength || /^\p{N}+$/u.test(word))
    .slice(0, maxNameWords);
}

export function titleHoldsWords(titulo: string, words: readonly string[]): boolean {
  const folded = foldTitle(titulo);

  return words.length > 0 && words.every((word) => folded.includes(word));
}

export const accentedLetters = "ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑáàâãäéèêëíìîïóòôõöúùûüçñ";
export const plainLetters = "AAAAAEEEEIIIIOOOOOUUUUCNaaaaaeeeeiiiiooooouuuucn";
