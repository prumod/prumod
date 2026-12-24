import { Exception } from "@prumod/shared/model";

export class LoteOutsideRadius extends Exception("LoteOutsideRadius")<{ message: string }> {}
