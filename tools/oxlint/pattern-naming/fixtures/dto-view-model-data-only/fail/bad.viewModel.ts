export type BadOutputDto = {
  readonly id: string;
  format(): string;
};

export type BadViewModel = {
  readonly label: string;
  readonly compute: () => number;
};

export const BadViewModel = {
  fromDomain(label: string): BadViewModel {
    return { label, compute: () => 1 };
  },
  render(vm: BadViewModel): string {
    return vm.label;
  },
};
