import { Exception } from "@prumod/shared/model";

/** Refused when the lote a call names no longer exists. */
export class LoteNotFound extends Exception("LoteNotFound")<{ message: string }> {}
