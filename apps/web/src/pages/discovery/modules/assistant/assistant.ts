// The assistant feature's public entry, framework-free: the guard, model input, use cases,
// seams and in-memory adapters. Server-only Drizzle and AI SDK adapters live in assistant.server.ts.
export type {
  AssistantRunRequest,
  AssistantRunResult,
  AssistantRuntime,
  AssistantSummarizeRequest,
  AssistantSummarizeResult,
  AssistantUnavailableReason,
  ToolDefinition,
  ToolExecutor,
} from "./infra/outgoing/assistantRuntime/assistant.runtime.js";

export type {
  ConversationRepository,
  SaveTurnRecord,
} from "./repos/conversation/conversation.repository.js";

export {
  ConversationPositionConflictError,
  type AssistantModelMessage,
  type AssistantRunOutcome,
  type AssistantToolCall,
  type ConversationMessageView,
  type ConversationStepView,
  type ConversationUsage,
  type ConversationView,
  type RecordedStep,
  type StoredAssistantRun,
  type StoredAssistantStep,
  type StoredConversationMessage,
  type StoredConversationSummary,
} from "./domain/conversation.types.js";

export type { LoadedConversationReadModel } from "./domain/loadedConversation.readModel.js";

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
  SendMessageUseCase,
  type SendMessageDependencies,
  type SendMessageResult,
} from "./useCases/sendMessage/sendMessage.useCase.js";

export { InMemoryConversationRepositorySpy } from "./repos/conversation/InMemoryConversationRepositorySpy.js";

export {
  SCRIPTED_SUMMARY_TEXT,
  ScriptedAssistantRuntime,
  type ScriptedRunHandler,
  type ScriptedSummarizeHandler,
} from "./infra/outgoing/assistantRuntime/ScriptedAssistantRuntime.js";
