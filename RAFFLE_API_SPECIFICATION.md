# Especificação funcional e técnica — Sorteios

## 1. Âmbito

O módulo **Sorteios** reside na `otw.clevvo.api.events` e tem configuração, participantes e ciclo de vida próprios. O seu modelo não contém `EventId` nem depende de eventos, inscrições em eventos, pagamentos ou OTP.

Suporta dois formatos com o mesmo modelo:

- **Sorteio simples** — o concorrente indica nome e e-mail. A candidatura é criada e finalizada na mesma operação.
- **Sorteio por fases** — a candidatura é criada no início. O progresso é guardado entre fases e só uma candidatura finalizada fica habilitada à extração.

## 2. Modelo de dados

| Entidade | Campos e responsabilidades |
|---|---|
| `Raffle` | ID, código público único, título, descrição, abertura e fecho das participações, data prevista da extração, modo de acesso, limite opcional de concorrentes, âmbito do limite, versão da configuração e estado. |
| `RaffleStep` | Sorteio e versão da configuração, chave única nessa versão, ordem, tipo, obrigatoriedade e configuração JSON. Exemplos de tipos: confirmação de ação, recolha de texto e atribuição de número. |
| `RaffleParticipant` | Sorteio, nome, e-mail, e-mail normalizado, versão da configuração, estado `Created` ou `Finalized`, datas de criação e conclusão e `ProgressJson`. |
| `RaffleEntry` | Sorteio, concorrente, série e número. Uma série identifica o conjunto de entradas de uma extração, por exemplo `light`, `star` ou `general`. |
| `RafflePrize` | Sorteio, título, descrição, ordem, série elegível, quantidade de vencedores, imagem do prémio e texto alternativo. É o prémio sobre o qual o organizador pode executar a geração de números vencedores. |
| `RaffleResult` | Prémio, lugar, entrada vencedora, número vencedor persistido, título e imagem do prémio na data da extração, data, operador e data de publicação. Pode guardar o estado do contacto e da entrega. |

A imagem do prémio é selecionada no backoffice e referenciada por uma chave de armazenamento. O resultado guarda uma referência à **versão imutável** da imagem, bem como o texto alternativo. Assim, alterar a imagem no prémio após a extração preserva a imagem daquele resultado. A API devolve o URL de visualização nos contratos autorizados.

### Progresso em JSON

O servidor valida e atualiza o progresso por chave da fase, com base na versão da configuração associada ao concorrente. Exemplo para o Natal:

```json
{
  "schemaVersion": 1,
  "steps": {
    "light": { "completedAt": "2026-12-10T18:00:00Z" },
    "postcard": {
      "completedAt": "2026-12-10T18:02:00Z",
      "data": { "signature": "Joana" }
    },
    "wish": {
      "completedAt": "2026-12-10T18:04:00Z",
      "data": { "wishId": "identificador-do-desejo" }
    }
  }
}
```

O JSON guarda dados específicos das fases. O estado, as datas principais e os números de participação ficam em campos próprios. Dados consultados independentemente, como os desejos públicos, podem ter armazenamento próprio e ser referenciados no JSON. O cliente envia apenas os dados da fase atual e o servidor determina que fases estão concluídas.

## 3. Participação

1. **Criar concorrente.** O servidor valida o período, o acesso, o nome e o formato do e-mail. Não envia OTP, link de confirmação ou outro desafio ao endereço. Se a campanha limitar a uma candidatura por e-mail, aplica uma restrição por sorteio sobre o endereço normalizado.
2. **Guardar cada fase.** O servidor verifica a sessão privada do concorrente, a ordem e os campos da fase. Uma operação repetida devolve o progresso e os números já registados. Quando uma fase cria uma entrada, o número e o progresso são gravados na mesma transação.
3. **Finalizar.** Com todas as fases obrigatórias concluídas e dentro do prazo, o servidor passa a candidatura para `Finalized` e consolida os números atribuídos. Num sorteio simples, a submissão do formulário finaliza a candidatura e atribui o número na mesma transação.
4. **Retomar.** Uma sessão privada, limitada ao sorteio e ao concorrente, permite consultar o estado e continuar. Voltar a indicar o nome, e-mail ou número de participação não concede acesso a uma candidatura existente.

### Limites e regras configuráveis

- **Limite de concorrentes** — opcional. Por defeito conta finalizações. Pode ser configurado para limitar as admissões logo na criação. A API aplica o limite atomicamente para pedidos concorrentes. Se o limite contar finalizações, iniciar participação não reserva vaga.
- **Participação por endereço** — configurável. Se estiver limitada a uma candidatura por e-mail, a regra aplica-se ao endereço declarado e não comprova a identidade ou a titularidade. Aplicar limitação de pedidos na criação e nas operações de acesso.
- **Acesso** — público ou protegido por código. No modo protegido, o código é validado no servidor e a sessão resultante é limitada à campanha.
- **Fases** — ordem, obrigatoriedade, tipos e opções ajustáveis por campanha. Cada fase ativa deve ter um tipo suportado pela API. As versões em uso ficam preservadas.
- **Prémios** — série elegível, imagem, quantidade de vencedores e regra sobre se o mesmo concorrente pode ganhar prémios distintos.

