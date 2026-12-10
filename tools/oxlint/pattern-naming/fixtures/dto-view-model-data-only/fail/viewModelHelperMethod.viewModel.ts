export type BadViewModel = { readonly label: string };

export const BadViewModel = {
  render(vm: BadViewModel): string {
    return vm.label;
  },
};
