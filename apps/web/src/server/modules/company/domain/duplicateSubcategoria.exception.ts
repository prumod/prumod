import { Exception } from "@prumod/shared/model";

export class DuplicateSubcategoria extends Exception("DuplicateSubcategoria")<{
  message: string;
  subcategoria: string;
}> {
  constructor(subcategoria: string) {
    super({
      subcategoria,
      message: `The alvará lists the subcategoria ${subcategoria} twice.`,
    });
  }
}
