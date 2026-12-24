# Monitor the scheduled jobs

Each scheduled job pings its own Healthchecks.io check, a dead-man's switch. A good run pings `<ping URL>/<slug>`, and a failed run pings `<ping URL>/<slug>/fail`. Healthchecks.io e-mails the owner when a check is down. The checks are declared in [`packages/infra/src/jobMonitors.ts`](../../packages/infra/src/jobMonitors.ts). All of them share one project and one ping URL, `https://hc-ping.com/<ping key>`.

**Status on 2026-12-23: the code is built, but the service is not set up yet.** There is no Healthchecks.io project, API key or `HEALTHCHECKS_PING_URL` secret, the PC's sync units are not installed, and the private repository `prumod/cairn-backups` does not exist, so no daily backup runs. Until the setup below is done, none of these jobs is monitored.

## The jobs

| Job                                                                                                | Schedule                                                              | Slug                               | Alert after the last good run | Throws, hangs or never starts                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Collector, testing (`.github/workflows/collect.yml`)                                               | `25 * * * *` UTC, only while `COLLECTOR_TESTING_ENABLED` is `true`    | `collect-testing`                  | 12 h                          | **Throws:** the run pings `/fail` and alerts at once. **Hangs:** the Collect step stops after 25 min and pings `/fail`, so it alerts at once. **Never starts** (GitHub does not run the schedule, or the variable is not `true`): alerts 12 h after the last good run.                                                                                                                                                                                               |
| Collector, production (`.github/workflows/collect.yml`)                                            | `25 * * * *` UTC, only while `COLLECTOR_PRODUCTION_ENABLED` is `true` | `collect-production`               | 12 h                          | Same as testing.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Daily backup (`apps/backup/workflow/daily-backup.yml`, in `prumod/cairn-backups`, not created yet) | `40 3 * * *` UTC                                                      | `daily-backup`                     | 26 h                          | **Throws** (dump, check, publish, or a database over 400 MB): the failing job pings `/daily-backup/fail` and alerts at once. **Hangs:** the dump and the restore check each stop after 15 min and ping `/fail`, so they alert at once. A hang in any other step stops at the job's 45 min limit; whether `/fail` is then sent is not verified, but the check alerts 26 h after the last good run in any case. **Never starts:** alerts 26 h after the last good run. |
| Assistant sync, testing (`assistant-origin-sync@testing.timer` on the PC)                          | every 10 min (`OnCalendar=*:0/10`)                                    | `assistant-origin-sync-testing`    | 1 h                           | **Throws** (the sync exits 1): the report pings `/fail` and alerts at once. **Hangs:** systemd stops the run after 5 min, and the report pings `/fail`, so it alerts at once. **Never starts** (PC off or asleep, timer not enabled): alerts 1 h after the last good run.                                                                                                                                                                                            |
| Assistant sync, production (`assistant-origin-sync@production.timer` on the PC)                    | every 10 min (`OnCalendar=*:0/10`)                                    | `assistant-origin-sync-production` | 1 h                           | Same as testing.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

- A `/fail` ping alerts at once. Otherwise a check alerts when no good run arrives within its alert delay.
- The collector's delay is 12 h. From 16 to 22 December 2026 the longest gap between GitHub's hourly runs was 10 h, and in the five days before it reached 21.8 h. A day without a run is lost, so 12 h leaves time to start a run by hand, and 24 h would be too late. The reason is in [`jobMonitors.ts`](../../packages/infra/src/jobMonitors.ts).
- Until a check's first good run, its clock covers only its grace time, counted from registration: 50 min for a sync, 11 h for a collector, 2 h for the backup.
- Not yet run on GitHub: the steps' time limits and their `/fail` pings. The local proof below runs the steps' own commands and covers a throw, a hung sync, a silent backup and a collector that never starts.
- The PC's sync sends its ping through `~/.config/assistant-origin/sync.env`. Without that file, the sync still runs, but no ping arrives, so its check alerts within an hour.
- The ping URL is a credential. Keep it only in the repository secret and in `sync.env` (mode `0600`). Never paste it into an issue, a chat or a log.

## One-time setup

Do these steps in order.

1. **Create the Healthchecks.io project.** Sign in to Healthchecks.io and create a project for Prumod. In the project's **Integrations**, add an **e-mail** integration with the owner's address. Without one, step 4 stops with `<job> alerts nobody: add an e-mail integration to the project.`, naming the first job it cannot register.
2. **Create the keys.** In the project's settings, create its **ping key**, and create a **read-write** API key. The ping URL is `https://hc-ping.com/<ping key>`.
3. **Store the API key.** Add this line to `packages/infra/.env.local`, which is git-ignored and which the setup wizard writes:

   ```text
   HEALTHCHECKS_API_KEY=<read-write API key>
   ```

