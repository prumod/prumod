import type { PersonOutputDto } from "../../shared/modules/access/useCases/listPeople/listPeople.controller.js";

// The access list's lifecycle. `requestGen` is the newest request; a response for an older one is
// dropped. `people` keeps the last good list while a refresh runs or after one fails.
export type ManageAccessLoad =
  | {
      readonly status: "loading";
      readonly requestGen: number;
      readonly people: readonly PersonOutputDto[] | null;
    }
  | {
      readonly status: "ready";
      readonly requestGen: number;
      readonly people: readonly PersonOutputDto[];
    }
  | {
      readonly status: "error";
      readonly requestGen: number;
      readonly people: readonly PersonOutputDto[] | null;
    };

// The last approve/revoke. Kept apart from the list so the refresh that follows a failed change
// does not hide the failure.
export type ManageAccessChange = "idle" | "pending" | "failed";

export type ManageAccessState = {
  readonly load: ManageAccessLoad;
  readonly change: ManageAccessChange;
};

export type ManageAccessAction =
  | { readonly type: "loadStarted"; readonly requestGen: number }
  | {
      readonly type: "loadSucceeded";
      readonly requestGen: number;
      readonly people: readonly PersonOutputDto[];
    }
  | { readonly type: "loadFailed"; readonly requestGen: number }
  | { readonly type: "changeStarted" }
  | { readonly type: "changeSucceeded" }
  | { readonly type: "changeFailed" };

export const initialManageAccessState: ManageAccessState = {
  load: { status: "loading", requestGen: 0, people: null },
  change: "idle",
};

export function manageAccessReducer(
  state: ManageAccessState,
  action: ManageAccessAction,
): ManageAccessState {
  switch (action.type) {
    case "loadStarted":
      return {
        ...state,
        load: { status: "loading", requestGen: action.requestGen, people: state.load.people },
      };
    case "loadSucceeded":
      if (action.requestGen !== state.load.requestGen) return state;

      return {
        ...state,
        load: { status: "ready", requestGen: action.requestGen, people: action.people },
      };
    case "loadFailed":
      if (action.requestGen !== state.load.requestGen) return state;

      return {
        ...state,
        load: { status: "error", requestGen: action.requestGen, people: state.load.people },
      };
    case "changeStarted":
      return { ...state, change: "pending" };
    case "changeSucceeded":
      return { ...state, change: "idle" };
    case "changeFailed":
      return { ...state, change: "failed" };
  }
}

/** The alert to show, if any. */
export function manageAccessMessage(state: ManageAccessState): string | null {
  const changeFailed = state.change === "failed";
  const loadFailed = state.load.status === "error";

  if (changeFailed && loadFailed)
    return "Não foi possível alterar o acesso nem carregar a lista atualizada.";

  if (loadFailed) return "Não foi possível carregar os acessos.";

  if (changeFailed) return "Não foi possível alterar o acesso.";

  return null;
}
