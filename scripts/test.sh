#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
bun run test:unit
bun run test:integration
bun run test:system
exec bun run test:e2e
