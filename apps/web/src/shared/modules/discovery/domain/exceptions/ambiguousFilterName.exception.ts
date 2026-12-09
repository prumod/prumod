import { Exception } from "@prumod/shared/model";

/** Refused when a place or entidade name matches several options. */
export class AmbiguousFilterName extends Exception("AmbiguousFilterName")<{ message: string }> {}
