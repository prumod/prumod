import type { DataChange } from "../../../../../shared/actions/actions.js";
import type { StoredDataChange } from "../domain/conversation.js";

/** The data changes of a step as the conversation stores them: plain values, without the key of the value object. */
export function storedDataChangesOf(
  dataChanges: readonly DataChange[] | undefined,
): readonly StoredDataChange[] | undefined {
  return dataChanges?.map(({ value: _value, ...change }) => change);
}