4. **Register the checks.** From the repository root:

   ```sh
   bun run --cwd packages/infra monitors:register
   ```

   It creates or updates one check per job and prints one row per job. Each new check gets a `/start` ping, so its first good run is due within its grace time: after registration, a check alerts when no good run arrives within 50 min for a sync, 11 h for a collector or 2 h for the backup.

   > **Warning:** a registered check alerts whether or not its job is set up yet. Until the PC, the backup repository and an enabled collector exist, their checks alert: a sync 50 min after registration, a collector 11 h after registration while its variable is not `true`, and the backup 2 h after registration. Pause a check in Healthchecks.io until its job runs, or register the checks when you are ready. The backup's schedule may be further away than 2 h, so once `prumod/cairn-backups` exists, run its workflow by hand right after its check is registered (**Actions → Daily backup → Run workflow**).

5. **Set the repository secret.** From the repository root:

   ```sh
   gh secret set HEALTHCHECKS_PING_URL -R prumod/prumod
   ```

   Paste `https://hc-ping.com/<ping key>` when `gh` asks for the value. The collector reads this secret at repository level, so set it once, not per environment. When `prumod/cairn-backups` exists, run the same command with `-R prumod/cairn-backups` and the same value.

   > **Warning:** set this secret before you merge the workflow change. Without it, every collector run collects and then fails at its ping step with `HEALTHCHECKS_PING_URL is not set`, and no ping arrives.

6. **Install the PC's sync.** Follow the sync steps in [Run the assistant origin on the PC](run-assistant-origin.md#units). That guide creates `~/.config/assistant-origin/sync.env` with the same ping URL.

## Check the jobs

```sh
bun run --cwd packages/infra monitors:status
```

It prints each job's Healthchecks.io status and the time of its last good run (`lastSuccess`, UTC, empty until the first good run). It exits with 1 when a job is not `up` or in `grace`. It needs `HEALTHCHECKS_API_KEY`.

To prove that a broken job alerts:

```sh
bun run --cwd packages/infra monitors:prove
```

- It needs Docker running and a systemd user manager (`systemctl --user status` should answer). It takes about three minutes.
- It needs no Healthchecks.io account or key, and it changes no installed unit or deployed stage. It starts a Healthchecks.io server and a mail catcher in two throwaway containers, and removes them at the end.
- It registers the real checks with 60 s periods and grace, then breaks four jobs. The production collector throws, the testing sync hangs (with a 15 s limit, not the unit's 5 min), the daily backup runs once and stops, and the testing collector never starts. It expects one alert e-mail for each. The healthy production sync must not alert. It ends with `PROVED:` when all of that holds.
- It runs each job's own steps and the sync's reporter. The sync itself is replaced by `true` and `sleep`, so the proof does not run the real sync script or a GitHub runner.

## When an alert arrives

The alert e-mail names the check, as `DOWN | <slug>`. Then:

1. Run `monitors:status` to see each job's last good run.
2. Follow the row for that slug:
   - **`collect-testing`, `collect-production`.** Open the latest **Collect anúncios** run in the Actions tab of `prumod/prumod`. A run that throws ends with a `collection_failed` line and its reason. [Configure the collector](run-company-profile.md#configure-the-collector) explains the common reasons. If no run started, check that the repository variable `COLLECTOR_TESTING_ENABLED` (or `COLLECTOR_PRODUCTION_ENABLED`) is `true` under Settings → Secrets and variables → Actions → Variables. To run the collector now, open **Collect anúncios** and choose **Run workflow**.
   - **`daily-backup`.** Open the failed run in `prumod/cairn-backups`. The [restore guide](restaurar-a-copia-de-seguranca.md) has a table of the failure messages, in Portuguese.
   - **`assistant-origin-sync-testing`, `assistant-origin-sync-production`.** On the PC, read the log with `journalctl --user -u assistant-origin-sync@testing.service -n 50` (use `production` for that stage). When the cause is fixed, run `systemctl --user start assistant-origin-sync@testing.service`. If the PC was off, turning it on is enough: the next run within 10 minutes sends a ping.
3. When a good run arrives, the check returns to `up`, and `monitors:status` shows it.
