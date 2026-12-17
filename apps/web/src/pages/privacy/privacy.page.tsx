import type { AssistantProvider } from "./modules/assistantProvider/assistantProvider.js";

/** What the assistant sends to its provider, in a sentence that names who receives it. */
const SENT_TO_PROVIDER =
  "o pedido escrito, os comentários e as notas e os excertos das citações que a pessoa envia com o pedido, o histórico da conversa (nas conversas longas, as partes mais antigas, com os comentários e as citações que a pessoa enviou nelas, vão também ao mesmo serviço para escrever um resumo, e as respostas seguintes usam esse resumo em vez delas), o perfil da empresa (nome, localização, raio de pesquisa e alvará) e os dados dos concursos que o assistente consulta";

function AssistantProviderParagraph({ provider }: { readonly provider: AssistantProvider }) {
  switch (provider) {
    case "workers-ai":
      return (
        <p>
          Para produzir cada resposta do assistente, o Prumod envia ao Cloudflare Workers AI, o
          serviço da Cloudflare que executa o modelo de linguagem, {SENT_TO_PROVIDER}.
        </p>
      );
    case "anthropic":
      return (
        <p>
          Para produzir cada resposta do assistente, o Prumod envia à Anthropic, a empresa que
          executa o modelo de linguagem Claude, {SENT_TO_PROVIDER}.
        </p>
      );
    case "anthropic-compatible":
      return (
        <p>
          Para produzir cada resposta do assistente, o Prumod envia a um serviço compatível com a
          API da Anthropic, configurado para este ambiente, {SENT_TO_PROVIDER}.
        </p>
      );
    case "scripted":
      return (
        <p>
          Neste ambiente de teste, o assistente responde com um modelo local do Prumod e não envia{" "}
          {SENT_TO_PROVIDER} a nenhum fornecedor externo.
        </p>
      );
    case "unconfigured":
      return (
        <p>
          Neste ambiente, o assistente não tem um fornecedor de modelo configurado: o Prumod não
          envia {SENT_TO_PROVIDER} a nenhum fornecedor.
        </p>
      );
  }
}

export function PrivacyPage({
  provider,
  demoAssistant,
}: {
  readonly provider: AssistantProvider;
  readonly demoAssistant: boolean;
}) {
  if (demoAssistant) {
    return (
      <section>
        <h1>Política de privacidade</h1>
        <h2>Sessão de convidado</h2>
        <p>
          A demonstração usa uma conta de convidado e mantém a sessão através de cookies. A empresa
          e os concursos são fictícios.
        </p>
        <h2>Assistente</h2>
        <p>
          O servidor recebe cada pedido e a vista atual dos concursos. Responde com regras
          programadas, sem enviar a mensagem a um fornecedor de IA. Evite incluir dados pessoais.
        </p>
        <p>
          O Prumod não guarda a conversa na base de dados. O histórico fica neste separador até
          iniciar uma nova conversa, sair da página ou recarregá-la.
        </p>
        <h2>Diagnóstico</h2>
        <p>
          Identificadores de pedidos e registos técnicos no Cloudflare ajudam a investigar falhas.
        </p>
      </section>
    );
  }

  return (
    <section>
      <h1>Política de privacidade</h1>
      <h2>Dados de início de sessão</h2>
      <p>
        O Prumod usa o Better Auth com o Google para iniciar sessão. Os registos de autenticação
        incluem um identificador de utilizador, o ID da conta Google, o nome, o endereço de e-mail e
        uma imagem de perfil, quando disponível.
      </p>
      <p>
        A sessão é mantida por cookies. Os registos de sessão incluem uma data de validade e podem
        incluir o endereço IP e o agente do utilizador.
      </p>
      <h2>Perfil e aprovação de acesso</h2>
      <p>
        Utilizadores aprovados podem guardar um perfil da empresa com nome, morada e raio de
        pesquisa em quilómetros.
      </p>
      <p>
        O Prumod guarda o estado de aprovação e a indicação de administrador de cada conta. O acesso
        aos dados do perfil depende do estado de aprovação; um administrador pode aprovar ou revogar
        o acesso.
      </p>
      <h2>Assistente</h2>
      <AssistantProviderParagraph provider={provider} />
      <p>
        As conversas com o assistente ficam guardadas na base de dados do Prumod, associadas à conta
        de quem as escreveu.
      </p>
      <h2>Armazenamento</h2>
      <p>
        O código guarda os registos de autenticação, sessão, aprovação, perfil e conversas com o
        assistente numa base de dados PostgreSQL através do cliente Neon HTTP. A aplicação corre num
        Cloudflare Worker e liga-se à base de dados configurada.
      </p>
      <h2>Utilização e diagnóstico</h2>
      <p>
        Na versão de produção, o Prumod usa o PostHog na União Europeia para registar a abertura do
        perfil e as tentativas e resultados de gravação. Um identificador técnico liga estes eventos
        à conta, sem enviar o nome ou a morada da empresa nos eventos.
      </p>
      <p>
        As gravações de sessão ocultam texto, campos e atributos dos elementos. O Prumod não envia
        corpos ou cabeçalhos de pedidos nem registos da consola do navegador nas gravações.
        Identificadores de pedidos e registos técnicos no Cloudflare ajudam a investigar falhas.
      </p>
    </section>
  );
}
