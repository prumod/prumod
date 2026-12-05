import { Exception } from "@prumod/shared/model";

export class UnknownSubcategoria extends Exception("UnknownSubcategoria")<{
  message: string;
  subcategoria: string;
}> {
  constructor(subcategoria: string) {
    super({ subcategoria, message: `Annex I has no subcategoria ${subcategoria}.` });
  }
}
