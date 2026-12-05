import { Exception } from "@prumod/shared/model";

export class InvalidSearchRadius extends Exception("InvalidSearchRadius")<{
  message: string;
  km: number;
}> {
  constructor(km: number) {
    super({ km, message: `The search radius is a whole number of km from 1 to 200: ${km}.` });
  }
}
