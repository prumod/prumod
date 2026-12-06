import type {
  ConversationStepView,
  DataChangeView,
  StoredDataChange,
  StoredStepSummary,
} from "../domain/conversation.js";

function dataChangeViewOf({ label, from, to }: StoredDataChange): DataChangeView {
  return { label, from, to };
}

/** A stored step as the panel draws it: what it did, and each data change with its old and new value. */
export function stepViewOf(step: StoredStepSummary): ConversationStepView {
  return {
    id: step.id,
    action: step.action,
    kind: step.kind,
    outcome: step.outcome,
    reason: step.reason,
    effect: step.effect,
    confirmation: step.confirmation,
    dataChanges: (step.dataChanges ?? []).map(dataChangeViewOf),
  };
}
