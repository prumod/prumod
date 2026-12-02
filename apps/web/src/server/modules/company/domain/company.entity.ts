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
}
