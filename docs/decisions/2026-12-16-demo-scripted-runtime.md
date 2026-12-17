# Demo uses the scripted assistant runtime

## Status

On 2026-12-16 the owner chose the same fake model for demo and automated tests. This supersedes [answers computed in the browser](2026-12-16-demo-assistant.md).

## Context

Visitors share one guest account. Saving a conversation on that account could expose it to other visitors. The browser implementation duplicated the assistant panel and skipped the server's discovery tools. A live provider would add cost to public requests and network latency to automated tests.

## Decision

Demo uses the shared assistant panel and sends each request to the Worker. The Worker runs `ScriptedAssistantRuntime`, the deterministic adapter used by automated tests. Its tools can read the fictional data and change the visitor's view. They cannot change stored data. The server processes each request independently and saves no guest conversation. The tab keeps the transcript until the visitor starts a new conversation, leaves the page or reloads.

Testing keeps the assistant disabled. Production keeps its configured provider.

## Reconsider when

Visitors need follow-up questions that depend on earlier turns, or the demo needs to show model behaviour beyond the scripted requests. Define visitor isolation, retention and spending limits before enabling persistence or a live provider.
