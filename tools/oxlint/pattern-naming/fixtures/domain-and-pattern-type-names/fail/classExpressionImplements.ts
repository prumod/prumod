interface CompanyRepository {
  get(): Promise<void>;
}

export const adapter = class SqlCompany implements CompanyRepository {
  async get() {}
};
