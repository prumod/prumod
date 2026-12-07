import { Exception } from "@prumod/shared/model";

/** A run that stored an anúncio the parser could not read: the day reads «falhou». */
export class CollectionAnuncioUnreadable extends Exception("CollectionAnuncioUnreadable")<{
  message: string;
}> {
  constructor() {
    super({ message: "Um anúncio do dia não tem um texto legível." });
  }
}
