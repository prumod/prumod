import { Exception } from "@prumod/shared/model";

/** Refused when the lote a call names lies outside the company's radius. */
export class LoteOutsideRadius extends Exception("LoteOutsideRadius")<{ message: string }> {}
