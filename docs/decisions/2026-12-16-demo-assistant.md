# Demo answers assistant questions in the browser

## Status

Superseded by [Demo uses the scripted assistant runtime](2026-12-16-demo-scripted-runtime.md).

On 2026-12-16 the owner approved an assistant for demo and made a model provider optional.

## Context

All demo visitors share a read-only guest account. Saving a conversation on that account could expose one visitor’s questions to another. Calling a model would also let public visitors spend a shared quota.

## Decision

The demo discovery page answers questions using the fictional data it already displays. It keeps the conversation in memory in the current tab and discards it on reload. The server continues to refuse assistant writes on both read-only stages. Testing has no assistant panel.

## Reconsider when

The demo needs to answer questions beyond the visible data or carry a conversation across page loads. Before enabling a provider or storing messages, define how to isolate visitors and limit spending.
