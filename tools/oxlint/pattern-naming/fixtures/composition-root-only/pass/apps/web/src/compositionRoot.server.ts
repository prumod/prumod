class DrizzleExampleRepository {}

export function createServices() {
  return { examples: new DrizzleExampleRepository() };
}
