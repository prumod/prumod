# Assistant module: decisions recorded in code

## Status

Accepted

## Context

These decisions were written as code comments until comments were banned ([ADR 0012](0012-no-code-comments.md)). Each entry keeps the reason a reader cannot get from the code, and names where it applies.

All paths are under `apps/web/src/pages/discovery/modules/assistant/`. A «design» section named below is a heading of [Technical design: Now discovery](../reference/technical-design-now-discovery.md).

## Decisions

### Comments and citations

#### A person's assistant data is private, and another person's item reads as missing

The conversation, the context items and the assistant preference belong to one person in one company (design «Data model», Person-private). Every read and write names the company and the person, so one person never reaches another's data. An item of another person is answered exactly as an item that never existed: `ContextItemNotFound`, HTTP 404. Nothing tells the two apart. For the same reason, an unsent write that changed no row is refused only when the person's own item was sent meanwhile; another person's item, or a missing one, is left as it is and is no refusal.

Applies to: `domain/exceptions/contextItemNotFound.exception.ts` (`ContextItemNotFound`), `infra/incoming/http/contextItemResponse.ts` (`contextItemStatusOf`), `repos/contextItem/contextItem.repository.ts` (`ContextItemRepository`), `repos/contextItem/DrizzleContextItemRepository.server.ts` (`refusalIfSent`), `repos/contextItem/contextItem.repository.contract.test.ts`, `repos/conversation/conversation.repository.ts` (`ConversationRepository`), `repos/conversation/DrizzleConversationRepository.server.ts` (`DrizzleConversationRepository`), `repos/assistantPreference/assistantPreference.repository.ts` (`AssistantPreferenceRepository`), `useCases/deleteContextItem/deleteContextItem.useCase.ts` (`DeleteContextItemUseCase`), `useCases/editContextItem/editContextItem.useCase.ts` (`EditContextItemUseCase`)

#### Only unsent items are the person's to change

