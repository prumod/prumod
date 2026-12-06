import { clearUnsentContext } from "../../modules/assistant/useCases/clearUnsentContext/clearUnsentContext.controller.js";
import { deleteContextItem } from "../../modules/assistant/useCases/deleteContextItem/deleteContextItem.controller.js";
import { editContextItem } from "../../modules/assistant/useCases/editContextItem/editContextItem.controller.js";
import { getContext } from "../../modules/assistant/useCases/getContext/getContext.controller.js";
import type { ContextOperations } from "./contextList.js";

/** The server functions that the context list calls. */
export const contextOperations: ContextOperations = {
  load: () => getContext(),
  remove: async (id) => {
    await deleteContextItem({ data: { id } });
  },
  clear: async () => {
    await clearUnsentContext();
  },
  edit: async (id, text) => {
    await editContextItem({ data: { id, text } });
  },
};
