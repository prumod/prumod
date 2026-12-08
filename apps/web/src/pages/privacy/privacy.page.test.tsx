import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PrivacyPage } from "./privacy.page.js";

// Design audit A14: the privacy page names the provider that receives the assistant's requests,
// the one the composition root really uses (spec review A MED 3).
describe("the privacy page", () => {
  it("names Cloudflare Workers AI, and only it, when that provider answers", () => {
    // result verification
    const text = renderToStaticMarkup(<PrivacyPage provider="workers-ai" />);

    expect(text).toContain("Cloudflare Workers AI");
    expect(text).not.toContain("Anthropic");
    expect(text).toContain("o histórico da conversa, o perfil da empresa");
    expect(text).toContain("As conversas com o assistente ficam guardadas na base de dados");
  });

  it("names Anthropic, and only it, when that provider answers", () => {
    // result verification
    const text = renderToStaticMarkup(<PrivacyPage provider="anthropic" />);

    expect(text).toContain("Anthropic");
    expect(text).not.toContain("Workers AI");
    expect(text).toContain("o histórico da conversa, o perfil da empresa");
    expect(text).toContain("As conversas com o assistente ficam guardadas na base de dados");
  });

  it.each(["scripted", "unconfigured"] as const)(
    "names no provider when the stage's assistant is %s, and says nothing leaves the Prumod",
    (provider) => {
      // result verification
      const text = renderToStaticMarkup(<PrivacyPage provider={provider} />);

      expect(text).not.toContain("Workers AI");
      expect(text).not.toContain("Anthropic");
      expect(text).toContain("não envia");
      expect(text).toContain("As conversas com o assistente ficam guardadas na base de dados");
    },
  );
});
