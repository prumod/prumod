interface TeacherRepository {
  get(): Promise<void>;
}

export class DrizzleTeacher implements TeacherRepository {
  async get() {}
}
