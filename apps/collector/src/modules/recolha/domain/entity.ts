export abstract class Entity {
  constructor(readonly id: string) {}

  equals(other: Entity) {
    return other.constructor === this.constructor && other.id === this.id;
  }
}
