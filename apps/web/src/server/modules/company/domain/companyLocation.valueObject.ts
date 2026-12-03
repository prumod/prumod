import { ValueObject } from "@prumod/shared/model";

type Props = { label: string; latitude: number; longitude: number };

/** The point the search measures from, with the name of its place, for example «Leiria». */
export class CompanyLocation extends ValueObject<Props> {
  static of(label: string, latitude: number, longitude: number) {
    if (label.trim() === "") throw new RangeError("The company's location needs a place name.");

    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)
      throw new RangeError(`The latitude is from -90 to 90 degrees: ${latitude}.`);

    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)
      throw new RangeError(`The longitude is from -180 to 180 degrees: ${longitude}.`);

    return new CompanyLocation({ label: label.trim(), latitude, longitude });
  }

  get label() {
    return this.props.label;
  }

  get latitude() {
    return this.props.latitude;
  }

  get longitude() {
    return this.props.longitude;
  }
}
