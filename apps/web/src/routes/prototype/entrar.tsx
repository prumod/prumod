import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { signInAsGuest } from "../../shared/modules/access/useCases/signInAsGuest/signInAsGuest.controller.js";

export const Route = createFileRoute("/prototype/entrar")({ component: Entrar });

function Entrar() {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    signInAsGuest({ data: { role: "user" } }).then(
      () => window.location.replace("/?ui=novo"),
      () => setFailed(true),
    );
  }, []);

  return <p>{failed ? "Não foi possível entrar." : "A entrar como convidado…"}</p>;
}
