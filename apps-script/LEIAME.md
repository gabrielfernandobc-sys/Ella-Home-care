# 📱 Compras Express no celular — versão gratuita

Funciona **dentro da sua conta Google**. Não precisa de computador ligado, servidor, Google Cloud nem chave de IA.
**Custo: zero.**

> **Depois de instalar, abra ⚙️ Ajustes → Testar tudo.** Ele confere cada parte (planilha, leitor de fotos, Gmail,
> internet, link do celular) sem mexer nas compras e diz o que falta.
>
> **Antes de usar na planilha de verdade, teste numa cópia:** no Google Planilhas, **Arquivo → Fazer uma cópia**,
> e faça os primeiros lançamentos nela. Quando estiver tudo certo, troque para a planilha original
> (**Ajustes → Usar outra planilha**).

## Como ele lê as notas (sem IA paga)

| Arquivo | Como é lido | Precisão |
|---|---|---|
| **XML da NF-e** | lido direto | 100% — tudo verde |
| **Foto com código de barras (DANFE) ou QR Code (cupom)** | a câmera lê o código | chave, CNPJ e número **exatos**; no QR Code do cupom, muitas vezes também o total e a data |
| **PDF, foto ou print** | reconhecimento de texto gratuito do Google Drive | itens só entram se *quantidade × valor = total*; o resto fica **vazio e amarelo** |

O app **nunca inventa valor**. Se o código e o texto discordarem, fica o código (que é assinado pela Receita) e aparece um aviso.
Antes de ler, a foto é passada para preto e branco com mais contraste, o que ajuda a reconhecer o texto. Nenhum número é mudado.
Sempre que o fornecedor mandar o **XML**, prefira ele.

## Instalar — escolha um jeito

### Jeito A — link único (o mais fácil para quem vai usar)

Uma pessoa que entende um pouco de computador instala **uma vez**. Depois, quem vai usar só abre um link, autoriza e cola
o link da própria planilha. Cada pessoa usa com a **própria conta**, e os dados ficam **na planilha dela**.

1. Crie uma planilha nova e vazia (ex.: "Compras Express — app") e siga os passos 1 a 6 do **Jeito B** nela.
2. Nessa planilha: menu **Compras Express → Preparar link para outras pessoas**.
3. No Apps Script: **Implantar → Nova implantação → App da Web**:
   - Executar como: **Usuário que acessa o app da Web**
   - Quem pode acessar: **Qualquer pessoa com Conta do Google**
4. Mande o link para quem vai usar. Na primeira vez, ela autoriza e cola o link da planilha de compras dela. Pronto.

### Jeito B — instalar na própria planilha (uns 10 minutos, pelo computador)

1. Abra a sua planilha de compras no Google Planilhas.
2. Menu **Extensões → Apps Script**. Abre uma página nova.
3. Clique na engrenagem **⚙️ Configurações do projeto** e marque **"Mostrar arquivo de manifesto appsscript.json"**.
   Volte para o **Editor** (ícone `< >`).
4. Abra o arquivo **appsscript.json**, apague tudo e cole o conteúdo de
   [`apps-script/dist/appsscript.json`](dist/appsscript.json). *(Ele já liga o leitor de texto do Drive e a leitura do Gmail.)*
5. No arquivo **Código.gs**, apague tudo e cole o [`apps-script/dist/Codigo.gs`](dist/Codigo.gs)
   (no GitHub, use o botão **Copiar**, com o ícone de duas folhas, em cima à direita).
6. Clique no **+** ao lado de "Arquivos" → **HTML**, dê o nome **`Index`** (sem ".html") e cole o
   [`apps-script/dist/Index.html`](dist/Index.html). Clique em **Salvar** (disquete).
7. **Implantar → Nova implantação →** engrenagem → **App da Web**. Executar como: **Eu**. Quem pode acessar: **Somente eu**.
   Clique em **Implantar**.
8. Autorize: **Autorizar acesso** → sua conta → se aparecer "O Google não verificou este app", clique em
   **Avançado → Acessar Compras Express (não seguro)** → **Permitir**. *(O aviso aparece porque o app é seu, não de uma
   empresa. Veja abaixo o que cada permissão faz.)*
9. Copie o **link do App da Web**.

### Jeito C — cópia de uma planilha-modelo

Se alguém já fez o Jeito B numa planilha-modelo, basta abrir o link de cópia dela (o link da planilha trocando o final
`/edit…` por `/copy`). A cópia já vem com o app. Depois, faça só os passos 7 a 9 do Jeito B.

## Colocar no celular

