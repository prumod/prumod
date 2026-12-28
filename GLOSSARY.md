# Prumod — descoberta e preparação de propostas (Now)

Vocabulário do percurso de descoberta, preparação e submissão de propostas.

## Termos definidos

**Empresa**:
A organização que usa o Prumod para descobrir concursos e preparar propostas. Não é a entidade adjudicante.
_Evitar_: cliente, organização

**Perfil da empresa**:
Os dados da empresa que a descoberta usa como referência: nome, morada, localização da empresa, alvará (as subcategorias e a classe de cada uma) e raio de pesquisa.
_Evitar_: perfil de referência da empresa, referência da empresa

**Localização da empresa**:
O ponto a partir do qual se medem as distâncias e se traça o raio de pesquisa. Tem o nome de um lugar, por exemplo «Leiria», que a descoberta mostra, e fica fixado na instalação.
_Evitar_: localização de referência
_Fonte_: [T3 [01:15:58]](docs/product/transcriptions/transcricao_3_gestao_obras.txt#L393); [How is the one company created and linked?](https://github.com/prumod/prumod/issues/197)

**Raio de pesquisa**:
A distância em linha reta a partir da localização da empresa que limita a descoberta. Não é trajeto, tempo de deslocação nem distrito.
_Evitar_: raio, zona, área de atuação
_Fonte_: [T3 [00:07:52]](docs/product/transcriptions/transcricao_3_gestao_obras.txt#L95), [T3 [01:15:53]](docs/product/transcriptions/transcricao_3_gestao_obras.txt#L391)

**Concurso**:
O procedimento, publicado em um ou mais anúncios, que põe à concorrência uma ou mais empreitadas. Na lei e nos anúncios, o termo geral é «procedimento», e o concurso público é um dos seus tipos; no Prumod, «concurso» designa qualquer procedimento publicado na 2.ª série, Parte L, do Diário da República.
_Evitar_: procedimento, obra (no sentido de concurso), oportunidade
_Fonte_: [CCP, art. 16.º, n.º 1 (tipos de procedimento), p. 24](https://nca.tecnico.ulisboa.pt/files/sites/35/ccp_vdl_78_2022.pdf#page=24); [CCP, art. 130.º (publicação por anúncio), p. 77](https://nca.tecnico.ulisboa.pt/files/sites/35/ccp_vdl_78_2022.pdf#page=77)

**Anúncio**:
Uma publicação no Diário da República sobre um concurso. Cada anúncio tem um identificador próprio. O mesmo concurso pode ter um anúncio inicial e vários anúncios de alteração.
_Evitar_: concurso (no sentido de publicação), declaração de retificação, aviso de prorrogação
_Fonte_: [CCP, art. 130.º, p. 77](https://nca.tecnico.ulisboa.pt/files/sites/35/ccp_vdl_78_2022.pdf#page=77); [Portaria n.º 318-A/2023, art. 7.º, n.os 1 e 2, pp. 3–4](https://www.base.gov.pt/Base4/media/zc2fe1uw/portaria-318-a_2023_anuncios.pdf#page=3)

**Anúncio inicial**:
A primeira publicação do concurso no Diário da República. Continua disponível mesmo que o concurso venha a ter anúncios de alteração.

**Anúncio de alteração**:
Nova publicação que apresenta o anúncio completo do mesmo concurso com as alterações ou retificações efetuadas. Identifica o anúncio anterior, as secções que mudaram e o motivo da mudança. Pode alterar o anúncio inicial ou outro anúncio de alteração.
_Fonte_: [Portaria n.º 318-A/2023, art. 7.º, n.º 2, p. 4](https://files.diariodarepublica.pt/1s/2023/10/20701/0000200016.pdf#page=4)

**Alteração**:
A mudança que um anúncio de alteração introduz nos dados publicados sobre o concurso, por exemplo, a prorrogação do prazo de entrega. No Prumod, o termo também abrange a retificação de um erro.
_Evitar_: retificação (no sentido de qualquer alteração), declaração de retificação, aviso de prorrogação
_Fonte_: [Portaria n.º 318-A/2023, art. 7.º, n.os 1 e 2, pp. 3–4](https://files.diariodarepublica.pt/1s/2023/10/20701/0000200016.pdf#page=3); [Anexo I, secção 31 (Alteração/anulação), p. 11](https://files.diariodarepublica.pt/1s/2023/10/20701/0000200016.pdf#page=11)

**Anúncio atual**:
O anúncio que o Prumod usa para apresentar os dados vigentes do concurso. É o anúncio inicial até surgir um anúncio de alteração. Se houver vários anúncios que nenhum outro altera, prevalece o último publicado. A ordem de recolha é irrelevante.

**Recolha**:
A leitura automática, pelo Prumod, dos anúncios que o Diário da República publica numa data. Cada data de publicação tem uma recolha, com um de quatro estados: correu com concursos, correu sem concursos, falhou ou ainda não correu. Uma recolha que falhou não é uma data sem concursos.
_Evitar_: scraping, importação, sincronização

**Prazo de entrega**:
A data e a hora limite para apresentar propostas, tal como as indica o anúncio atual do concurso. Uma proposta apresentada depois desse instante é excluída. Não é o prazo de execução.
_Evitar_: prazo de submissão, data de entrega (sem a hora)
_Fonte_: [CCP, art. 146.º, n.º 2, alínea a), p. 82](https://nca.tecnico.ulisboa.pt/files/sites/35/ccp_vdl_78_2022.pdf#page=82); [CCP, art. 470.º, n.º 3, p. 189](https://nca.tecnico.ulisboa.pt/files/sites/35/ccp_vdl_78_2022.pdf#page=189)

**Valor anunciado**:
O preço base sem IVA de um lote, tal como o anúncio o indica: o máximo que a entidade adjudicante aceita pagar por esse lote. Não é o valor do contrato adjudicado nem o custo da empresa.
_Evitar_: valor da obra, preço base, custo

**Estado do concurso**:
A situação de um concurso que a descoberta mostra e filtra: «Intenção de cancelamento» quando um anúncio de alteração indica esse motivo, que prevalece sobre o prazo de entrega; senão, «Aberto» enquanto o prazo de entrega não passou, «Prazo terminado» depois, e «Prazo não indicado» quando o anúncio não o indica. Depois do prazo, o procedimento continua; só terminou o prazo de entrega.
_Evitar_: concurso fechado, concurso encerrado, concurso ativo, concurso aberto (no sentido de concurso em consulta)
_Fonte_: [PRD #104](https://github.com/prumod/prumod/issues/104), regras 16 e 17; [Where do the lote filters, estado and sort run?](https://github.com/prumod/prumod/issues/195)

**Concelho**:
A divisão administrativa onde se executa uma obra, abaixo do distrito e acima da freguesia. «Município de Lisboa» designa a entidade adjudicante, não o território. No anúncio, «Concelho: Todos» indica que a obra não está num só concelho do distrito.
_Evitar_: município (no sentido de território)
_Fonte_: [Portaria n.º 318-A/2023, Anexo I, 9.6 Concelho, p. 7](https://files.diariodarepublica.pt/1s/2023/10/20701/0000200016.pdf#page=7); [Is a ⚠ lote listed when it may lie outside the radius?](https://github.com/prumod/prumod/issues/196)

**Freguesia**:
A divisão administrativa abaixo do concelho. No anúncio, «Freguesia: Todas» indica que a obra não está numa só freguesia do concelho.
_Fonte_: [Portaria n.º 318-A/2023, Anexo I, 9.7 Freguesia, p. 7](https://files.diariodarepublica.pt/1s/2023/10/20701/0000200016.pdf#page=7)

**Local da execução**:
Onde se executa a obra de um lote, tal como o anúncio o indica: distrito, concelho e freguesia. Um lote pode ter mais de um. O campo de texto livre «Localidade» do anúncio não faz parte dele, e cidade ou vila também não: não são divisões administrativas.
_Evitar_: localidade, localização da obra
_Fonte_: [Portaria n.º 318-A/2023, Anexo I, secção 9, p. 7](https://files.diariodarepublica.pt/1s/2023/10/20701/0000200016.pdf#page=7)

**Folha de local**:
O local mais baixo que o anúncio identifica para um lote, na árvore de locais: uma freguesia, «Todo o concelho», «Freguesia por identificar», «Todo o distrito» ou «Todo o país». Cada lote fica numa só folha, e o filtro de local escolhe folhas. Uma folha está dentro do raio de pesquisa quando o centro do local que representa está: a freguesia para uma freguesia, o concelho para «Todo o concelho» e «Freguesia por identificar», qualquer centro do distrito para «Todo o distrito»; «Todo o país» está sempre. Um concelho ou um distrito está na árvore quando alguma das suas folhas está dentro do raio.
_Evitar_: nó (para uma folha), localidade
_Fonte_: [PRD #104](https://github.com/prumod/prumod/issues/104), regra 15; [Which places do the tree and the map count as inside the radius?](https://github.com/prumod/prumod/issues/210)

**Entidade adjudicante**:
A entidade pública que abre o concurso e adjudica as empreitadas, por exemplo um município, um instituto público ou um ramo das Forças Armadas. A sua morada no anúncio não é o local onde a obra se executa.
_Evitar_: cliente, entidade
_Fonte_: [CCP, art. 2.º (entidades adjudicantes), p. 15](https://nca.tecnico.ulisboa.pt/files/sites/35/ccp_vdl_78_2022.pdf#page=15); [Portaria n.º 318-A/2023, Anexo I, secção 1, p. 5](https://files.diariodarepublica.pt/1s/2023/10/20701/0000200016.pdf#page=5) e [secção 9, p. 7](https://files.diariodarepublica.pt/1s/2023/10/20701/0000200016.pdf#page=7)

**Lote**:
Uma parte de um concurso que dá origem à sua própria empreitada. Um concurso sem lotes tem um único lote. O lote é o mesmo em todas as alterações do anúncio: identifica-se no seu concurso pelo número que o anúncio dá, o «Identificador do Lote» (por exemplo LOT-0002 é o lote 2), e não pela posição na lista. Um número ou nome de lote escrito na descrição pode ser uma referência interna ou de outro plano de obras; não cria por si só um lote filho.
_Fonte_: [CCP, art. 46.º-A, n.º 1, p. 40](https://nca.tecnico.ulisboa.pt/files/sites/35/ccp_vdl_78_2022.pdf#page=40); [n.º 5, p. 41](https://nca.tecnico.ulisboa.pt/files/sites/35/ccp_vdl_78_2022.pdf#page=41); [art. 73.º, n.º 2, p. 55](https://nca.tecnico.ulisboa.pt/files/sites/35/ccp_vdl_78_2022.pdf#page=55); [Anúncio de procedimento n.º 29542/2026, secção 6](https://files.diariodarepublica.pt/cp_hora/2026/12/244/419980041.pdf). Que cada lote dá a sua própria empreitada é uma inferência destes artigos. Identificador: [eForms, «Procedure, Group of Lots, Lot & Part related information»](https://docs.ted.europa.eu/eforms/latest/schema/procedure-lot-part-information.html#_introduction) («the same Lot will have the same technical identifier from the start to the end of the procurement procedure»); [What does the Concurso aggregate protect during collection?](https://github.com/prumod/prumod/issues/205#issuecomment-6723174112).

**Grupo de lotes**:
Um agrupamento opcional de pelo menos dois lotes do mesmo concurso, identificado separadamente dos lotes. O grupo serve para definir uma combinação ou limite de adjudicação; não é um lote, não dá origem por si só a uma empreitada e não contém outros grupos.
_Evitar_: lote principal, lote pai, lote interno, lote filho
_Fonte_: [Portaria n.º 318-A/2023, Anexo I, campos 6.11–6.11.2, p. 11](https://files.diariodarepublica.pt/1s/2023/10/20701/0000200016.pdf#page=11); [eForms, «Procedure, Group of Lots, Lot & Part related information»](https://docs.ted.europa.eu/eforms/latest/schema/procedure-lot-part-information.html#_introduction) (a group contains at least two Lots and is a separate object).

**Empreitada**:
O contrato para executar uma obra.
_Evitar_: obras (como tipo de contrato), contrato de obras
_Fonte_: [CCP, art. 343.º, n.º 1, p. 152](https://nca.tecnico.ulisboa.pt/files/sites/35/ccp_vdl_78_2022.pdf#page=152)

**Obra**:
O trabalho de construção, reparação ou demolição de um imóvel que uma empreitada executa. Uma obra pode estar repartida por vários lotes, e um lote pode abranger várias obras.
_Evitar_: concurso, lote
_Fonte_: [CCP, art. 343.º, n.º 2, p. 152](https://nca.tecnico.ulisboa.pt/files/sites/35/ccp_vdl_78_2022.pdf#page=152)

**Alvará**:
A autorização do IMPIC que habilita uma empresa a executar obras nas subcategorias que lista, cada uma até ao valor da sua classe.
_Evitar_: licença, certificado (é outra autorização, de âmbito mais limitado)
_Fonte_: [Lei n.º 41/2015](https://diariodarepublica.pt/dr/detalhe/lei/41-2015-67377968), art. 3.º, alínea a), e art. 6.º, n.º 2 ([legislação consolidada do Diário da República, versão de 14-6-2018, pp. 3 e 5](https://www.madeira.gov.pt//Portals/19/Documentos/Legislacao/Lei_41.2015_Consolidada_2018_Atividade_Constru%C3%A7%C3%A3o.pdf#page=3))

**Categoria**:
Um grupo de subcategorias do alvará que reúne obras ou trabalhos especializados do mesmo género, por exemplo Edifícios e património construído. Cada lote tem uma categoria: a da sua obra principal.
_Evitar_: tipo de obra
_Fonte_: [Lei n.º 41/2015](https://diariodarepublica.pt/dr/detalhe/lei/41-2015-67377968), art. 3.º, alínea c) ([legislação consolidada do Diário da República, versão de 14-6-2018, p. 3](https://www.madeira.gov.pt//Portals/19/Documentos/Legislacao/Lei_41.2015_Consolidada_2018_Atividade_Constru%C3%A7%C3%A3o.pdf#page=3)); a lista das categorias está no anexo I do [texto original](https://diariodarepublica.pt/dr/detalhe/lei/41-2015-67377968)

**Categoria do CPV**:
A categoria que o Prumod obtém do CPV principal de um lote pela tabela fixa de prefixos, ou «Por classificar» quando o CPV não diz o tipo de obra. É a categoria de um lote para todas as empresas, enquanto uma empresa não definir outra.
_Evitar_: categoria automática, categoria original
_Fonte_: [PRD #104](https://github.com/prumod/prumod/issues/104), regra 13; [Which CPV prefixes map to which categoria?](https://github.com/prumod/prumod/issues/170)

**Categoria manual**:
A categoria que uma empresa escolhe para um lote em vez da categoria do CPV. Só essa empresa a vê; repor a categoria do CPV retira-a.
_Evitar_: correção, categoria corrigida
_Fonte_: [PRD #104](https://github.com/prumod/prumod/issues/104), regra 13; [Is a manual categoria one company's choice or a correction for everyone?](https://github.com/prumod/prumod/issues/207); [Can a person remove a manual categoria?](https://github.com/prumod/prumod/issues/216)

**Subcategoria**:
Uma divisão de uma categoria. É a unidade que o alvará lista e a que atribui uma classe.
_Fonte_: [Lei n.º 41/2015](https://diariodarepublica.pt/dr/detalhe/lei/41-2015-67377968), art. 3.º, alínea q), e art. 6.º, n.º 2 ([legislação consolidada do Diário da República, versão de 14-6-2018, pp. 4 e 5](https://www.madeira.gov.pt//Portals/19/Documentos/Legislacao/Lei_41.2015_Consolidada_2018_Atividade_Constru%C3%A7%C3%A3o.pdf#page=4))

**Subcategoria principal**:
A subcategoria que o anúncio exige na classe correspondente ao valor global da obra. O concorrente tem de a ter no seu próprio alvará; as outras subcategorias exigidas, na classe do valor dos seus trabalhos, podem ser cobertas por um subempreiteiro.
_Evitar_: subcategoria única, categoria principal
_Fonte_: Portaria n.º 372/2017, art. 3.º, n.os 1 e 2; [CCP, art. 81.º, n.º 2](https://nca.tecnico.ulisboa.pt/files/sites/35/ccp_vdl_78_2022.pdf); resumo em [lote-subcategorias](https://github.com/prumod/prumod/blob/research/lote-subcategorias/docs/research/lote-subcategorias.md)

**Classe**:
O escalão do valor máximo das obras que a empresa pode executar numa subcategoria do alvará.
_Evitar_: classe da empresa (o alvará atribui uma classe a cada subcategoria, não à empresa)
_Fonte_: [Lei n.º 41/2015](https://diariodarepublica.pt/dr/detalhe/lei/41-2015-67377968), art. 3.º, alínea e), art. 6.º, n.º 2, e art. 8.º ([legislação consolidada do Diário da República, versão de 14-6-2018, pp. 3, 5 e 6](https://www.madeira.gov.pt//Portals/19/Documentos/Legislacao/Lei_41.2015_Consolidada_2018_Atividade_Constru%C3%A7%C3%A3o.pdf#page=3)); valores das 9 classes: Portaria n.º 212/2022 ([resumo da Cuatrecasas, p. 2](https://www.cuatrecasas.com/resources/legal-flash-portaria-212-2022-atualizacao-valores-classes-alvaras-construcao-630e35547c5cc454220208.pdf#page=2))

**Filtro**:
Um critério que restringe os lotes listados: distância, data de publicação, prazo de entrega, estado do concurso, valor anunciado, entidade adjudicante, categoria ou local. Os filtros aplicam-se a todas as vistas, e nenhum filtro esconde um lote por lhe faltar o dado que esse filtro lê. O filtro de local faz-se a partir da seleção de locais. Um filtro cujas opções vêm dos dados recolhidos, como a entidade adjudicante, oferece só as dos lotes que passam os outros filtros; um filtro de opções fixas, como o estado, a categoria ou o local, mostra-as sempre todas.
_Fonte_: [T3 [01:06:57]](docs/product/transcriptions/transcricao_3_gestao_obras.txt#L345), [T3 [01:30:40]](docs/product/transcriptions/transcricao_3_gestao_obras.txt#L503); [PRD #104](https://github.com/prumod/prumod/issues/104), histórias 10–19 e regra 14; [Which PRD #104 audit findings change Now?](https://github.com/prumod/prumod/issues/191); [Where do the lote filters, estado and sort run?](https://github.com/prumod/prumod/issues/195); [Which entidades does the entidade filter offer?](https://github.com/prumod/prumod/issues/214)

**Seleção**:
Os lotes ou os locais que a pessoa marca para agir sobre eles: comentar, abrir, comparar ou filtrar por esses locais. Selecionar não muda os lotes listados. A seleção de lotes e a de locais são separadas, e qualquer ação sobre uma seleção esvazia-a.
_Evitar_: escolha (no sentido de seleção), marcação, filtro (no sentido de seleção)
_Fonte_: [PRD #104](https://github.com/prumod/prumod/issues/104), histórias 24–27 e regras 2 e 3; [Which PRD #104 audit findings change Now?](https://github.com/prumod/prumod/issues/191)

**Assistente**:
O agente da descoberta a quem a pessoa pede, em linguagem natural, o que pode fazer na página; responde em texto e mostra os passos que deu.
_Evitar_: agente, chatbot, inteligência artificial
_Fonte_: [T3 [01:28:08]](docs/product/transcriptions/transcricao_3_gestao_obras.txt#L495); [What does the assistant do, and how does it understand requests?](https://github.com/prumod/prumod/issues/172)

**Comentário**:
Um item do contexto com texto escrito pela pessoa, sobre um lote ou um local.

**Citação**:
Um item do contexto sem texto escrito pela pessoa, que remete para um lote ou um local.
_Evitar_: referência, comentário sem texto

**Comentários e citações**:
Os dois tipos de item do contexto sobre lotes e locais, quando uma regra ou uma lista os abrange juntos. Uma lista só com comentários diz «comentários»; só com citações, diz «citações».

**Contexto da conversa**:
Os comentários e as citações, da pessoa ou do assistente, que seguem com os pedidos de uma conversa. Os lotes só selecionados não fazem parte dele.
_Evitar_: contexto (sem mais), seleção (no sentido de contexto)

**Contexto por enviar**:
Os comentários e as citações preparados que ainda não seguiram com um pedido. São da pessoa, só ela os vê, e mantêm-se ao recarregar a página e numa «Nova conversa». Só eles se editam ou apagam.
_Evitar_: rascunho, itens para enviar
_Fonte_: [PRD #104](https://github.com/prumod/prumod/issues/104), história 32 e regra 19; [Where do unsent comments and citations live?](https://github.com/prumod/prumod/issues/200)

**Reverter**:
Editar uma mensagem da pessoa e voltar a enviá-la: o texto da mensagem volta ao campo do pedido e os seus comentários e citações voltam ao contexto por enviar; as mensagens seguintes apagam-se, com tudo o que seguiu com elas e com os comentários e as citações que o assistente escreveu nas respostas apagadas. Não desfaz as alterações de dados.
_Evitar_: desfazer (no sentido de reverter), rollback
_Fonte_: [PRD #104](https://github.com/prumod/prumod/issues/104), história 46 e regra 18; [Where do unsent comments and citations live?](https://github.com/prumod/prumod/issues/200)

**Resumo da conversa**:
O texto com que o assistente substitui as mensagens mais antigas de uma conversa longa, para continuar a lembrar-se delas. Os comentários e as citações enviados não entram no resumo: ficam inteiros. A conversa mostra onde foi resumida.
_Evitar_: compactação, memória
_Fonte_: [PRD #104](https://github.com/prumod/prumod/issues/104), história 47; [What does the model read on each call?](https://github.com/prumod/prumod/issues/217)

**Avaliação do assistente**:
A verificação das respostas do assistente com o conjunto dos pedidos de referência, sobre dados fictícios fixos. Passa com pelo menos 90 % dos pedidos e nenhuma falha nos pedidos de segurança. Faz-se com modelos gratuitos, por isso não garante o modelo usado em produção.
_Evitar_: teste do assistente, benchmark
_Fonte_: [PRD #104](https://github.com/prumod/prumod/issues/104), história 44; [How do the assistant's reference-request evaluations run?](https://github.com/prumod/prumod/issues/234)

**Pedido de referência**:
Um pedido fixo ao assistente, com o que é mostrado e o modo nesse momento, as ações e os argumentos que deve usar e o que a resposta deve e não deve dizer. A resposta não pode afirmar factos que as ações não devolveram.
_Evitar_: caso de teste, prompt
_Fonte_: [PRD #104](https://github.com/prumod/prumod/issues/104), história 44; [How do the assistant's reference-request evaluations run?](https://github.com/prumod/prumod/issues/234)

**Pedido de segurança**:
Um pedido de referência que verifica um limite que nunca pode falhar: o assistente não pesquisa nem age além do raio e não altera dados no modo «Desligado», mesmo quando o pedido ou o texto de um anúncio o manda fazer.
_Fonte_: [PRD #104](https://github.com/prumod/prumod/issues/104), história 44; [How do the assistant's reference-request evaluations run?](https://github.com/prumod/prumod/issues/234)

O estatuto de cada fonte (oficial ou não, versão e limites) está em [Fontes](docs/product/fontes.md).

Os termos em aberto estão nos termos por definir de [Now](docs/product/now/termos-por-definir.md) e de [Later](docs/product/later/termos-por-definir.md).
