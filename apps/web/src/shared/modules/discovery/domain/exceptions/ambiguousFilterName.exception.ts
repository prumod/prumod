import { Exception } from "@prumod/shared/model";

export class AmbiguousFilterName extends Exception("AmbiguousFilterName")<{ message: string }> {}
