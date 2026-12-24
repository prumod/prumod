import { Exception } from "@prumod/shared/model";

export class UnknownFilterName extends Exception("UnknownFilterName")<{ message: string }> {}
