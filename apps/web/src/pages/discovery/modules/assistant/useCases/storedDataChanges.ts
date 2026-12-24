import type { DataChange } from "../../../../../shared/actions/actions.js";
import type { StoredDataChange } from "../domain/conversation.js";

export function storedDataChangesOf(
  dataChanges: readonly DataChange[] | undefined,
): readonly StoredDataChange[] | undefined {
  return dataChanges?.map(({ value: _value, ...change }) => change);
}
