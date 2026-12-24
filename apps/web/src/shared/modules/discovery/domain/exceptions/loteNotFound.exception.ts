import { Exception } from "@prumod/shared/model";

export class LoteNotFound extends Exception("LoteNotFound")<{ message: string }> {}
