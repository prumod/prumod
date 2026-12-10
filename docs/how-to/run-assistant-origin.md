# Run the assistant origin on the PC

The assistant origin (`apps/assistant`) runs on the owner's PC, one listener per stage, behind the Cloudflare tunnel `assistant-origin` (`packages/infra/assistantOrigin.run.ts`). This guide sets up the PC side: the connector, the two listeners, the job that keeps each listener on its stage's deployed revision, and the check that proves the path. Everything runs as systemd user units, so lingering must be on (`loginctl enable-linger "$USER"`).

## Files outside the repository

Never commit these. Each is mode `0600`.

| File                                            | Holds                                                                                                                                                                                                             |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `~/.config/assistant-origin-connector/token`    | the tunnel's connector token (`.attr.token.__redacted__` in the stack's Alchemy state)                                                                                                                            |
| `~/.config/assistant-origin/<stage>.env`        | `ASSISTANT_STAGE=<stage>` and `ASSISTANT_DATABASE_URL` (the stage's pooled Neon URL, signing in as `assistant_<stage>` with the password stored as `CAIRN_ASSISTANT_PASSWORD` in that stage's GitHub environment) |
| `~/.config/assistant-origin/<stage>-public.pem` | the stage's Ed25519 public key; the private key is the Worker's `ASSISTANT_ORIGIN_PRIVATE_KEY` secret                                                                                                             |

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
```

`~/.config/systemd/user/assistant-origin-sync.service` and `assistant-origin-sync.timer` run it every 10 minutes:

```ini
[Unit]
Description=Move the assistant origin listeners to the revision each stage has deployed
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
Environment=PATH=<directory of bun>:/usr/local/bin:/usr/bin:/bin
ExecStart=%h/.local/bin/assistant-origin-sync testing
ExecStart=%h/.local/bin/assistant-origin-sync production
```

```ini
[Unit]
Description=Check the assistant origin listeners against the deployed revisions every 10 minutes

[Timer]
OnBootSec=2min
OnUnitActiveSec=10min
Persistent=true

[Install]
WantedBy=timers.target
```

Then:

```sh
systemctl --user daemon-reload
systemctl --user enable --now assistant-origin-connector.service assistant-origin-testing.service assistant-origin-production.service assistant-origin-sync.timer
systemctl --user start assistant-origin-sync.service
```

The sync changes nothing when the checkout is already on the deployed revision. A listener may lag a deploy by up to 10 minutes; run `systemctl --user start assistant-origin-sync.service` to move it at once.

## Check the path

```sh
bash scripts/assistant-origin-outcome-check.sh
```

It reads the two service tokens from the stack's Alchemy state (override the folder with `ASSISTANT_ORIGIN_STATE_DIR`, or set the four `ASSISTANT_ORIGIN_*_CLIENT_*` variables) and never prints them. It passes when each stage's token reaches its own listener (401 with the listener's `{"error":"unauthorized"}`), a request without a token gets Access's 403, and each stage's token is refused on the other stage's hostname (403). A 530 or 502 means the connector or the listener is down.
