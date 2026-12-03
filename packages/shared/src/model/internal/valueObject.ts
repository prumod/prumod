/**
 * A value that never changes, compared by its content: a change makes a new value. Its props are
 * plain data (strings, numbers, booleans and arrays of those objects) built in a fixed key order,
 * so two values with the same content serialize the same way.
 */
export abstract class ValueObject<Props extends object> {
  readonly props: Readonly<Props>;

  protected constructor(props: Props) {
    this.props = Object.freeze(props);
  }

  equals(other: ValueObject<object>) {
    return (
      other.constructor === this.constructor &&
      JSON.stringify(this.props) === JSON.stringify(other.props)
    );
  }
}
