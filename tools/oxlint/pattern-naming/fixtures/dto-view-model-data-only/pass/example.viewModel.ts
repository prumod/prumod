export type ExampleOutputDto = {
  readonly id: string;
  readonly name: string;
};

export type ExampleViewModel = {
  readonly label: string;
};

export const ExampleViewModel = {
  fromDomain(name: string): ExampleViewModel {
    return { label: name };
  },
  fromDto(dto: ExampleOutputDto): ExampleViewModel {
    return { label: dto.name };
  },
};