A comment or citation that went with a message is part of what the assistant was told, so it is not edited or deleted (decision #200, story 32). Editing or deleting one returns `ContextItemSent`, HTTP 409 Conflict. Only the person edits, so an edited item becomes the person's even when the assistant wrote it: it is no longer written in that reply, and Reverter keeps it.

Applies to: `domain/ContextItem.entity.ts` (`edit`), `domain/ContextItem.entity.test.ts`, `domain/exceptions/contextItemSent.exception.ts` (`ContextItemSent`), `infra/incoming/http/contextItemResponse.ts` (`contextItemStatusOf`)

#### A context item stands alone, and deleting asks only for a comment with text

Two comments on the same selection, even with the same text, are two comments. An item's text may be empty; a citation's text is its note. «Apagar» asks for confirmation only for a comment that has text (PRD rule 8).

Applies to: `domain/ContextItem.entity.ts` (`ContextItem`, `asksBeforeDelete`), `infra/outgoing/drizzle/contextItemTable.server.ts` (`contextItemTable`)

#### Comments and citations refer to lotes, places and anúncios by id

An item holds the ids of the lotes or places it refers to, never a copy of their data. In `context_item_target` exactly one of `lote_id` and `place_id` is set. Lotes and anúncios are never deleted ([ADR 0003](0003-a-lote-lasts-across-alteracoes.md)), so the foreign keys to them restrict.

Applies to: `domain/ContextItem.entity.ts` (`ContextTargets`), `infra/outgoing/drizzle/contextItemTable.server.ts` (`contextItemTable`, `contextItemTargetTable`)

#### A citation's excerpt must be in the field's text, and is checked the same way in TypeScript and Postgres

Citing text the field does not hold would make a claim the data does not make, so the server reads the field's text itself and refuses with `ExcerptNotInField`. The excerpt is kept exactly as typed, so it must still appear in the field. "Not only whitespace" means what `String.prototype.trim()` removes. `context_item_citation_check` repeats `isValidExcerpt` with `btrim` over the same characters, written as E-string escapes; Postgres has no `\v`, so vertical tab is `\x0B`. The contract test checks every character that `trim()` removes. The database refusal reaches the caller as a wrapper whose message names only the query; its `cause` holds the check violation (`23514`). Because the check gives a citation row its concurso, anúncio, field and excerpt, the repository reads that origin as complete.

Applies to: `domain/Citation.value.ts` (`isValidExcerpt`), `domain/exceptions/excerptNotInField.exception.ts` (`ExcerptNotInField`), `infra/outgoing/drizzle/contextItemTable.server.ts` (`context_item_citation_check`), `repos/contextItem/DrizzleContextItemRepository.server.ts` (`contentOf`), `repos/contextItem/contextItem.repository.contract.test.ts`, `useCases/cite/cite.useCase.ts` (`CiteUseCase`)

#### A citation takes its excerpt from a closed list of fields, each with a fixed source anúncio

The citable fields are the concurso's título, entidade, plataforma and texto, the anúncio's descrição das alterações, and the lote's obra (design «Comments and citations (context)»). A concurso field records the current anúncio, the one the consulta shows (design «Concurso and its lotes»). Only an alteração gives a descrição das alterações, so that field needs the alteração that gave it. The obra belongs to a lote, so it needs its lote and only it sets `loteId`. No other field takes either. The input schema refuses a lote on another field first, so no use case reaches the `CitationSource` refusal for it; a typical test covers that refusal's sentence instead.

Applies to: `domain/CitationSource.value.ts` (`CITABLE_FIELDS`, `CitationSourceInput`), `domain/CitationSource.value.test.ts`, `useCases/cite/cite.schema.ts` (`citeInputSchema`), `useCases/cite/cite.useCase.ts` (`CiteUseCase.prepare`)

#### The company's radius is the only limit on context, and an outside target shows no more than the design allows

A comment's lotes and places, and a citation's concurso, must exist and be inside the company's radius when the item is made. A lote of the concurso that the radius leaves outside is refused as outside, not as unknown, and the refusal says which of the two (concurso or lote) is outside and names no data of it. A refusal for a missing target never repeats what was typed: an id that matches nothing is untrusted input. A target that the radius later leaves outside stays on its item but makes no mark. It shows only, for a lote, its concurso's title, its distance and the radius; for a place, its name and «fora do raio»; for a citation, the same origin and no excerpt. Marks come from the person's comments that are unsent or were sent in the current conversation (story 30: «a marca vem dos meus comentários, enviados na conversa atual ou por enviar»). The page, the conversation and the sent context the model reads all render from these same views, so the model never sees more of an outside target than the page.

Applies to: `domain/contextView.ts` (`ContextTargetView`, `CitationItemView`), `useCases/getContext/getContext.useCase.ts` (`GetContextUseCase`, `citationView`), `useCases/getConversation/getConversation.useCase.ts` (`GetConversationUseCase`), `useCases/cite/cite.useCase.ts` (`CitationTargetNotFound`, `CitationOutsideRadius`, `CiteUseCase.prepare`), `useCases/comment/comment.useCase.ts` (`CommentTargetNotFound`, `CommentUseCase`), `useCases/sentContext.ts` (`renderSentContext`), `useCases/sendMessage/sendMessage.useCase.ts` (`planTurn`)

#### The assistant's items are written only in its request's batch

A comment or citation the assistant writes waits in the request's `RequestContextItems` and is stored in the one batch that stores the turn, written in the reply that made it (design «Atomic request»). A cancelled or refused request stores none of them. The assistant never writes outside its batch: a missing sink is an error, not a reason to fall back to the repository (#279 review, finding 10). The person's own items go to the repository. A turn sends only the person's unsent items, so an item that a racing request sent first stays with that earlier message.

Applies to: `useCases/contextSink.ts` (`sinkOf`), `useCases/contextSink.test.ts`, `useCases/requestContextItems.ts` (`ContextActionContext`, `RequestContextItems`), `repos/contextItem/contextItem.repository.ts` (`ContextItemSink`), `repos/contextItem/DrizzleContextItemRepository.server.ts` (`contextItemInserts`), `repos/conversation/conversation.repository.ts` (`SaveTurnRecord.contextItems`, `SaveConfirmationRecord.contextItems`), `repos/conversation/DrizzleConversationRepository.server.ts` (`saveTurn`), `useCases/comment/comment.useCase.ts` (`execute`), `useCases/cite/cite.useCase.ts` (`execute`), `useCases/confirmChanges/confirmChanges.useCase.ts`, `useCases/sendMessage/sendMessage.useCase.ts` (`runTurn`)

#### Reverter and «Nova conversa» delete sent items explicitly before the messages

Deleting a conversation message cascades to the items its reply wrote (`written_in_message_id`, CASCADE) and returns the items it sent to unsent (`sent_with_message_id`, SET NULL), never deleting them. Both repository adapters rely on these rules, so a migration test reads them from the migrated schema (review fix A). Reverter and «Nova conversa» delete the sent items they must delete on purpose, in their batch, before they delete the messages; a forgotten statement then keeps the person's item instead of deleting it (design «Decisions made without the user», #281). Reverter (story 46) deletes the message at the position and every later one, with their runs, steps and summary; the items sent with the reverted message return to unsent unless a discarded reply wrote them, and the items written in a discarded reply or sent with a later message are deleted. «Nova conversa» (A33) deletes the conversation and its sent items; the unsent items stay (rule 19), and the assistant's unsent items become the person's. Each is one batch, so a failing statement rolls back the earlier ones. A comment message keeps its text in its comment, so Reverter returns an empty request field for it.

Applies to: `infra/outgoing/drizzle/contextItemTable.server.ts` (`writtenInMessageId`, `sentWithMessageId`), `repos/contextItem/contextItemMessageLinks.migration.test.ts`, `repos/conversation/DrizzleConversationRepository.server.ts` (`discardFrom`, `discardConversation`), `repos/conversation/conversation.repository.ts` (`discardFrom`, `discardConversation`), `repos/conversation/conversation.repository.contract.test.ts` ("DrizzleConversationRepository discard is atomic"), `repos/contextItem/InMemoryContextItemRepositorySpy.ts` (`applyRevert`, `applyNewConversation`), `domain/ContextItem.entity.ts` (`leaveReply`), `useCases/revert/revert.useCase.ts` (`RevertUseCase`), `useCases/newConversation/newConversation.useCase.ts` (`NewConversationUseCase`)

#### A removed account keeps its assistant data with the company, loadable by no one

Account removal sets `owner_user_id` to null on the conversation and its context items: they stay with the company without their author, and no one can load them (D18: «a removed account keeps its data, author anonymised»). The text, turn input and model messages stay. The usage row and the assistant preference cascade with the account, since they are settings of that person alone. Removing a company removes its items.

Applies to: `infra/outgoing/drizzle/conversationTable.server.ts` (`conversationTable`), `infra/outgoing/drizzle/contextItemTable.server.ts` (`contextItemTable`), `repos/conversation/InMemoryConversationRepositorySpy.ts` (`anonymizeOwner`), `repos/contextItem/InMemoryContextItemRepositorySpy.ts` (`anonymizeOwner`), `repos/assistantPreference/InMemoryAssistantPreferenceRepositorySpy.ts` (`removeAccount`)

#### A sent context action keeps its references and drops its content in the stored history

A run's stored tool calls and steps keep the lotes, places and origin of a `comment` or `cite` call, and drop its text, excerpt and note (design «History stored as sent», #200). An item the person never sends, edits or deletes then never reaches a later turn or a compaction; its text reaches the model only with the turn it was sent in. For the same reason, `cite`'s result names the excerpt's source so the assistant can name the anúncio, but never the excerpt or the note.

Applies to: `useCases/storedHistory.ts` (`CONTENT_FIELDS`, `storedInput`), `useCases/storedHistory.test.ts`, `useCases/assistantLoop.ts` (`answer`), `useCases/cite/cite.mapper.ts` (`presentCite`)

### Conversation storage and requests

#### One request at a time per conversation, enforced by a claim and by the database

The unique key (conversation_id, position) of `conversation_message` stops two requests from writing the same position across tabs and double-clicks (audit A3). Before any model call, a request claims the person's conversation on the usage row (`in_flight_until`; null or past means free), so one request at a time changes it (design «One request at a time per conversation»). A claim held by another request refuses with `ConversationPositionConflict` (409). The claim also fails when the person's usage belongs to another company, because only that company's release could end it. A claim lasts `REQUEST_CLAIM_MS` (3 minutes) when its request never ends it, for example after a crash: longer than a full 10-action run, and short enough that the person is not blocked for long. A failed request, Reverter or «Nova conversa» always ends its claim. A turn or a confirmation ends it in the same write as its reply, with no extra subrequest, and ends only its own claim: a later request's claim stays.

A request that outlived its claim stores nothing. Its batch first locks the usage row while the claim is its own (`lockClaim`); a successor's claim then waits for that batch to commit, and the statements after the lock read the claim as the lock leaves it. The gate that checks the claim, or that the message is the person's own, yields NULL when it fails, and that NULL breaks a NOT NULL column (`conversation_id`, `message_id`). Postgres refuses the insert with SQLSTATE 23502 and the batch, one transaction, writes nothing (review E, finding 2). The race between a claim's replacement and an answer's write is between two statements of two transactions, so it is tested against PostgreSQL only. That test holds a lock as a stand-in for any slow statement, and asserts the stored state, because the order in which the two promises settle says nothing about the order of the commits.

Applies to: `infra/outgoing/drizzle/conversationTable.server.ts` (`conversationMessageTable`, `assistantUsageTable`), `useCases/requestClaim.ts` (`REQUEST_CLAIM_MS`, `withRequestClaim`), `repos/conversation/conversation.repository.ts` (`RequestClaim`, `claimRequest`, `holdsClaim`, `releaseRequest`, `SaveTurnRecord.claimUntil`), `repos/conversation/DrizzleConversationRepository.server.ts` (`isRefusedByGate`, `lockClaim`, `saveTurn`, `answerStep`, `saveConfirmation`), `repos/conversation/InMemoryConversationRepositorySpy.ts` (`saveTurn`, `saveConfirmation`), `repos/conversation/DrizzleConversationRepository.claim.test.ts`, `repos/conversation/conversation.repository.contract.test.ts`

#### `load` and `history` read the conversation in one batch, and skip what is covered by the summary

Every network round trip counts against the Worker's subrequest limit, so `load` sends its statements in one `db.batch`, and `history` does too, without the columns the panel never reads. Each statement reads its table alone through subqueries that keep the (company, owner) scope. `load` does not read the messages covered by the summary, nor their runs and steps, so their turn input and model messages are never fetched or parsed; `history` still returns every message. A covered message that still holds an `applying` step is read with its runs, so the next send can settle that change (review E2, finding 3). `load` also always reads the conversation's last message, without its runs when the summary covers it, as it can after Reverter: the next position and the message a confirmation answers come from it. The `messages` of `LoadedConversationReadModel` are therefore not the whole conversation. Finding those messages reads the conversation's steps once more per statement, about 6 ms at 100 messages and 44 ms at 2,100 (Sol's measurement), beside a model call of seconds, so no index is added. A contract test checks that the reads do not grow with the conversation.

