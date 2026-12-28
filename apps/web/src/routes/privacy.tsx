import { createFileRoute } from "@tanstack/react-router";
import { getAssistantProvider } from "../pages/privacy/modules/assistantProvider/useCases/getAssistantProvider/getAssistantProvider.controller.js";
import { PrivacyPage } from "../pages/privacy/privacy.page.js";
import { publicPageHead } from "../seo.js";

export const Route = createFileRoute("/privacy")({
  head: () =>
    publicPageHead({
      title: "Prumod | Política de privacidade",
      description: "Saiba como o Prumod trata os seus dados pessoais e técnicos.",
      path: "/privacy",
    }),
  loader: () => getAssistantProvider(),
  component: PrivacyRoute,
});

function PrivacyRoute() {
  const { provider, demoAssistant } = Route.useLoaderData();

  return <PrivacyPage provider={provider} demoAssistant={demoAssistant} />;
}
