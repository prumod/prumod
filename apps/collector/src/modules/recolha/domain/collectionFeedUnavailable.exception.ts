import { Exception } from "@prumod/shared/model";

/** A run that could not list the feed: the next run reads it again. */
export class CollectionFeedUnavailable extends Exception("CollectionFeedUnavailable")<{
  message: string;
}> {
  constructor() {
    super({ message: "O feed do Diário da República não estava disponível." });
  }
}
