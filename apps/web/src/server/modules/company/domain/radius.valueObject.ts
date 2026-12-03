import { ValueObject } from "@prumod/shared/model";

const DEFAULT_KM = 50;
const MAX_KM = 200;

/** The company's search radius: a whole number of kilometres, 1 to 200. */
export class Radius extends ValueObject<{ km: number }> {
  static of(km: number) {
    if (!Number.isInteger(km) || km < 1 || km > MAX_KM)
      throw new RangeError(`The radius is a whole number of km from 1 to ${MAX_KM}: ${km}.`);

    return new Radius({ km });
  }

  /** 50 km, the radius a new company starts with. */
  static default() {
    return Radius.of(DEFAULT_KM);
  }

  get km() {
    return this.props.km;
  }
}
