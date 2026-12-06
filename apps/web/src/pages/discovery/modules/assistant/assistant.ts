// The assistant feature's public entry, framework-free: the guard, model input, use cases,
// seams and in-memory adapters. Server-only Drizzle and AI SDK adapters live in assistant.server.ts.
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
  ConversationRepository,
  SaveTurnRecord,
} from "./repos/conversation/conversation.repository.js";

export type {
  AssistantModelMessage,
  AssistantRunOutcome,
  AssistantToolCall,
  ConversationMessageView,
  ConversationStepView,
  ConversationUsage,
  ConversationView,
  RecordedStep,
  StoredAssistantRun,
  StoredAssistantStep,
  StoredConversationMessage,
  StoredConversationSummary,
} from "./domain/conversation.js";

export type { ConversationHistoryReadModel } from "./domain/conversationHistory.readModel.js";

export type { LoadedConversationReadModel } from "./domain/loadedConversation.readModel.js";

export { ConversationPositionConflict } from "./domain/exceptions/conversationPositionConflict.exception.js";

export { GuardedTools, type GuardedToolsOptions } from "./useCases/guardedTools.js";

export {
  ModelInput,
  type BuiltModelInput,
  type CompactionPlan,
  type CompactionSummary,
  type ModelTurnInput,
} from "./useCases/modelInput.js";

export { GetConversationUseCase } from "./useCases/getConversation/getConversation.useCase.js";

export {
  MAX_MESSAGE_LENGTH,
  sendMessageInputSchema,
  type SendMessageInputDto,
} from "./useCases/sendMessage/sendMessage.schema.js";

export {
  AssistantUnavailable,
  ConversationTooLarge,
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
