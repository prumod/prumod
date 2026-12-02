import { createFileRoute } from "@tanstack/react-router";
import { PrivacyPage } from "../pages/privacy/privacy.page.js";

export const Route = createFileRoute("/privacy")({
  head: () => ({ meta: [{ title: "Prumod | Política de privacidade" }] }),
  component: PrivacyPage,
});
