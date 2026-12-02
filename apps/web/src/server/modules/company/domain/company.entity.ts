import type { CategoriaId } from "@prumod/shared/categorias";
import { Entity } from "@prumod/shared/model";
import type { Alvara } from "./alvara.valueObject.js";
import type { CompanyLocation } from "./companyLocation.valueObject.js";
import type { Radius } from "./radius.valueObject.js";

/** What the discovery header says about the company the search uses. */
export type CompanyProfile = {
  name: string;
  locationLabel: string;
  radiusKm: number;
  alvara: { subcategorias: number; categorias: CategoriaId[] };
};

export type CompanyProfilePatch = {
  readonly name?: string;
  readonly morada?: string;
  readonly radius?: Radius;
  readonly alvara?: Alvara;
};

export type CompanyFieldChange = {
  readonly field: "name" | "morada" | "radiusKm" | "alvara";
  readonly oldValue: unknown;
  readonly newValue: unknown;
};

export type CompanyProfileUpdate = {
  readonly company: Company;
  readonly changes: readonly CompanyFieldChange[];
};

const MAX_NAME_LENGTH = 200;
const MAX_MORADA_LENGTH = 500;

/** The installation's company: its search starts from its location and stops at its radius. */
export class Company extends Entity {
  constructor(
    id: string,
    readonly name: string,
    readonly morada: string,
    readonly location: CompanyLocation,
    readonly radius: Radius,
    readonly alvara: Alvara,
  ) {
    super(id);
  }

  profile(): CompanyProfile {
    return {
      name: this.name,
      locationLabel: this.location.label,
      radiusKm: this.radius.km,
      alvara: { subcategorias: this.alvara.entries.length, categorias: this.alvara.categorias() },
    };
  }

  /**
   * Returns an updated company and one field-level change per modified field.
   * The installation's location is fixed and never changed by profile updates.
   */
  updateProfile(patch: CompanyProfilePatch): CompanyProfileUpdate {
    const changes: CompanyFieldChange[] = [];

    let nextName = this.name;

    if (patch.name !== undefined) {
      const trimmed = patch.name.trim();

      if (trimmed.length === 0 || trimmed.length > MAX_NAME_LENGTH)
        throw new RangeError(`The company name must be 1 to ${MAX_NAME_LENGTH} characters.`);

      if (trimmed !== this.name) {
        changes.push({ field: "name", oldValue: this.name, newValue: trimmed });
        nextName = trimmed;
      }
    }

    let nextMorada = this.morada;

    if (patch.morada !== undefined) {
      const trimmed = patch.morada.trim();

      if (trimmed.length === 0 || trimmed.length > MAX_MORADA_LENGTH)
        throw new RangeError(`The company morada must be 1 to ${MAX_MORADA_LENGTH} characters.`);

      if (trimmed !== this.morada) {
        changes.push({ field: "morada", oldValue: this.morada, newValue: trimmed });
        nextMorada = trimmed;
      }
    }

    let nextRadius = this.radius;

    if (patch.radius !== undefined && !patch.radius.equals(this.radius)) {
      changes.push({ field: "radiusKm", oldValue: this.radius.km, newValue: patch.radius.km });
      nextRadius = patch.radius;
    }

    let nextAlvara = this.alvara;

    if (patch.alvara !== undefined && !patch.alvara.equals(this.alvara)) {
      changes.push({
        field: "alvara",
        oldValue: this.alvara.entries,
        newValue: patch.alvara.entries,
      });
      nextAlvara = patch.alvara;
    }

    const company =
      changes.length === 0
        ? this
        : new Company(this.id, nextName, nextMorada, this.location, nextRadius, nextAlvara);

    return { company, changes };
  }
}