1. Mande o link para você mesma (WhatsApp, e-mail) e abra no celular, **logada na mesma conta Google**.
2. Adicione à tela inicial:
   - **Android (Chrome):** menu ⋮ → **Adicionar à tela inicial**.
   - **iPhone (Safari):** botão de compartilhar → **Adicionar à Tela de Início**.

Esqueceu o link? Na planilha, menu **Compras Express → Link para abrir no celular**. No computador, dá para usar direto em
**Compras Express → Abrir aqui**.

## Usar

1. **Primeira vez:** escolha a aba das compras e confira o que vai em cada coluna (o app sugere). O app nunca mexe nas
   colunas com fórmula.
2. **📷 Tirar foto** ou **📁 Escolher arquivos** (pode escolher vários: fotos, prints, PDFs e XMLs).
   - Se tiver **código de barras ou QR Code**, deixe ele aparecer na foto. Ou toque em **🔍 Ler código de barras ao vivo**
     e aponte a câmera (se o celular não deixar abrir a câmera por ali, o botão some e a foto faz o mesmo papel).
     Depois de ler o código, dá para tirar a foto da nota (para os itens) ou **enviar só o código**.
   - Pode fotografar uma nota atrás da outra: elas entram na fila.
   - **Nota comprida?** Marque *"As próximas fotos são da MESMA nota"*, tire uma foto de cada parte e toque em **Ler esta nota**.
   - **Sem internet?** As notas ficam guardadas no celular e são enviadas sozinhas quando o sinal voltar (com o app aberto).
   - **Compra sem nota?** Toque em **✍️ Compra sem nota: digitar**.
3. Confira cada nota. Ela aparece resumida, e só o que precisa de atenção vem aberto. Toque num item para ver os campos.
   - **👁 Conferir com a foto** deixa a foto presa no alto da tela enquanto você confere os campos.
   - **+ Faltou um item** inclui um item que a foto não pegou; **Tirar este item** remove o que não era produto.
   - 🟢 **verde**: está tudo conferido;
   - 🟡 **amarelo**: complete ou confira os campos destacados (inclui *preço bem acima do normal*);
   - 🔴 **vermelho**: tem erro ou a nota já está na planilha. Só entra com **Lançar mesmo assim**.
   Os botões 🟡 / 🔴 / 🟢 mostram só os itens daquela cor. O número amarelo ao lado do nome do app é quantos itens
   esperam conferência.
   - **Nota com desconto:** o app mostra os dois totais e você escolhe **Valor pago** (com o desconto) ou **Valor cheio**
     (sem o desconto). Se o desconto não foi lido, abra **Dados da nota** e preencha **Desconto da nota**.
   - **Desconto só no total:** toque em **Dividir o desconto entre os itens**. O app calcula a parte de cada item conforme o
     valor dele e deixa os itens em amarelo, porque esse número não está escrito na nota. Dá para desfazer. Se você já
     digitou o desconto de um item, ele não muda: o app divide só o que falta.
4. Marque as caixinhas, ou toque em **✓ Conferi esta nota toda**, e depois em **Lançar na planilha**.

**Menos amarelo com o tempo:** quando o CNPJ da nota já aparece na sua planilha, o fornecedor fica com o mesmo nome que
você já usa (e deixa de pedir conferência). Um produto que já foi lançado com uma categoria recebe a mesma categoria.
Isso só acontece com correspondência exata e nunca muda números.

As linhas novas entram **depois da última compra** (antes da linha de totais, se houver, e a soma é ajustada).
Nada do que já existe é apagado ou mudado. Se você mandar a mesma nota duas vezes, o app avisa e não duplica. Isso vale
também quando você corrige o CNPJ ou o número à mão.

- **📦 Produtos:** procure um produto e veja quanto pagou da última vez, o menor preço em 12 meses e de quem comprou.
  Também mostra o que **talvez esteja na hora de comprar** (pelo ritmo das compras, com botão para copiar a lista) e as
  **validades próximas**. Só lê a planilha, e não sabe quanto ainda há no estoque.
- **📦 Produtos → Valores padrão:** diga quanto cada produto costuma custar (**Valor padrão**) e, se você revende ou cobra
  por ele, o **Preço de venda**. Para começar rápido, preencha tudo com o último preço pago e ajuste depois. A tabela fica
  na aba **"Valores padrão"** da sua planilha, e você também pode editar ou colar valores lá.
  - **Preço de venda pelo ganho:** escreva quanto quer ganhar em cima do que paga (com 30%, o que custou R$ 100,00 sai por
    R$ 130,00). O app sugere o preço de cada produto pelo último preço pago e mostra quanto você ganha ou perde no preço
    atual. Você toca para usar um por um ou preenche só os que estão sem preço. Impostos e outras despesas não entram.
