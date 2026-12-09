export interface SearchViewModel extends Refreshable {
  readonly label: string;
}

interface Refreshable {
  refresh(): void;
}