Applies to: `repos/conversation/DrizzleConversationRepository.server.ts` (`load`, `ownedBy`), `repos/conversation/conversation.repository.ts` (`load`, `history`), `repos/conversation/InMemoryConversationRepositorySpy.ts` (`load`), `repos/conversation/conversation.repository.contract.test.ts` ("DrizzleConversationRepository subrequests"), `domain/loadedConversation.readModel.ts` (`LoadedConversationReadModel`)

#### The daily request count uses the Europe/Lisbon day and survives Reverter and «Nova conversa»

A person may make `DEFAULT_DAILY_REQUESTS` (20) requests in a Lisbon calendar day unless the stage sets another number (design Q9, «Daily limit per person»). The day is passed as YYYY-MM-DD and is used only when the person has no usage row yet. A claim alone counts no request; a saved turn does. Reverter and «Nova conversa» never touch the count, as the daily limit requires.

Applies to: `infra/outgoing/drizzle/conversationTable.server.ts` (`assistantUsageTable`), `repos/conversation/conversation.repository.ts` (`SaveTurnRecord.usageDay`, `RequestClaim.usageDay`), `repos/conversation/conversation.repository.contract.test.ts`, `domain/conversation.ts` (`day`), `useCases/sendMessage/sendMessage.useCase.ts` (`DEFAULT_DAILY_REQUESTS`)