- **📦 Produtos → Onde paguei menos:** produtos em que a sua última compra saiu mais cara que o último preço de outro
  fornecedor nos últimos 12 meses. Ao procurar um produto, toque em **Comparar fornecedores** para ver todos. Os preços são
  de datas diferentes: confirme com o fornecedor antes de comprar.
- **📊 Resumo → Limite de gasto por mês:** diga o máximo que quer gastar. O app mostra quanto já foi, quanto resta e avisa ao
  lançar quando o mês chega a 80% ou passa do limite. Conta o que foi pago, sem os descontos, e nunca impede um lançamento.
  O limite é seu: outra pessoa que usa o app na mesma planilha tem o dela.
- **📊 Resumo → Economia e lucro:** junta as compras do mês com essa tabela.
  - **Economia** = valor padrão × quantidade − o que você pagou. **Lucro** = preço de venda × quantidade − o que você pagou.
  - A conta usa sempre o que foi pago, mesmo se a nota foi lançada pelo valor cheio.
  - O nome e a unidade precisam ser iguais aos da planilha. O app diz quantos itens ficaram fora da conta.
  - A **previsão dos próximos 30 dias** é uma estimativa: usa o ritmo dos últimos 90 dias e o último preço pago. O lucro não
    desconta impostos, frete nem outras despesas.
- **📦 Produtos → Mesmo produto, nomes diferentes:** o app mostra nomes parecidos e você diz se são o mesmo produto e qual
  nome usar. O histórico de preço, o aviso de preço, os valores padrão, a economia e o lucro passam a contar os dois
  juntos. A aba de compras não muda, unidades diferentes (caixa e unidade) nunca se juntam, e dá para **Separar** depois.
- **Descontos na planilha (opcional):** se ela tiver as colunas **Desconto** e **Valor cheio**, o app preenche as duas
  (escolha em **Ajustes → Mudar colunas ou aba**). Para começar sempre pelo valor cheio, ligue em
  **Ajustes → Notas com desconto**.
- **Lote e validade:** se a planilha tiver as colunas **Lote** e **Validade**, o app preenche com o que vem no XML da nota
  (escolha em **Ajustes → Mudar colunas ou aba**). Produto vencido ou com menos de 30 dias fica amarelo. Em foto e PDF,
  esses campos ficam vazios para você preencher.
- **📊 Resumo:** total do mês, por categoria, por fornecedor e os últimos 6 meses. Só lê a planilha.
- **🕘 Histórico → Desfazer o último lote:** apaga só as linhas que o app criou, e só se ninguém mexeu nelas depois.
- **⚙️ Ajustes → Buscar notas sozinho** (vem desligado):
  - **Gmail:** uma vez por dia, de manhã, procura anexos **XML** dos últimos 30 dias. Se você informar um **marcador**
    (ex.: crie um filtro no Gmail que marca os e-mails de fornecedores como "Notas"), busca XML e PDF só desses e-mails.
  - **Pasta do Drive:** cria a pasta **"Notas a lançar"**. O que você colocar lá entra na revisão.
  - Tudo cai na **revisão**: nada é lançado sem você conferir. Cada anexo é lido uma vez só.
  - **Aviso por e-mail** (opcional): quando a busca encontra notas, chega um e-mail para você dizendo só quantas linhas há.
- **⚙️ Ajustes → Comprovantes** (vem desligado): guarda uma cópia de cada nota na pasta **"Compras Express — Comprovantes"**
  do seu Drive, separada por mês. As fotos são guardadas em preto e branco. Se a planilha tiver uma coluna **Comprovante**,
  o app coloca o link. Se a cópia não puder ser guardada, a nota não entra na revisão e o app avisa.
- **⚙️ Ajustes → Cupom fiscal (experimental):** com o QR Code do cupom (NFC-e), o app busca os itens no site oficial da
  Sefaz (só endereços .gov.br). Os itens só entram se cada um conferir e a soma bater com o total; senão, aparece um aviso.
  Cada estado tem um site diferente, por isso pode não funcionar no seu.
- **⚙️ Ajustes → Copiar relatório para suporte:** se algo der errado, toque em **Testar tudo**, depois em
  **Copiar relatório** e mande o texto para quem instalou. Ele não leva nomes, números das notas nem e-mails.

Quando você corrige o nome de um produto ou fornecedor, o app aprende e corrige sozinho da próxima vez, sempre avisando.

## O que cada permissão faz

