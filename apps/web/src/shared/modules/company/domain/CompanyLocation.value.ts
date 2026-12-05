import { err, Exception, ok, Value } from "@prumod/shared/model";

export class InvalidLatitude extends Exception("InvalidLatitude")<{
  message: string;
  latitude: number;
}> {
  constructor(latitude: number) {
    super({ latitude, message: `The latitude is from -90 to 90 degrees: ${latitude}.` });
  }
}

export class InvalidLongitude extends Exception("InvalidLongitude")<{
  message: string;
  longitude: number;
}> {
  constructor(longitude: number) {
    super({ longitude, message: `The longitude is from -180 to 180 degrees: ${longitude}.` });
  }
}

export class MissingLocationLabel extends Exception("MissingLocationLabel")<{ message: string }> {
  constructor() {
    super({ message: "The company's location needs a place name." });
  }
}

/** The point the search measures from. Its value is the place name, for example «Leiria». */
export type CompanyLocation = Value<
  "CompanyLocation",
  string,
  { latitude: number; longitude: number }
>;

export const CompanyLocation = {
  make: Value.make<CompanyLocation>()<
    { label: string; latitude: number; longitude: number },
    MissingLocationLabel | InvalidLatitude | InvalidLongitude
  >(({ label, latitude, longitude }) => {
    const trimmed = label.trim();

    if (trimmed === "") return err(new MissingLocationLabel());

    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)
      return err(new InvalidLatitude(latitude));

    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)
      return err(new InvalidLongitude(longitude));

    return ok({ value: trimmed, latitude, longitude });
  }),
};
