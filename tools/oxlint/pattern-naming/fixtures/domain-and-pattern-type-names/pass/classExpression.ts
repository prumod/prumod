class Entity {}

interface CompanyRepository {
  get(): Promise<void>;
}

export const adapter = class SqlCompanyRepository implements CompanyRepository {
  async get() {}
};

export const Teacher = class Teacher extends Entity {};
