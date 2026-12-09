import type { CategoriaId } from "@prumod/shared/categorias";
import { Entity, err, Exception, ok, Result } from "@prumod/shared/model";
import { Alvara, type AlvaraEntry } from "./Alvara.value.js";
import type { CompanyLocation } from "./CompanyLocation.value.js";
import type { SearchRadius } from "./SearchRadius.value.js";

export class InvalidCompanyMorada extends Exception("InvalidCompanyMorada")<{ message: string }> {
  constructor() {
    super({ message: "The company morada must be 1 to 500 characters." });
  }
}

export class InvalidCompanyName extends Exception("InvalidCompanyName")<{ message: string }> {
  constructor() {
    super({ message: "The company name must be 1 to 200 characters." });
  }
}

/** What the discovery header says about the company the search uses. */
export type CompanyProfile = {
  name: string;
  locationLabel: string;
  location: { latitude: number; longitude: number };
  radiusKm: number;
  alvara: { subcategorias: number; categorias: CategoriaId[] };
};

export type CompanyProfilePatch = {
  readonly name?: string;
  readonly morada?: string;
  readonly radius?: SearchRadius;
  readonly alvara?: Alvara;
};

/** One field the profile update changed, with its old and new value. */
export type CompanyFieldChange =
  | { readonly field: "name" | "morada"; readonly oldValue: string; readonly newValue: string }
  | { readonly field: "radiusKm"; readonly oldValue: SearchRadius; readonly newValue: SearchRadius }
  | {
      readonly field: "alvara";
      readonly oldValue: readonly AlvaraEntry[];
      readonly newValue: readonly AlvaraEntry[];
    };

export type CompanyProfileUpdate = {
  readonly company: Company;
  readonly changes: readonly CompanyFieldChange[];
};

const MAX_NAME_LENGTH = 200;
const MAX_MORADA_LENGTH = 500;

function checkName(name: string) {
  const trimmed = name.trim();

  return trimmed.length === 0 || trimmed.length > MAX_NAME_LENGTH
    ? err(new InvalidCompanyName())
    : ok(trimmed);
}

function checkMorada(morada: string) {
  const trimmed = morada.trim();

  return trimmed.length === 0 || trimmed.length > MAX_MORADA_LENGTH
    ? err(new InvalidCompanyMorada())
    : ok(trimmed);
}

/** The installation's company: its search starts from its location and stops at its radius. */
export class Company extends Entity {
  constructor(
    id: string,
    readonly name: string,
    readonly morada: string,
    readonly location: CompanyLocation,
    readonly radius: SearchRadius,
    readonly alvara: Alvara,
  ) {
    super(id);
  }

  profile(): CompanyProfile {
    return {
      name: this.name,
      locationLabel: this.location.value,
      location: { latitude: this.location.latitude, longitude: this.location.longitude },
      radiusKm: this.radius,
      alvara: {
        subcategorias: this.alvara.entries.length,
        categorias: Alvara.categorias(this.alvara),
      },
    };
  }

  /**
   * Returns an updated company and one field-level change per modified field, or the exception
   * of a name or morada that is not valid. The installation's location is fixed and never changed
   * by profile updates.
   */
  updateProfile(
    patch: CompanyProfilePatch,
  ): Result<CompanyProfileUpdate, InvalidCompanyName | InvalidCompanyMorada> {
    const checked = Result.combine({
      name: patch.name === undefined ? ok(this.name) : checkName(patch.name),
      morada: patch.morada === undefined ? ok(this.morada) : checkMorada(patch.morada),
    });

    if (!checked.isOk) return err(checked.error);

    const changes: CompanyFieldChange[] = [];

    const nextName = checked.value.name;

    if (nextName !== this.name)
      changes.push({ field: "name", oldValue: this.name, newValue: nextName });

    const nextMorada = checked.value.morada;

    if (nextMorada !== this.morada)
      changes.push({ field: "morada", oldValue: this.morada, newValue: nextMorada });

    let nextRadius = this.radius;

    if (patch.radius !== undefined && patch.radius !== this.radius) {
      changes.push({
        field: "radiusKm",
        oldValue: this.radius,
        newValue: patch.radius,
      });
      nextRadius = patch.radius;
    }

    let nextAlvara = this.alvara;

    if (patch.alvara !== undefined && !patch.alvara.equal(this.alvara)) {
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

    return ok({ company, changes });
  }
}
