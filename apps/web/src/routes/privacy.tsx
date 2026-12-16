import { createFileRoute } from "@tanstack/react-router";
import { getAssistantProvider } from "../pages/privacy/modules/assistantProvider/useCases/getAssistantProvider/getAssistantProvider.controller.js";
import { PrivacyPage } from "../pages/privacy/privacy.page.js";

export const Route = createFileRoute("/privacy")({
  head: () => ({ meta: [{ title: "Prumod | Política de privacidade" }] }),
  loader: () => getAssistantProvider(),
  component: PrivacyRoute,
});

function PrivacyRoute() {
  const { provider, demoAssistant } = Route.useLoaderData();

  return <PrivacyPage provider={provider} demoAssistant={demoAssistant} />;
}
