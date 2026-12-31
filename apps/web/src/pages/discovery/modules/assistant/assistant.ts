export type {
  AssistantRunRequest,
  AssistantRunOutput,
  AssistantRuntime,
  AssistantSummarizeRequest,
  AssistantSummarizeOutput,
  AssistantUnavailableReason,
  ToolDefinition,
  ToolExecutor,
} from "./infra/outgoing/assistantRuntime/assistant.runtime.js";

export type {
  AssistantOrigin,
  OriginConversationHeader,
  OriginConversationRead,
  OriginRefusal,
} from "./domain/assistantOrigin.js";

export { OriginConversationNotFound } from "./domain/exceptions/originConversationNotFound.exception.js";

export { OriginNotConfigured } from "./domain/exceptions/originNotConfigured.exception.js";

export { OriginUnauthorized } from "./domain/exceptions/originUnauthorized.exception.js";

export { OriginUnavailable } from "./domain/exceptions/originUnavailable.exception.js";

export { UnconfiguredAssistantOrigin } from "./infra/outgoing/assistantOrigin/UnconfiguredAssistantOrigin.js";

export {
  ReadOriginConversationUseCase,
  type OriginReadContext,
  type ReadOriginConversationException,
} from "./useCases/readOriginConversation/readOriginConversation.useCase.js";

export type {
  ConversationRepository,
  RecordAnswerRecord,
  SaveConfirmationRecord,
  StepAnswer,
  SaveTurnRecord,
} from "./repos/conversation/conversation.repository.js";

export type { AssistantPreferenceRepository } from "./repos/assistantPreference/assistantPreference.repository.js";

export { InMemoryAssistantPreferenceRepositorySpy } from "./repos/assistantPreference/InMemoryAssistantPreferenceRepositorySpy.js";

export {
  assistantModeLabels,
  assistantModeSchema,
  DEFAULT_ASSISTANT_MODE,
  type AssistantMode,
} from "./domain/assistantMode.js";

export type {
  AssistantModelMessage,
  AssistantRunOutcome,
  AssistantToolCall,
  ConversationMessageView,
  ConversationStepView,
  ConversationUsage,
  ConversationView,
  DataChangeView,
  RecordedStep,
  StepConfirmation,
  StoredAssistantRun,
  StoredAssistantStep,
  StoredConversationMessage,
  StoredConversationSummary,
  StoredDataChange,
} from "./domain/conversation.js";

export type { ConversationHistoryReadModel } from "./domain/conversationHistory.readModel.js";

export type { LoadedConversationReadModel } from "./domain/loadedConversation.readModel.js";

export { ConversationPositionConflict } from "./domain/exceptions/conversationPositionConflict.exception.js";

export { InvalidContextText } from "./domain/exceptions/invalidContextText.exception.js";

export {
  ContextItem,
  MAX_CONTEXT_TEXT_LENGTH,
  type ContextAuthor,
  type ContextContent,
  type ContextTargets,
} from "./domain/ContextItem.entity.js";

export {
  CITABLE_FIELDS,
  CitationSource,
  InvalidCitationTarget,
  citableFieldLabels,
  type CitableField,
} from "./domain/CitationSource.value.js";

export {
  Citation,
  INVALID_EXCERPT_MESSAGE,
  InvalidCitationExcerpt,
  MAX_EXCERPT_LENGTH,
  isValidExcerpt,
} from "./domain/Citation.value.js";

export { ContextItemNotFound } from "./domain/exceptions/contextItemNotFound.exception.js";

export { ContextItemSent } from "./domain/exceptions/contextItemSent.exception.js";

export { ExcerptNotInField } from "./domain/exceptions/excerptNotInField.exception.js";

export type {
  CitationItemView,
  CommentItemView,
  ContextItemView,
  ContextTargetView,
  ContextView,
} from "./domain/contextView.js";

export { citeInputSchema, type CiteInputDto } from "./useCases/cite/cite.schema.js";

export {
  CitationOutsideRadius,
  CitationTargetNotFound,
  CiteUseCase,
  type CiteException,
} from "./useCases/cite/cite.useCase.js";

export type { ContextItemRepository } from "./repos/contextItem/contextItem.repository.js";

export { InMemoryContextItemRepositorySpy } from "./repos/contextItem/InMemoryContextItemRepositorySpy.js";

export { RequestContextItems } from "./useCases/requestContextItems.js";

