import { Exception } from "@prumod/shared/model";

export class InvalidLatitude extends Exception("InvalidLatitude")<{
  message: string;
  latitude: number;
}> {
  constructor(latitude: number) {
    super({ latitude, message: `The latitude is from -90 to 90 degrees: ${latitude}.` });
  }
}
