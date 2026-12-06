type Label = { readonly label: string };

interface Identified {
  readonly id: string;
}

export type SearchOutputDto = Identified & Label;

export interface SearchViewModel extends Label, Identified {
  readonly count: number;
}

export type ReadonlySearchViewModel = Readonly<SearchViewModel>;
