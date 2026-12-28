import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

const script = fileURLToPath(new URL("../../store.sh", import.meta.url));

const fakeAws = `#!/usr/bin/env bash
set -euo pipefail
shift 2
path() { echo "\${1/#s3:\\/\\/bucket/$BUCKET_FOLDER}"; }
case "$1 $2" in
  "s3 cp")
    from=$(path "$3"); to=$(path "$4"); mkdir -p "$(dirname "$to")"; cp "$from" "$to"
    if [[ -n "\${BREAK_UPLOAD:-}" && "$4" == s3://*.age ]]; then echo damaged > "$to"; fi ;;
  "s3 rm") rm -r "$(path "$3")" ;;
  "s3api list-objects-v2")
    if [[ "$*" == *"[Size]"* ]]; then
      sizes=$(find "$BUCKET_FOLDER" -type f -printf '%s\\n'); echo "\${sizes:-None}"; exit
    fi
    if [[ -n "\${BREAK_LIST:-}" ]]; then exit 1; fi
    found=$(cd "$BUCKET_FOLDER" && find . -type f | sed 's|^\\./||' | grep "^$6" || true)
    echo "\${found:-None}" ;;
  *) echo "unexpected: $*" >&2; exit 9 ;;
esac
`;

const fakeAge = `#!/usr/bin/env bash
{ echo "encrypted for $3"; base64 "$6"; } > "$5"
`;