| Permissão pedida | Para quê |
|---|---|
| Planilhas | ler o cabeçalho e acrescentar linhas na sua planilha |
| Documentos + Drive | criar o documento temporário que lê o texto da foto (apagado na hora), ler a pasta "Notas a lançar" e guardar os comprovantes (se você ligar) |
| Gmail (**só leitura**) | procurar anexos de notas, só se você ligar em Ajustes. O app **não envia, não apaga e não marca** e-mails |
| Executar quando você não está usando | a busca diária, só se você ligar |
| Enviar e-mail como você | só o aviso de notas novas, só para você, só se você ligar |
| Acessar a internet | buscar itens no site da Sefaz (se você ligar), procurar atualização e o teste de internet |

## Privacidade

- Tudo fica na **sua conta Google**: a planilha, as abas ocultas do app (`CE_Pendentes`, `CE_Registro`, `CE_DePara`, `CE_Nomes`,
  `CE_Importados`) e o documento temporário de leitura, que é apagado logo depois.
- A foto fica guardada **só no seu celular** enquanto a nota está na revisão, e é apagada depois.
- Os **comprovantes** (se você ligar) são cópias da nota inteira. Se ela tiver nome de paciente, a cópia também terá.
- Nada é enviado para empresas de IA. A leitura do código de barras acontece **no próprio celular**.
- CPF e nome de paciente que apareçam na nota são apagados do texto antes de qualquer coisa ser guardada. O app nem lê o
  destinatário da NF-e nem as informações complementares.

## Atualizar para uma versão nova

**⚙️ Ajustes → Procurar atualização** diz se há versão nova. Para atualizar, cole de novo os três arquivos
(passos 4 a 6 do Jeito B) e salve. Depois: **Implantar → Gerenciar implantações → ✏️ editar →
Versão: Nova versão → Implantar**. O link continua o mesmo. Suas configurações e o histórico continuam.

## Problemas comuns

Comece sempre por **⚙️ Ajustes → Testar tudo**: ele aponta o que falta.

- **"Falta um passo para ler fotos e PDFs"** → o manifesto (passo 4) não foi colado. Outra opção: à esquerda,
  **Serviços → + → Drive API → Adicionar**.
- **"Falta ativar o serviço Gmail API"** → mesma coisa: cole o manifesto, ou **Serviços → + → Gmail API**.
- **"Não consegui ler texto neste arquivo"** → foto tremida, escura ou torta. Tire de novo, de frente e com luz.
- **O código de barras não foi lido** → aproxime a câmera, ou tire uma foto só do código. Se mesmo assim não ler, o app
  usa o texto normalmente.
- **Pede para fazer login no celular** → abra o link com a **mesma conta Google** dona da planilha.
- **"O desconto não veio separado por item"** → a nota só mostra o desconto no total, e o app não divide por conta própria.
  Toque em **Dividir o desconto entre os itens**, escolha **Valor cheio** ou preencha o desconto em cada item.
- **"Os itens menos o desconto dão…"** ao dividir → algum item foi lido errado ou está faltando. Corrija os itens e tente de novo.
- **"Não deu para lançar. A planilha ficou como estava"** → o Google recusou algum valor. O motivo mais comum é uma coluna
  com **lista de opções** (ex.: Categoria) que não tem aquele valor. Corrija o campo na revisão e tente de novo.
- **"Lançar" demora** → o Google leva alguns segundos. Não feche a tela até aparecer a mensagem verde.
- **"Há outra operação em andamento"** → alguém (ou a busca automática) está lançando ao mesmo tempo. Espere alguns
  segundos e tente de novo. É isso que impede duas pessoas de gravarem uma por cima da outra.

---

### Para quem desenvolve

- O código-fonte fica em `apps-script/src`: `Logica.js` é pura e testada no Node; `Servidor.js` usa os serviços do Google;
  `Index.html` é a tela; `appsscript.json` traz os escopos (explícitos e mínimos: Gmail só leitura).
- A versão fica em `CE_VERSAO` (`Servidor.js`) e no arquivo `apps-script/VERSAO` (que o botão "Procurar atualização"
  lê). Ao publicar uma versão nova, mude os dois (um teste confere que são iguais).
- `npm run apps-script` gera `apps-script/dist`. Rode sempre e commite junto (um teste confere se está atualizado).
- Testes: `tests/apps-script.test.ts` (leitura, código, preço, resumo) e `tests/apps-script-servidor.test.ts` (fluxo
  completo, Gmail, pasta e outra planilha, sobre o simulador `tests/simulador-apps-script.ts`).
- O leitor de código usa o `BarcodeDetector` do navegador (Android) e, se ele não existir (iPhone), o
  `@zxing/library@0.21.3` carregado do jsDelivr, só quando precisa.
