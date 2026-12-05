import { err, ok, Value } from "@prumod/shared/model";
import { InvalidLatitude } from "./invalidLatitude.exception.js";
import { InvalidLongitude } from "./invalidLongitude.exception.js";
import { MissingLocationLabel } from "./missingLocationLabel.exception.js";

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