#### The model history is stored in Prumod's own format

Model messages and tool calls are stored in a provider-independent format, never as AI SDK types, and mapped per model call. A run stores each step's text and tool calls followed by one tool message per call, so a later request never sends a tool call without its result.

Applies to: `domain/conversation.ts` (`AssistantToolCall`, `AssistantModelMessage`), `infra/outgoing/assistantRuntime/assistant.runtime.ts` (`ToolDefinition`), `infra/outgoing/assistantRuntime/AiSdkAssistantRuntime.server.ts` (`storedMessages`)

#### The summary is stored with the last message it covers

A compaction's summary covers every message up to the one it is stored with (design «Model input», Compaction). There is one row per conversation, so a new compaction replaces the earlier summary. Deleting the covered message (Reverter, «Nova conversa») cascades to the row, so no summary outlives a message it covers.

Applies to: `domain/conversation.ts` (`StoredConversationSummary`), `domain/loadedConversation.readModel.ts` (`summary`), `infra/outgoing/drizzle/conversationTable.server.ts` (`conversationSummaryTable`), `repos/conversation/conversation.repository.ts` (`SaveTurnRecord.summary`), `repos/conversation/DrizzleConversationRepository.server.ts` (`saveTurn`), `repos/conversation/InMemoryConversationRepositorySpy.ts` (`summary`, `discardFrom`)

### Data changes and confirmation

#### A confirmed change is recorded `applying` before it is written, and the next request settles it

A data change in «Confirmar» is only previewed; nothing is written until the person answers (design «Confirmar?»). A confirmed change is recorded `applying`, with its planned outcome and the old and new values read just before the write, then written, then its outcome replaces the record. That first record is the request's claim check: a request that lost the conversation writes nothing. The changes are applied one at a time, each recorded before the next, so a later failure cannot leave an applied change shown as pending. A write that fails is settled at once; when even that read fails, the next request settles it and the write's own error is reported. A step already answered keeps its outcome, so a retry cannot rewrite the audit. `recordOutcome` stores the write's outcome whoever holds the conversation by then, because the write happened.

A change left `applying` is settled against the data as it is now: if the data holds the new value, the planned outcome stays and nothing is written twice; if it still holds the old value, it is written now, or refused when the caller says so or «Desligado» is on; anything else is refused, because nobody can tell what happened. A later message can be stored while an earlier change still waits for its outcome, so every message is settled, oldest first, not only the last (review E, finding 2). A new request settles them before the model reads the conversation, and before the listing and the turn block read the company, so both see what the changes did (review E, finding 3). The tools then act for the company as it is now, because another change or another person's edit may have altered it; those reads count toward the loop's budget.

A confirmation answers every pending change of the last message, once each; an answer to a step that is not pending fails the whole call, so nothing applies twice. A change left `applying` may also be named, since the page may still show it waiting. The steps and inputs are the stored ones; only the answers and the view come from the browser. The resumed run continues within the same 10 actions, with no new turn input and no compaction. Its reply is stored even when the model is unavailable, because the confirmed changes are already applied. Preparing a confirmed step reads the data whatever the mode, and takes no slot, because the pending step already holds one.

Applies to: `domain/conversation.ts` (`StepConfirmation`), `useCases/confirmedChanges.ts` (`ConfirmedChanges`, `write`, `settle`, `settledConversation`, `useCurrentCompany`), `useCases/confirmChanges/confirmChanges.useCase.ts` (`ConfirmChangesUseCase`, `answerStep`), `useCases/sendMessage/sendMessage.useCase.ts` (`execute`), `useCases/guardedTools.ts` (`useCompany`, `prepare`), `useCases/assistantLoop.ts` (`resume`), `useCases/modelInput.ts` (`answeredChangesOf`), `repos/conversation/conversation.repository.ts` (`StepAnswer`, `SaveConfirmationRecord`, `recordAnswer`, `recordOutcome`, `saveConfirmation`), `repos/conversation/DrizzleConversationRepository.server.ts` (`confirmationColumns`), `infra/outgoing/drizzle/conversationTable.server.ts` (`assistant_step_applying_check`), `repos/conversation/assistantStepChecks.migration.test.ts`

#### `applying` is stored as `confirmed` plus a boolean column, and the check refuses NULL

`applying` is a `confirmed` row with the `applying` column set. The column was added instead of a new value of `assistant_step_confirmation_check`, because adding a value would drop and recreate that check in that release. `assistant_step_applying_check` requires `confirmation = 'confirmed'` when `applying` is set, written so that a NULL confirmation fails the check rather than passes it (review E, finding 4).

Applies to: `infra/outgoing/drizzle/conversationTable.server.ts` (`applying`, `assistant_step_applying_check`), `repos/conversation/DrizzleConversationRepository.server.ts` (`confirmationColumns`), `repos/conversation/assistantStepChecks.migration.test.ts`

#### A new request leaves earlier pending changes «Não confirmada»

