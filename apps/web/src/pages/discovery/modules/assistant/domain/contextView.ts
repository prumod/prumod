import type { CitableField } from "./CitationSource.value.js";
import type { ContextAuthor } from "./ContextItem.entity.js";

export type ContextTargetView = {
  readonly id: string;
  readonly name: string;
  readonly label: string;
  readonly outsideRadius: boolean;
};

type ContextItemBase = {
  readonly id: string;
  readonly author: ContextAuthor;
  readonly text: string;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type CommentItemView = ContextItemBase & {
  readonly kind: "comment";
  readonly targetKind: "lotes" | "places";
  readonly targets: readonly ContextTargetView[];
};

export type CitationItemView = ContextItemBase & {
  readonly kind: "citation";
  readonly field: CitableField;
  readonly origin: string;
  readonly excerpt: string | null;
  readonly outsideRadius: boolean;
};

export type ContextItemView = CommentItemView | CitationItemView;

export type SentContextView = {
  readonly messageId: string;
  readonly items: readonly ContextItemView[];
};

export type ContextView = {
  readonly items: readonly ContextItemView[];
  readonly marks: {
    readonly loteIds: readonly string[];
    readonly placeIds: readonly string[];
  };
};
