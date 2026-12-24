# Run the assistant origin on the PC

The assistant origin (`apps/assistant`) runs on the owner's PC, one listener per stage, behind the Cloudflare tunnel `assistant-origin` (`packages/infra/assistantOrigin.run.ts`). This guide sets up the PC side: the connector, the two listeners, the job that keeps each listener on its stage's deployed revision, and the check that proves the path. Everything runs as systemd user units, so lingering must be on (`loginctl enable-linger "$USER"`).

## Files outside the repository

Never commit these. Each is mode `0600`.

| File                                            | Holds                                                                                                                                                                                                             |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `~/.config/assistant-origin-connector/token`    | the tunnel's connector token (`.attr.token.__redacted__` in the stack's Alchemy state)                                                                                                                            |
| `~/.config/assistant-origin/<stage>.env`        | `ASSISTANT_STAGE=<stage>` and `ASSISTANT_DATABASE_URL` (the stage's pooled Neon URL, signing in as `assistant_<stage>` with the password stored as `CAIRN_ASSISTANT_PASSWORD` in that stage's GitHub environment) |
| `~/.config/assistant-origin/<stage>-public.pem` | the stage's Ed25519 public key; the private key is the Worker's `ASSISTANT_ORIGIN_PRIVATE_KEY` secret                                                                                                             |
| `~/.config/assistant-origin/sync.env`           | `HEALTHCHECKS_PING_URL`, the project's ping URL (a credential), and, when bun is not in `~/.bun/bin`, `PATH`                                                                                                      |

## Units

`~/.config/systemd/user/assistant-origin-connector.service`:

```ini
[Unit]
Description=Cloudflare tunnel connector for the assistant origin
After=network-online.target
Wants=network-online.target

[Service]
ExecStart=/bin/sh -c 'exec /usr/local/bin/cloudflared tunnel --no-autoupdate run --token "$(cat %h/.config/assistant-origin-connector/token)"'
Restart=always
RestartSec=5

[Install]
WantedBy=default.target
```

`~/.config/systemd/user/assistant-origin-<stage>.service`, once per stage (`testing`, `production`):

```ini
[Unit]
Description=Assistant origin listener (<stage> stage)
After=network-online.target
Wants=network-online.target

[Service]
WorkingDirectory=%h/.local/share/assistant-origin/<stage>/apps/assistant
EnvironmentFile=%h/.config/assistant-origin/<stage>.env
ExecStart=/bin/sh -c 'ASSISTANT_ORIGIN_PUBLIC_KEY_PEM="$(cat %h/.config/assistant-origin/<stage>-public.pem)" exec bun src/server.ts'
Restart=always
RestartSec=5

[Install]
WantedBy=default.target
```

The listener runs from its own checkout, never from a work checkout, so removing a worktree cannot stop it. `scripts/assistant-origin-sync.sh <stage>` creates that checkout on its first run and moves it to the revision the stage's `/healthz` names. Install a copy where the timer can run it, since the script must not run from a checkout it changes:

```sh
install -m 0755 scripts/assistant-origin-sync.sh ~/.local/bin/assistant-origin-sync
install -m 0755 scripts/assistant-origin-sync-report.sh ~/.local/bin/assistant-origin-sync-report
```

The sync is one template for both stages, `apps/assistant/systemd/assistant-origin-sync@.service` and `assistant-origin-sync@.timer`, instantiated once per stage. The timer starts a run every 10 minutes (`OnCalendar=*:0/10`), and the service stops a run that takes longer than 5 minutes. After every run, including a failed or stopped one, `assistant-origin-sync-report` pings that stage's monitor in [Monitor the scheduled jobs](monitor-scheduled-jobs.md). A good run also saves its time, in UTC, to `~/.local/share/assistant-origin/<stage>.last-success`.

Copy the two units into your user units folder, from the repository root:

```sh
cp apps/assistant/systemd/assistant-origin-sync@.service apps/assistant/systemd/assistant-origin-sync@.timer ~/.config/systemd/user/
```

Create `~/.config/assistant-origin/sync.env` with the project's ping URL. The file is a credential, so write it with mode `0600`:

```sh
(umask 077 && cat > ~/.config/assistant-origin/sync.env <<'EOF'
HEALTHCHECKS_PING_URL=https://hc-ping.com/<ping key>
EOF
)
```

If bun is not in `~/.bun/bin`, also add this line to that file, with the directory of your bun: `PATH=<directory of bun>:/usr/local/bin:/usr/bin:/bin`.

Disable and remove the old sync units, which the template replaces. Then load the units, and enable the connector, the listeners and both sync timers:

```sh
systemctl --user disable --now assistant-origin-sync.timer
rm -f ~/.config/systemd/user/assistant-origin-sync.service ~/.config/systemd/user/assistant-origin-sync.timer
systemctl --user daemon-reload
systemctl --user enable --now assistant-origin-connector.service assistant-origin-testing.service assistant-origin-production.service
systemctl --user enable --now assistant-origin-sync@testing.timer assistant-origin-sync@production.timer
```

The sync changes nothing when the checkout is already on the deployed revision. A listener may lag a deploy by up to 10 minutes; run `systemctl --user start assistant-origin-sync@testing.service` (or `@production.service`) to move it at once. Without `sync.env` the sync still runs, but no ping arrives, so its monitor alerts an hour after the last good run.

## Check the path

```sh
bash scripts/assistant-origin-outcome-check.sh
```

It reads the two service tokens from the stack's Alchemy state (override the folder with `ASSISTANT_ORIGIN_STATE_DIR`, or set the four `ASSISTANT_ORIGIN_*_CLIENT_*` variables) and never prints them. It passes when each stage's token reaches its own listener (401 with the listener's `{"error":"unauthorized"}`), a request without a token gets Access's 403, and each stage's token is refused on the other stage's hostname (403). A 530 or 502 means the connector or the listener is down.
