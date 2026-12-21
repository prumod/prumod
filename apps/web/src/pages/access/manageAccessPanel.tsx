import { useEffect, useReducer, useRef } from "react";
import type { PersonOutputDto } from "../../shared/modules/access/useCases/listPeople/listPeople.controller.js";
import { box, primaryButton, secondaryButton } from "./accessStyles.js";
import {
  initialManageAccessState,
  manageAccessMessage,
  manageAccessReducer,
} from "./manageAccess.js";

const statusLabels = { pending: "pendente", approved: "aprovado", revoked: "revogado" } as const;

// Mirrors the controller's input enum; pages may import only controllers (lint:boundaries).
type AccessAction = "approve" | "revoke";

type ListPeople = () => Promise<readonly PersonOutputDto[]>;

type ChangeAccess = (input: {
  data: { userId: string; action: AccessAction };
}) => Promise<{ readonly userId: string; readonly status: PersonOutputDto["status"] }>;

export function ManageAccess({
  currentUserId,
  readOnly,
  listPeopleFn,
  changeAccessFn,
}: {
  currentUserId: string;
  readOnly: boolean | undefined;
  listPeopleFn: ListPeople;
  changeAccessFn: ChangeAccess;
}) {
  const [state, dispatch] = useReducer(manageAccessReducer, initialManageAccessState);
  const requestGen = useRef(0);
  const changeInFlight = useRef(false);
  // React ignores a dispatch after unmount; this ref only stops the refresh a late change starts.
  const mounted = useRef(true);

  async function load() {
    const currentRequestGen = ++requestGen.current;
    dispatch({ type: "loadStarted", requestGen: currentRequestGen });

    try {
      const people = await listPeopleFn();

      dispatch({ type: "loadSucceeded", requestGen: currentRequestGen, people });
    } catch {
      dispatch({ type: "loadFailed", requestGen: currentRequestGen });
    }
  }

  useEffect(() => {
    mounted.current = true;
    void load();

    return () => {
      mounted.current = false;
    };
  }, []);

  async function change(userId: string, action: AccessAction) {
    if (changeInFlight.current) return;

    changeInFlight.current = true;
    dispatch({ type: "changeStarted" });

    try {
      await changeAccessFn({ data: { userId, action } });

      dispatch({ type: "changeSucceeded" });
    } catch {
      dispatch({ type: "changeFailed" });
    } finally {
      changeInFlight.current = false;

      // Refresh either way: a refused change (409) means the list on screen is stale.
      if (mounted.current) void load();
    }
  }

  const message = manageAccessMessage(state);

  return (
    <section className={box} aria-labelledby="manage-access-title">
      <h2 id="manage-access-title">Gerir acessos</h2>
      {message ? <p role="alert">{message}</p> : null}
      {state.load.people === null ? null : (
        <table>
          <thead>
            <tr>
              <th scope="col">Nome</th>
              <th scope="col">E-mail</th>
              <th scope="col">Estado</th>
              <th scope="col">Ação</th>
            </tr>
          </thead>
          <tbody>
            {state.load.people.map((person) => {
              const isSelf = person.userId === currentUserId;

              return (
                <tr key={person.userId}>
                  <td>{person.name}</td>
                  <td>{person.email}</td>
                  <td>{statusLabels[person.status]}</td>
                  <td>
                    {isSelf || readOnly !== false ? null : (
                      <>
                        {person.status === "approved" ? null : (
                          <button
                            type="button"
                            className={primaryButton}
                            disabled={state.change === "pending"}
                            onClick={() => void change(person.userId, "approve")}
                          >
                            Aprovar
                          </button>
                        )}
                        {person.status === "revoked" ? null : (
                          <button
                            type="button"
                            className={secondaryButton}
                            disabled={state.change === "pending"}
                            onClick={() => void change(person.userId, "revoke")}
                          >
                            Revogar
                          </button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