describe("#497 the backups in the R2 bucket", () => {
  let root: string;
  let bucket: string;
  let folder: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "backup-store-"));
    bucket = join(root, "bucket");
    folder = join(root, "backup");
    [bucket, folder, join(root, "bin")].forEach((path) => mkdirSync(path));
    writeFileSync(join(root, "bin/aws"), fakeAws);
    writeFileSync(join(root, "bin/age"), fakeAge);
    ["aws", "age"].forEach((tool) => chmodSync(join(root, "bin", tool), 0o755));
    writeFileSync(join(folder, "database.dump"), "person@example.invalid");
    writeFileSync(join(folder, "manifest.json"), '{"today":true}');
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const store = (args: string[], environment: Record<string, string> = {}) =>
    spawnSync("bash", [script, ...args], {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${join(root, "bin")}:${process.env.PATH ?? ""}`,
        BUCKET_FOLDER: bucket,
        R2_BUCKET: "bucket",
        R2_ENDPOINT: "https://r2.invalid",
        BACKUP_AGE_RECIPIENT: "age1public",
        ...environment,
      },
    });

  const save = (day: string, environment?: Record<string, string>) =>
    store(["save", folder, day], environment);

  const addBackup = (name: string, files = ["database.dump.age", "manifest.json"]) => {
    mkdirSync(join(bucket, name), { recursive: true });
    files.forEach((file) => writeFileSync(join(bucket, name, file), name));
  };

  const stored = (kind: string) => readdirSync(join(bucket, kind)).sort();

  const days = (month: string, count: number) =>
    Array.from({ length: count }, (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`);

  test("the first backup is stored as the day's and the month's, encrypted, with no plain dump", () => {
    expect(save("2026-12-24").status).toBe(0);

    expect([stored("daily"), stored("monthly")]).toEqual([["2026-12-24"], ["2026-12"]]);
    expect(stored("daily/2026-12-24")).toEqual(["database.dump.age", "manifest.json"]);

    const uploaded = readFileSync(join(bucket, "daily/2026-12-24/database.dump.age"), "utf8");

    expect(uploaded).toContain("encrypted for age1public");
    expect(uploaded).not.toContain("person@example.invalid");
  });

  test("a later backup of the month leaves the month's copy as it is", () => {
    addBackup("monthly/2026-12");

    expect(save("2026-12-24").status).toBe(0);
    expect(readFileSync(join(bucket, "monthly/2026-12/manifest.json"), "utf8")).toBe(
      "monthly/2026-12",
    );
  });

  test("keeps the newest 30 daily and 12 monthly copies", () => {
    days("2026-11", 30).forEach((day) => addBackup(`daily/${day}`));
    Array.from({ length: 12 }, (_, index) => `2025-${String(index + 1).padStart(2, "0")}`).forEach(
      (month) => addBackup(`monthly/${month}`),
    );

    expect(save("2026-12-01").status).toBe(0);
    expect(stored("daily")).toEqual([...days("2026-11", 30).slice(1), "2026-12-01"]);
    expect(stored("monthly")).toHaveLength(12);
    expect(stored("monthly").at(0)).toBe("2025-02");
    expect(stored("monthly").at(-1)).toBe("2026-12");
  });

  test("an unfinished copy does not count as one of the 30", () => {
    days("2026-11", 29).forEach((day) => addBackup(`daily/${day}`));
    addBackup("daily/2026-11-30", ["database.dump.age"]);

    expect(save("2026-12-01").status).toBe(0);
    expect(stored("daily")).toContain("2026-11-01");
  });

  test("a damaged upload fails, gets no manifest, and deletes no older copy", () => {
    days("2026-11", 30).forEach((day) => addBackup(`daily/${day}`));

    expect(save("2026-12-01", { BREAK_UPLOAD: "1" }).status).not.toBe(0);
    expect(existsSync(join(bucket, "daily/2026-12-01/manifest.json"))).toBe(false);
    expect(stored("daily")).toContain("2026-11-01");
  });

  test("a backup that could pass R2's free storage fails, uploads nothing and deletes nothing", () => {
    addBackup("daily/2026-12-23");
    truncateSync(join(bucket, "daily/2026-12-23/database.dump.age"), 8_999_999_900);

    const result = save("2026-12-24");

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("over the free limit");
    expect(stored("daily")).toEqual(["2026-12-23"]);
    expect(existsSync(join(bucket, "monthly"))).toBe(false);
  });

  test("a backup that stays inside R2's free storage is stored", () => {
    addBackup("daily/2026-12-23");
    truncateSync(join(bucket, "daily/2026-12-23/database.dump.age"), 8_900_000_000);

    expect(save("2026-12-24").status).toBe(0);
    expect(stored("daily")).toEqual(["2026-12-23", "2026-12-24"]);
  });

  test("a second run on the same day leaves the day's complete copy as it is", () => {
    addBackup("daily/2026-12-24");
    addBackup("monthly/2026-12");

    expect(save("2026-12-24", { BREAK_UPLOAD: "1" }).status).toBe(0);

    const kept = ["database.dump.age", "manifest.json"].map((file) =>
      readFileSync(join(bucket, "daily/2026-12-24", file), "utf8"),
    );

    expect(kept).toEqual(["daily/2026-12-24", "daily/2026-12-24"]);
  });

  test("a second run on the same day succeeds even when the bucket is near R2's free storage limit", () => {
    addBackup("daily/2026-12-23");
    truncateSync(join(bucket, "daily/2026-12-23/database.dump.age"), 8_999_999_800);

    expect(save("2026-12-24").status).toBe(0);

    const afterFirst = [
      readFileSync(join(bucket, "daily/2026-12-24/database.dump.age"), "utf8"),
      readFileSync(join(bucket, "daily/2026-12-24/manifest.json"), "utf8"),
      readFileSync(join(bucket, "monthly/2026-12/database.dump.age"), "utf8"),
      readFileSync(join(bucket, "monthly/2026-12/manifest.json"), "utf8"),
    ];

    expect(save("2026-12-24").status).toBe(0);
    expect([stored("daily"), stored("monthly")]).toEqual([
      ["2026-12-23", "2026-12-24"],
      ["2026-12"],
    ]);
    expect([
      readFileSync(join(bucket, "daily/2026-12-24/database.dump.age"), "utf8"),
      readFileSync(join(bucket, "daily/2026-12-24/manifest.json"), "utf8"),
      readFileSync(join(bucket, "monthly/2026-12/database.dump.age"), "utf8"),
      readFileSync(join(bucket, "monthly/2026-12/manifest.json"), "utf8"),
    ]).toEqual(afterFirst);
  });

  test.each([["database.dump.age"], ["manifest.json"]])(
    "a second run on the same day replaces a copy that has only its %s",
    (file) => {
      addBackup("daily/2026-12-24", [file]);

      expect(save("2026-12-24").status).toBe(0);
      expect(stored("daily/2026-12-24")).toEqual(["database.dump.age", "manifest.json"]);
      expect(readFileSync(join(bucket, "daily/2026-12-24/database.dump.age"), "utf8")).toContain(
        "encrypted for age1public",
      );
    },
  );

  test("a run that cannot list the bucket fails and overwrites nothing", () => {
    addBackup("daily/2026-12-24");

    expect(save("2026-12-24", { BREAK_LIST: "1" }).status).not.toBe(0);
    expect(readFileSync(join(bucket, "daily/2026-12-24/database.dump.age"), "utf8")).toBe(
      "daily/2026-12-24",
    );
  });

  test("the previous manifest is the newest complete backup's", () => {
    addBackup("daily/2026-12-22");
    addBackup("daily/2026-12-23");
    addBackup("daily/2026-12-24", ["database.dump.age"]);
    addBackup("daily/2026-12-25", ["manifest.json"]);

    const target = join(root, "previous.json");

    expect(store(["previous", target]).status).toBe(0);
    expect(readFileSync(target, "utf8")).toBe("daily/2026-12-23");
  });

  test("an empty bucket has no previous manifest, and that is not a failure", () => {
    const target = join(root, "previous.json");

    expect(store(["previous", target]).status).toBe(0);
    expect(existsSync(target)).toBe(false);
  });
});
