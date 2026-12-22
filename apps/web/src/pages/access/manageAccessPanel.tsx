import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PersonOutputDto } from "../../shared/modules/access/useCases/listPeople/listPeople.controller.js";
import { box, primaryButton, secondaryButton } from "./accessStyles.js";

const statusLabels = { pending: "pendente", approved: "aprovado", revoked: "revogado" } as const;

// Mirrors the controller's input enum; pages may import only controllers (lint:boundaries).
type AccessAction = "approve" | "revoke";

type ListPeople = () => Promise<readonly PersonOutputDto[]>;

type ChangeAccess = (input: {
  data: { userId: string; action: AccessAction };
}) => Promise<{ readonly userId: string; readonly status: PersonOutputDto["status"] }>;

const peopleQueryKey = ["listPeople"] as const;
const changeMutationKey = ["changeAccess"] as const;

/** The alert to show, if any. */
function failureMessage(changeFailed: boolean, loadFailed: boolean) {
  if (changeFailed && loadFailed)
    return "Não foi possível alterar o acesso nem carregar a lista atualizada.";

  if (loadFailed) return "Não foi possível carregar os acessos.";

  if (changeFailed) return "Não foi possível alterar o acesso.";

  return null;
}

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
  const queryClient = useQueryClient();

  const people = useQuery({
    queryKey: peopleQueryKey,
    queryFn: () => listPeopleFn(),
    retry: false,
  });

  const change = useMutation({
    mutationKey: changeMutationKey,
    mutationFn: (data: { userId: string; action: AccessAction }) => changeAccessFn({ data }),
    // Refresh either way: a refused change (409) means the list on screen is stale.
    onSettled() {
      void queryClient.invalidateQueries({ queryKey: peopleQueryKey });
    },
  });

  function startChange(userId: string, action: AccessAction) {
    // `change.isPending` is only true after a render; the cache already knows of a first click.
    if (queryClient.isMutating({ mutationKey: changeMutationKey }) > 0) return;

    change.mutate({ userId, action });
  }

  const message = failureMessage(change.isError, people.isError);

  return (
    <section className={box} aria-labelledby="manage-access-title">
      <h2 id="manage-access-title">Gerir acessos</h2>
      {message ? <p role="alert">{message}</p> : null}
      {people.data === undefined ? null : (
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
            {people.data.map((person) => {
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
                            disabled={change.isPending}
                            onClick={() => startChange(person.userId, "approve")}
                          >
                            Aprovar
                          </button>
                        )}
                        {person.status === "revoked" ? null : (
                          <button
                            type="button"
                            className={secondaryButton}
                            disabled={change.isPending}
                            onClick={() => startChange(person.userId, "revoke")}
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