## 4. Extração e publicação

Estados da campanha: `Draft`, `Open`, `Closed`, `Drawn` e `Published`. O servidor aplica o fecho também pela data configurada. As ações de extração e publicação exigem permissões administrativas distintas.

1. **Fechar e fixar a elegibilidade.** Registar o conjunto elegível de cada série com base nas entradas de concorrentes `Finalized` até ao fecho. A chave única por sorteio, série e número garante a identificação inequívoca de cada entrada.
2. **Gerar números vencedores.** No backoffice, a ação **Gerar números vencedores** de cada prémio seleciona aleatoriamente, sem repetição, o número configurado de entradas elegíveis da sua série. Usa uma fonte de aleatoriedade criptograficamente segura. O número vencedor é o número da entrada selecionada. Se houver menos elegíveis do que lugares a preencher, a API devolve um estado explícito e aguarda decisão do organizador.
3. **Gravar e auditar.** Guardar cada resultado, o conjunto elegível de referência e o operador. Repetir a ação após uma falha de ligação devolve os resultados já gravados. Impedir extrações concorrentes que possam violar a regra de vencedores distintos. Uma eventual substituição por falta de resposta segue a regra da campanha e mantém o histórico.
4. **Publicar.** Disponibilizar os números vencedores, o título e a imagem de cada prémio. Os dados privados do vencedor, incluindo o e-mail usado no contacto, ficam reservados ao backoffice.

## 5. Operações da API

Rotas indicativas, a alinhar com as convenções da API antes da implementação.

| Acesso | Operações |
|---|---|
| Público ou com código, conforme a configuração | Consultar campanha, fases, disponibilidade e resultados publicados. Validar o código quando exigido. |
| Concorrente | Criar candidatura, consultar a própria participação, guardar uma fase e finalizar. |
| Administração | Criar e configurar campanhas, fases e prémios. Listar concorrentes com paginação e filtros por estado, fase e número. Consultar números, progresso e contactos. Fechar, gerar vencedores, publicar e registar o contacto ou a entrega. |

O backoffice usa permissões próprias do módulo. A API devolve erros identificáveis para fase fora de ordem, prazo fechado, limite atingido e ausência de entradas elegíveis. A retenção dos dados de contacto é configurada de acordo com a operação da campanha.

## 6. Configuração de referência — Natal Leça FC 2026

| Elemento | Configuração |
|---|---|
| Acesso | Código validado pela API de Autenticação, no contexto atual `InvestorRoom` / `5`. |
| Fase 1 — Acender | Atribui um número da série `light`. A contagem pode ultrapassar 2026. Os marcos visuais são 1912 e 2026. |
| Fase 2 — Personalizar postal | O frontend gera e inicia a descarga do postal. A API guarda a conclusão do passo, sem conseguir confirmar que o ficheiro foi guardado no dispositivo. |
| Fase 3 — Entregar desejo | Guarda o desejo e atribui um número da série `star`. O desejo mostra o nome de apresentação do concorrente. O e-mail é privado. |
| Conclusão | Finaliza a candidatura e torna os números da luz e da estrela elegíveis. O concorrente pode voltar a descarregar os cartões com os números, nome e e-mail. |
| Prémio 1 | Camisola oficial do Leça Futebol Clube, com imagem própria. Gera um número vencedor da série `light`. |
| Prémio 2 | Hoodie versão jogador, com imagem própria. Gera um número vencedor da série `star`. |
| Extração | 25 de dezembro de 2026, às 15h, no fuso `Europe/Lisbon`. O fecho das participações é configurado separadamente. |
| Publicação | A página apresenta os números vencedores, as imagens dos prémios e o aviso de contacto por e-mail. |

Os dados de simulação ficam fora do conjunto de dados usado nas contagens oficiais e na extração.

## 7. Critérios de aceitação

- É possível configurar e executar um sorteio completo sem criar ou associar um evento.
- Um sorteio simples finaliza com nome e e-mail. Um sorteio por fases permite retomar a candidatura e só a finaliza depois das fases obrigatórias.
- A criação e a finalização concorrentes respeitam o limite configurado. Repetir uma operação não duplica candidaturas, entradas ou vencedores.
- A extração só escolhe entradas elegíveis da série do prémio. Cada resultado conserva o número vencedor e a versão da imagem.
- Os resultados só aparecem após publicação. O e-mail fica visível apenas ao próprio concorrente, onde aplicável, e aos operadores autorizados.
