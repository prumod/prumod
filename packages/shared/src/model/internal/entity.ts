/** A thing with an id that changes over time; two entities are the same when their ids are. */
export abstract class Entity {
  constructor(readonly id: string) {}

  equals(other: Entity) {
    return other.constructor === this.constructor && other.id === this.id;
  }
}
