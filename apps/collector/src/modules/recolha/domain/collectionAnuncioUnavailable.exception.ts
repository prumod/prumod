import { Exception } from "@prumod/shared/model";

/** A run that could not fetch an anúncio of the day: the next run reads it again. */
export class CollectionAnuncioUnavailable extends Exception("CollectionAnuncioUnavailable")<{
  message: string;
}> {
  constructor() {
    super({ message: "Um anúncio do dia não pôde ser lido nesta execução." });
  }
}
