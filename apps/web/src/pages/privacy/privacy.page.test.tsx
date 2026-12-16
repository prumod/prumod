import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PrivacyPage } from "./privacy.page.js";

// Design audit A14: the privacy page names the provider that receives the assistant's requests,
// the one the composition root really uses (spec review A MED 3).
describe("the privacy page", () => {
  it("names Cloudflare Workers AI, and only it, when that provider answers", () => {
    // result verification
    const text = renderToStaticMarkup(<PrivacyPage demoAssistant={false} provider="workers-ai" />);

    expect(text).toContain("Cloudflare Workers AI");
    expect(text).not.toContain("Anthropic");
    expect(text).toContain(
      "o histórico da conversa (nas conversas longas, as partes mais antigas, com os comentários e as citações que a pessoa enviou nelas, vão também ao mesmo serviço para escrever um resumo, e as respostas seguintes usam esse resumo em vez delas), o perfil da empresa",
    );
    expect(text).toContain("As conversas com o assistente ficam guardadas na base de dados");
  });

  it("names Anthropic, and only it, when that provider answers", () => {
    // result verification
    const text = renderToStaticMarkup(<PrivacyPage demoAssistant={false} provider="anthropic" />);

    expect(text).toContain("Anthropic");
    expect(text).not.toContain("Workers AI");
    expect(text).toContain(
      "o histórico da conversa (nas conversas longas, as partes mais antigas, com os comentários e as citações que a pessoa enviou nelas, vão também ao mesmo serviço para escrever um resumo, e as respostas seguintes usam esse resumo em vez delas), o perfil da empresa",
    );
    expect(text).toContain("As conversas com o assistente ficam guardadas na base de dados");
  });

  it.each(["scripted", "unconfigured"] as const)(
    "names no provider when the stage's assistant is %s, and says nothing leaves the Prumod",
    (provider) => {
      // result verification
      const text = renderToStaticMarkup(<PrivacyPage demoAssistant={false} provider={provider} />);

      expect(text).not.toContain("Workers AI");
      expect(text).not.toContain("Anthropic");
      expect(text).toContain("não envia");
      expect(text).toContain("As conversas com o assistente ficam guardadas na base de dados");
    },
  );

  // Risk gate 3, should-fix 8: what the person attaches to a request goes to the provider too.
  it.each(["workers-ai", "anthropic", "anthropic-compatible"] as const)(
    "names the sent comments, citation notes and excerpts as inputs sent to the provider (%s)",
    (provider) => {
      const text = renderToStaticMarkup(<PrivacyPage demoAssistant={false} provider={provider} />);

      // result verification
      expect(text).toContain("os comentários");
      expect(text).toContain("as notas e os excertos das citações");
      expect(text).toContain("que a pessoa envia com o pedido");
    },
  );

  it("names a configured Anthropic-compatible service generically, with no address", () => {
    // result verification
    const text = renderToStaticMarkup(
      <PrivacyPage demoAssistant={false} provider="anthropic-compatible" />,
    );

    expect(text).toContain("serviço compatível com a API da Anthropic");
    expect(text).toContain("configurado para este ambiente");
    expect(text).not.toContain("http");
    expect(text).not.toContain("Workers AI");
  });
});

it("explains that demo uses independent requests without saving conversations", () => {
  // result verification
  const text = renderToStaticMarkup(<PrivacyPage demoAssistant provider="scripted" />);

  expect(text).toContain("não guarda a conversa na base de dados");
  expect(text).toContain("sem enviar a mensagem a um fornecedor de IA");
  expect(text).not.toContain("ficam guardadas");
});
