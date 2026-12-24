import { afterAll, beforeAll } from "vitest";

// Vitest setup for `bun run test:timezones`: in each test file the current time starts at
// TEST_CLOCK_START and then runs at its normal speed, so code that asks for «now» crosses a
// daylight-saving change. PostgreSQL and the test Worker are other processes and keep the real time.

const RealDate = Date;
const realNow = Date.now;
const start = Date.parse(process.env.TEST_CLOCK_START ?? "");

if (Number.isNaN(start)) throw new Error("TEST_CLOCK_START is not an instant.");

const offset = start - realNow();
const shiftedNow = () => realNow() + offset;

const ShiftedDate = new Proxy(RealDate, {
  construct: (target, args, newTarget) =>
    Reflect.construct(target, args.length === 0 ? [shiftedNow()] : args, newTarget),
});

beforeAll(() => {
  RealDate.now = shiftedNow;
  globalThis.Date = ShiftedDate;
});

afterAll(() => {
  RealDate.now = realNow;
  globalThis.Date = RealDate;
});
