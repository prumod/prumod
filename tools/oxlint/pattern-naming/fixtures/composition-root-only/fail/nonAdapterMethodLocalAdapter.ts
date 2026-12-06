class DrizzleFooRepository {}

export class FooFactory {
  create() {
    return new DrizzleFooRepository();
  }
}