When the person sends a new request, every data change of their earlier messages that still waits for an answer becomes «Não confirmada». This runs before the turn's own steps are inserted, so none of them is touched. The model reads each answered or unanswered change as Prumod's account of it, the same text when the answers continue a request and when a later turn reads them back. Only a request that goes on after the answers is told to continue; otherwise the answers block closes and the next request follows. A summarised exchange is always followed by later requests, so a change still pending in it was left unanswered.

Applies to: `repos/conversation/conversation.repository.ts` (`saveTurn`), `repos/conversation/DrizzleConversationRepository.server.ts` (`saveTurn`), `repos/conversation/InMemoryConversationRepositorySpy.ts` (`saveTurn`), `useCases/modelInput.ts` (`answersMessage`, `answeredChangesOf`, `renderExchange`)

#### A stored change is compared by canonical JSON

`sameChanges` compares the changes' fields and values as JSON with each object's keys in order, because a value read back from `jsonb` comes with its keys in Postgres's own order.

Applies to: `useCases/confirmedChanges.ts` (`canonicalJson`)

#### The person's mode decides data changes, and only the person sets it

«Confirmar» asks the person before a data change; «Desligado» never changes data (PRD story 45). Actions on what the page shows are not affected. A person who never chose has «Confirmar»: no row means «Confirmar» (design «Data model»). The preference is one row per person, keyed by the user, naming the company it was chosen in; a choice in another company replaces it. The assistant has no action that changes the mode.

Applies to: `domain/assistantMode.ts` (`assistantModeSchema`), `infra/outgoing/drizzle/assistantPreferenceTable.server.ts` (`assistantPreferenceTable`), `repos/assistantPreference/InMemoryAssistantPreferenceRepositorySpy.ts`, `useCases/setAssistantMode/setAssistantMode.useCase.ts` (`SetAssistantModeUseCase`)

#### A refused action names what the person can do about it

A data change refused under «Desligado» says where the person turns data changes on again, «Opções» (decision #280-2). A confirmation's resumed run allows only reads and data changes; its refusal of another action names the confirmation, not the mode, because comments and citations are allowed in every mode (#279 review, finding 10).

Applies to: `useCases/guardedTools.ts` (`DATA_CHANGES_OFF_EFFECT`, `notAllowedHereEffect`), `useCases/guardedTools.test.ts`

### Assistant loop and limits

#### At most 10 actions per message, counted before any call awaits

GuardedTools is the one boundary through which the assistant calls catalogue actions (design «Assistant loop», «Action catalogue»). Every call takes a slot synchronously before it awaits, so parallel calls in one model step cannot pass the ceiling together. Refused calls take a slot too: a call a guard refused before it reached its action (a limit, an unknown action, input it could not read) is recorded with `refusedByGuard` and ran nothing. A confirmation resumes within the slots its message already took, and counts as actions those that reached their action. The framework's `maxSteps` is a second net: the actions left, plus one refusal, plus one final text step.

Applies to: `useCases/guardedTools.ts` (`GuardedTools`, `slots`, `earlierSteps`, `actionsRun`), `useCases/assistantLoop.ts` (`runModel`), `domain/conversation.ts` (`RecordedStep.refusedByGuard`), `infra/outgoing/drizzle/conversationTable.server.ts` (`refusedByGuard`)

#### Every request counts its subrequests against the Worker's limit of 50

Cloudflare Workers Free allows 50 subrequests per invocation, and every database query and model call is one. GuardedTools counts them: every call pays for the model call that follows it, including a refusal, and a call that runs pays for the queries its catalogue entry declares (2 unless it says otherwise). A call that would leave less than `SUBREQUEST_RESERVE` (3) is refused as a step, so the final model call, the write that stores the turn or ends the claim, and the alert event still fit (design «Assistant loop», Limits). The loop counts what it spends outside tool calls: the summarising call and its retry (2), which do not count among the 10 actions. `subrequestsBeforeLoop` counts the sign-in (session, refresh, access, company: 4 at most), the claim, `load`, the mode, the listing (2, plus 1 for chosen entidades the lotes do not hold) and the first model call with its retry. The reads that render attached context items are counted by the turn plan: 1 for the unsent read, then 2 more to render what is attached; a comment message makes 2.

Applies to: `useCases/guardedTools.ts` (`SUBREQUEST_LIMIT`, `SUBREQUEST_RESERVE`, `QUERIES_PER_TOOL_CALL`, `admit`), `useCases/assistantLoop.ts` (`SUMMARIZE_SUBREQUESTS`), `useCases/requestView.ts` (`subrequestsBeforeLoop`), `useCases/sendMessage/sendMessage.useCase.ts` (`planTurn`), `infra/outgoing/assistantRuntime/assistant.runtime.ts` (`summarize`)

#### A data change waiting for the person ends the run

Once a data change waits for the person's answer, the run stops; the confirmation continues the request (design «Assistant loop», «Confirmar?»).

Applies to: `infra/outgoing/assistantRuntime/assistant.runtime.ts` (`hasPendingConfirmation`), `infra/outgoing/assistantRuntime/AiSdkAssistantRuntime.server.ts` (`run`), `useCases/guardedTools.ts` (`call`)

#### A tool result is capped at 12,000 characters

A serialised tool result longer than `MAX_TOOL_RESULT_CHARS` is cut (design «Model input»). JSON escaping can lengthen the partial text, so it is shortened until the whole result fits.

Applies to: `useCases/guardedTools.ts` (`MAX_TOOL_RESULT_CHARS`)

### Model input

#### Older conversation is compacted into a summary that is the only carrier of what it covers

When the input `build` would send passes the history limit, one tool-less `summarize` call summarises all but the last four exchanges, and the answering call gets the summary, those four exchanges as they were, and the current turn. The decision is made on what the model would carry. The comments and citations sent with a turn are text sent to the model like any other, so the summarising call reads them and the summary is their only carrier afterwards; the conversation can then never outgrow the model's window, however many turns carried a large block (owner's decision 2026-12-09, risk gate 3 blocker 1). The conversation to summarise never enters the summarising instructions: it goes as quoted data in the one user message, so no message text can change what the model is told. A step's input enters that data only by its first 500 characters, since it is model output. Tokens are estimated at 3 characters per token, conservative for Portuguese text and JSON, as there is no tokenizer. When the summarising call fails or writes no text, the request stops before the model answers and stores nothing. The test that bounds a long conversation sends blocks of a sixth of the limit, so the four kept exchanges still fit under it.

