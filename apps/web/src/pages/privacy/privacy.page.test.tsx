import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PrivacyPage } from "./privacy.page.js";

// Design audit A14: the privacy page names the provider that receives the assistant's requests
// before the assistant ships. When production switches to Anthropic, this test changes with it.
describe("the privacy page", () => {
  it("names who receives the assistant's requests, and that conversations are stored", () => {
    // result verification
    const text = renderToStaticMarkup(<PrivacyPage />);

    expect(text).toContain("Cloudflare Workers AI");
    expect(text).toContain("o histórico da conversa, o perfil da empresa");
    expect(text).toContain("As conversas com o assistente ficam guardadas na base de dados");
  });
});
