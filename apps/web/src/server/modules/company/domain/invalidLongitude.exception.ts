import { Exception } from "@prumod/shared/model";

export class InvalidLongitude extends Exception("InvalidLongitude")<{
  message: string;
  longitude: number;
}> {
  constructor(longitude: number) {
    super({ longitude, message: `The longitude is from -180 to 180 degrees: ${longitude}.` });
  }
}