Applies to: `useCases/modelInput.ts` (`ModelInput`, `planCompaction`, `summaryMessages`, `SUMMARY_INSTRUCTIONS`, `MAX_STEP_INPUT_CHARS`, `estimateTokens`, `ModelTurnInput.sentContext`), `useCases/modelInput.test.ts` ("compaction of sent comments and citations"), `useCases/assistantLoop.ts` (`AssistantLoop`, `compact`)

#### Text from a person or a concurso cannot pass for the turn input's layout

Requests, comments, citations, títulos and names are data, not instructions to the model (risk gate 3, should-fix 3). Every marker of the turn input's layout is a run of three or more dashes, except the request label, so such text has dash runs turned into one dash and the request label rewritten; a turn block value has its line breaks turned into spaces. The text still reads the same to a person. `sentContextOf` reads each part of a stored turn input at the position the layout's fixed order gives it, so a marker inside text cannot move the search. In the summarising transcript every line of the sent context is marked, so a line that reads like a label ([Pedido], [Resposta], [Decisão]) cannot pass for one. A typical test counts each marker in a turn input (design «Model input», Sent comments and citations).

Applies to: `useCases/modelInput.ts` (`quoted`, `neutralised`, `inline`, `renderExchange`, `sentContextOf`, `currentTurn`), `useCases/modelInput.test.ts` (`LAYOUT_MARKERS`, "the instruction on untrusted text")

#### The model reads names and ids chosen for it, and is told not to repeat context