export { COMMENT_REQUEST_LINE, renderSentContext } from "./useCases/sentContext.js";

export { subrequestsBeforeLoop } from "./useCases/requestView.js";

export { contextItemRefusalResponse } from "./infra/incoming/http/contextItemResponse.js";

export {
  commentInputSchema,
  MAX_COMMENT_TARGETS,
  type CommentInputDto,
} from "./useCases/commentInput.js";

export {
  CommentTargetNotFound,
  CommentTargetOutsideRadius,
  CommentUseCase,
  type CommentException,
} from "./useCases/comment/comment.useCase.js";

export { contextActions } from "./contextActions.js";

export { GetContextUseCase } from "./useCases/getContext/getContext.useCase.js";

export {
  editContextItemInputSchema,
  type EditContextItemInputDto,
} from "./useCases/editContextItem/editContextItem.schema.js";

export { EditContextItemUseCase } from "./useCases/editContextItem/editContextItem.useCase.js";

export {
  deleteContextItemInputSchema,
  type DeleteContextItemInputDto,
} from "./useCases/deleteContextItem/deleteContextItem.schema.js";

export { DeleteContextItemUseCase } from "./useCases/deleteContextItem/deleteContextItem.useCase.js";

export { ClearUnsentContextUseCase } from "./useCases/clearUnsentContext/clearUnsentContext.useCase.js";

export {
  GuardedTools,
  SUBREQUEST_LIMIT,
  type GuardedToolsOptions,
} from "./useCases/guardedTools.js";

export {
  ModelInput,
  type BuiltModelInput,
  type CompactionPlan,
  type CompactionSummary,
  type HarnessFingerprint,
  type ModelFingerprintInput,
  type ModelTurnInput,
} from "./useCases/modelInput.js";

export {
  ChangeNotPending,
  ConfirmChangesUseCase,
  type ConfirmChangesDependencies,
  type ConfirmChangesException,
  type ConfirmChangesOutcome,
} from "./useCases/confirmChanges/confirmChanges.useCase.js";

export {
  confirmChangesInputSchema,
  type ConfirmChangesInputDto,
} from "./useCases/confirmChanges/confirmChanges.schema.js";

export { confirmChangesStatusOf } from "./infra/incoming/http/refusalStatus.js";

export { SetAssistantModeUseCase } from "./useCases/setAssistantMode/setAssistantMode.useCase.js";

export {
  setAssistantModeInputSchema,
  type SetAssistantModeInputDto,
} from "./useCases/setAssistantMode/setAssistantMode.schema.js";

export { CONFIRM_QUESTION } from "./useCases/assistantLoop.js";

export { DATA_CHANGES_OFF_EFFECT } from "./useCases/guardedTools.js";

export { GetConversationUseCase } from "./useCases/getConversation/getConversation.useCase.js";

export {
  MAX_ATTACHED_ITEMS,
  MAX_MESSAGE_LENGTH,
  parseSendMessageInput,
  TOO_MANY_ATTACHED_ITEMS,
  type SendMessageInputDto,
} from "./useCases/sendMessage/sendMessage.schema.js";

export { ASSISTANT_UNAVAILABLE_NOW } from "./domain/assistantUnavailable.js";

export {
  AssistantUnavailable,
  ConversationTooLarge,
  DEFAULT_DAILY_REQUESTS,
  DailyRequestLimitReached,
  InvalidMessageInput,
  RequestAborted,
  SendMessageUseCase,
  type SendMessageDependencies,
  type SendMessageException,
  type SendMessageReply,
  type SendMessageOutcome,
} from "./useCases/sendMessage/sendMessage.useCase.js";

export { InMemoryConversationRepositorySpy } from "./repos/conversation/InMemoryConversationRepositorySpy.js";

export type { AlertClient, AssistantAlert } from "./domain/assistantAlert.js";

export { InMemoryAlertClientSpy } from "./infra/outgoing/alerts/InMemoryAlertClientSpy.js";

export {
  SCRIPTED_SUMMARY_TEXT,
  ScriptedAssistantRuntime,
  type ScriptedRunHandler,
  type ScriptedSummarizeHandler,
} from "./infra/outgoing/assistantRuntime/ScriptedAssistantRuntime.js";

export { RevertUseCase, type RevertException } from "./useCases/revert/revert.useCase.js";

export { NewConversationUseCase } from "./useCases/newConversation/newConversation.useCase.js";

export { revertStatusOf } from "./infra/incoming/http/refusalStatus.js";
