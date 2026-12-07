import { Exception } from "@prumod/shared/model";

/** Refused when a place, categoria or entidade name matches none of the options offered. */
export class UnknownFilterName extends Exception("UnknownFilterName")<{ message: string }> {}