The view reaches the model by the names a person reads (places, entidades, categorias), never by their ids (spec review B LOW 9); a chosen place or entidade the listing does not know drops out, as it does from the listing. Two concursos can share a title, so a lote inside the radius carries its id in the sent context, the one the lote actions take (spec review B LOW 8). The instructions tell the model not to repeat a comment's text or a citation's excerpt in its reply, because the person already sees the item on the page (#279 re-check).

Applies to: `useCases/modelInput.ts` (`namedView`), `useCases/sentContext.ts` (`targetText`), `useCases/sentContext.test.ts`, `useCases/modelInput.test.ts`

#### One list of what the assistant can do, in three places

The sentence for a request the assistant cannot serve lists what it can do (PRD #337, rule 10). The same list is in `WHAT_THE_ASSISTANT_CAN_DO`, the model's instructions and the scripted runtime's reply (spec review A MED 2), and it names every action its tools take, `comment` and `cite` among them.

Applies to: `domain/assistantCapabilities.ts` (`WHAT_THE_ASSISTANT_CAN_DO`), `infra/outgoing/assistantRuntime/ScriptedAssistantRuntime.ts` (`UNKNOWN_REQUEST_REPLY`), `useCases/modelInput.test.ts` ("rule 10 of the instructions")

#### The cached prefix of tools and instructions stays byte-stable

The tools and instructions form a cached prefix that does not change with the view; the per-turn facts go in the turn block. The provider's cache breakpoint goes on the instructions (with the tools before them) and on the last message of the request. Once a limit refused a call, the final step writes the reply with the same tools declared and none allowed, because the history holds tool calls and the cached prefix stays the same. `fingerprint` renders the prefix and the turn block's shape for evaluation hashing (design A8).

Applies to: `useCases/modelInput.ts` (`ModelInput`, `fingerprint`), `infra/outgoing/assistantRuntime/AiSdkAssistantRuntime.server.ts` (`AiSdkModelSettings.cacheBreakpoint`, `instructions`, `messages`, `run`)

### Model runtime

#### A failed model call is retried once, and only before any tool has run

A restart replays the whole multi-step call on the same tools, so it happens only while no tool call has reached GuardedTools; a mid-loop error never doubles the steps or the subrequests. The AI SDK's own retries are off (`maxRetries: 0`), so `withOneRetry` is the one retry. 429, 529 and 5xx are transient; with no status, the AI SDK's own flag decides (a lost connection). `workers-ai-provider` turns a Workers AI binding's internal code into an HTTP status, so capacity (3040) reaches the runtime as 429 and gets the retry.

Applies to: `infra/outgoing/assistantRuntime/AiSdkAssistantRuntime.server.ts` (`AiSdkAssistantRuntime`, `run`, `withOneRetry`), `infra/outgoing/assistantRuntime/providerUnavailability.ts` (`isTransient`), `infra/outgoing/assistantRuntime/AiSdkAssistantRuntime.server.test.ts`

#### Only a recorded response or a structured field classifies a provider failure

The error's text never decides why a model call failed; only a recorded response or a structured field (the HTTP status, the provider's error code) does, and any other failure is «não está disponível agora» (design «Model input», Configuration). Neither Anthropic's workspace spend limit nor Workers AI's daily neuron limit documents its body (spikes 268-8, 268-9), so each recognised response is added from a real response, with who recorded it, where and when, and text of the body that no other refusal of that status holds; never from documentation or memory, and with the same body in `apps/web/tests/support/controlledModelResponses.ts` (#268 production checkpoint, decision #268-2). No response is recorded yet, and none confirms the code 3036; once one is, its structured fields are checked. Workers AI's daily free allocation is read from the code 3036 that `workers-ai-provider` attaches as `data.workersAIErrorCode`. The person reads one sentence per reason (PRD story 48); the spend limit lifts on the 1st of the month.

Applies to: `infra/outgoing/assistantRuntime/providerUnavailability.ts` (`RecordedUnavailableResponse`, `RECORDED_UNAVAILABLE_RESPONSES`, `WORKERS_AI_DAILY_LIMIT_CODE`, `isWorkersAiDailyLimit`, `classifyProviderError`, `unavailableReply`), `domain/assistantUnavailable.ts` (`ASSISTANT_UNAVAILABLE_NOW`)

#### A tool that throws stops the run before the model reads anything about it

An unexpected tool failure, such as the database, is never shown to the model or the person. The tool returns a placeholder, the run stops before the next step, and the error that ends the run is named `ToolCallFailed` for the failure log.

Applies to: `infra/outgoing/assistantRuntime/AiSdkAssistantRuntime.server.ts` (`TOOL_FAILED_RESULT`, `ToolCallFailed`, `run`)

#### A call the AI SDK rejects is refused by GuardedTools as a step

A call the AI SDK rejects (an unknown tool, unreadable input) is refused by GuardedTools in `repairToolCall`, before any call of the step runs, and counts against the same limits as a call. Its refusal replaces the AI SDK's error text in the messages. The AI SDK keeps a rejected call's input as the model's raw JSON text, so it is parsed back. Only the AI SDK's error results are replaced: a result that ran keeps its output, even when a provider reuses its tool call id in a later turn.

Applies to: `infra/outgoing/assistantRuntime/AiSdkAssistantRuntime.server.ts` (`REJECTED_CALL_RESULT`, `parsedInput`, `withRefusals`, `run`), `infra/outgoing/assistantRuntime/assistant.runtime.ts` (`ToolExecutor.reject`), `useCases/guardedTools.ts` (`reject`)

#### Output caps leave room for reasoning, and the summary's cap fits 300 words

A model call may write 4,096 tokens: a concise reply or a few tool calls, with room for reasoning tokens. The summary is at most 300 words, about 600 tokens in Portuguese, so the summarising call gets 1,024.

Applies to: `infra/outgoing/assistantRuntime/AiSdkAssistantRuntime.server.ts` (`MAX_OUTPUT_TOKENS`, `SUMMARY_MAX_OUTPUT_TOKENS`)

#### The scripted runtime mirrors the real one's behaviour for tests, local runs and the demo

`ScriptedAssistantRuntime` runs real GuardedTools calls without a live model (design «Assistant loop»; [demo scripted runtime](../decisions/2026-12-16-demo-scripted-runtime.md)). It detects a resumed request by the answer markers that `ModelInput.resume` writes, which it repeats, and only in the message that ends with them: an earlier block in a merged message is an account of past changes. «Os prazos mais urgentes» clears the filters first, because the person's filters would leave out lotes the search found, and `selectLotes` selects only listed lotes. Its most urgent prazos are never ones the anúncio leaves unknown, which the search lists last. It runs its calls one after the other, so the steps keep the order of the request.

Applies to: `infra/outgoing/assistantRuntime/ScriptedAssistantRuntime.ts` (`ScriptedAssistantRuntime`, `ANSWERS_START`, `answersOf`, `planFor`, `formatUrgentReply`)

### Privacy, monitoring and HTTP

#### Logs and alerts carry no content and no person

Every log line of the assistant is content-free: a model call logs token counts only; a tool or provider failure logs the tool, the status, the error class and the reason, never the message, the prompt or the reply, which may hold internal details or personal data. Alerts are content-free events that PostHog in the EU turns into an e-mail to the owner (design «Production monitoring», «A person's privacy»): the body holds only the project token and the event name, under one server distinct id so that no event names a person, and a test refuses any other key. Every alert is also a log line; with no project token (every stage but production) the log line is all it does. A failed tool is reported once, by its own line, and never as a provider failure. A person closing the page is not a failure. A failure to send is logged and never fails the request that raised it. The daily free allocation raises no alert.

Applies to: `domain/assistantAlert.ts` (`AssistantAlert`, `AlertClient`), `infra/outgoing/alerts/PostHogAlertClient.server.ts` (`SERVER_DISTINCT_ID`, `alertEventBody`, `PostHogAlertClient`), `infra/outgoing/alerts/PostHogAlertClient.server.test.ts`, `infra/outgoing/assistantRuntime/AiSdkAssistantRuntime.server.ts` (`logModelCall`, `withOneRetry`), `useCases/sendMessage/sendMessage.useCase.ts` (`ALERT_FOR`, `runTurn`)

#### The assistant origin is called with a signed assertion and never leaks its secrets

The Worker reads a conversation's header from the assistant origin on the owner's PC (design «Assistant origin»). Each request carries the Cloudflare Access service token and an Ed25519 assertion that the listener in `apps/assistant` verifies (`verifyAssertion`): `base64url(claims JSON).base64url(signature over those bytes)`, with exactly six claims, the body digest (SHA-256 hex, of zero bytes for a GET) and an expiry in UNIX seconds. It uses only Web Crypto, which the Worker has. An assertion lives 60 seconds; the listener refuses one at or past its expiry. A redirect is not followed, so a redirect such as the Access login never carries the service token elsewhere. The origin judges the session, the approved access and the conversation's ownership, so the person's session id travels with the read, and the use case reads nothing else. The conversation id becomes a path segment, so it must have a UUID's shape; `guid` accepts any version.

A 401 and a 404 are the origin's own refusals and pass through as they came; the origin never says which check refused a 401, so neither does Prumod, and another person's conversation reads as missing. The network failing, any other status, or a 200 that is not a header is `OriginUnavailable`, and a stage with no origin configured (local, test, or a deploy without its secrets) is `OriginNotConfigured`; both are 503. A refusal sets its HTTP status and returns its typed body, so the page's query resolves and does not retry. No refusal, log line or error carries the key, the Access secret or the assertion, even when a transport error quotes the request it failed on; a log line names only the kind of failure and the status. A key that cannot sign is a configuration error, which throws without quoting the key.

Applies to: `domain/assistantOrigin.ts` (`AssistantOrigin`), `domain/exceptions/originUnauthorized.exception.ts`, `domain/exceptions/originUnavailable.exception.ts`, `domain/exceptions/originConversationNotFound.exception.ts`, `domain/exceptions/originNotConfigured.exception.ts`, `infra/outgoing/assistantOrigin/originAssertion.ts` (`OriginAssertionClaims`, `importSigningKey`), `infra/outgoing/assistantOrigin/originRequest.ts` (`ASSERTION_SECONDS`, `conversationRequest`), `infra/outgoing/assistantOrigin/AssistantOriginClient.server.ts` (`AssistantOriginClient`), `infra/outgoing/assistantOrigin/AssistantOriginClient.server.test.ts`, `infra/incoming/http/refusalStatus.ts` (`readOriginConversationStatusOf`), `useCases/readOriginConversation/readOriginConversation.schema.ts`, `useCases/readOriginConversation/readOriginConversation.useCase.ts` (`OriginReadContext`, `ReadOriginConversationUseCase`), `useCases/readOriginConversation/readOriginConversation.controller.ts`

#### Refusals map to HTTP statuses the page acts on

A daily limit is 429, a conversation too large for the model 413, and an unavailable assistant 503. A request the person closed before the assistant answered is 499: the client is gone, so it is not a server error. A comment sent with a message is refused with the status its comment would have. A failed confirmation, a refused Reverter (a stale page, or a message a reply deleted) and a refused «Nova conversa» (a send or confirmation holds the conversation) are conflicts after which the page reads the conversation again (design «Assistant loop», A30). An error answer is `{ error }` with the sentence the person reads, and `Cache-Control: no-store`, because it is one person's answer.

Applies to: `infra/incoming/http/refusalStatus.ts` (`sendMessageStatusOf`, `confirmChangesStatusOf`, `revertStatusOf`, `newConversationStatusOf`), `infra/incoming/http/httpError.ts` (`httpError`), `useCases/revert/revert.useCase.ts` (`RevertUseCase`)

#### The server decides what a send carries, whatever the browser sends

A request attaches only the unsent items the person sees in the panel, at most 100 (#279), and the server keeps only those still unsent and the person's. A comment sent on its own («Enviar ao assistente») carries only its own comment. A body with a `comment` key is parsed as a comment send and anything else as a request, each with its own schema, so a refusal carries the message of the one the person sent rather than a union's «Invalid input». A body that is not an object is refused as a request with a sentence (400), never thrown (500). Reverter's position must be a Postgres integer, and a body with a key the schema does not name is refused, not stripped (#281). A shared guest can ask one standalone question without claiming, reading or saving any conversation; the demo's POST is a read, but it must still come from the same origin as an ordinary send.

Applies to: `useCases/sendMessage/sendMessage.schema.ts` (`MAX_ATTACHED_ITEMS`, `requestSchema`, `commentSendSchema`, `parseSendMessageInput`, `isStandaloneQuestion`), `useCases/sendMessage/sendMessage.schema.test.ts`, `useCases/sendMessage/sendMessage.useCase.ts` (`SendMessageUseCase`, `answerOnce`), `useCases/sendMessage/sendMessage.controller.ts`, `useCases/revert/revert.schema.test.ts`

#### The view a request works on is the browser's word, filtered by the server

A request works on the view the browser sent, without any selection the table does not list or place outside the radius (PRD rule 2), so no view action works on one. A confirmation's steps and inputs come from the stored conversation, never from the browser; only the answers and the current view do. The view a request ends with is applied by the browser unless the person changed theirs meanwhile.

Applies to: `useCases/requestView.ts` (`requestViewOf`), `useCases/confirmChanges/confirmChanges.schema.ts` (`confirmChangesInputSchema`), `useCases/confirmChanges/confirmChanges.controller.ts`, `useCases/sendMessage/sendMessage.useCase.ts` (`SendMessageReply.view`)
