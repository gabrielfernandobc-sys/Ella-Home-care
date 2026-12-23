# CLAUDE.md — Compras Express

@AGENTS.md

## Objetivo

App web **local** (roda em `127.0.0.1`, sem hospedagem) que elimina a digitação manual de notas fiscais e prints numa
planilha recorrente de controle de compras (medicamentos, materiais de consumo etc.). A usuária final **não é técnica**:
toda a interface é em português do Brasil, com botões grandes e textos sem jargão. Ela só confere e aprova.

Fluxo: conectar planilha (uma vez) → enviar arquivos em lote → extrair (XML direto / PDF texto / IA com visão) →
validar → detectar duplicatas → revisar (verde/amarelo/vermelho) → lançar só o aprovado → rastrear/desfazer.

## Regras inegociáveis (nunca quebrar; todo PR deve preservá-las)

1. **Nunca inventar valor.** Ilegível ou ausente = vazio + amarelo. Nada de estimar ou recalcular valor lido.
2. **Nunca gravar sem aprovação** da usuária. Vermelho só com "Lançar mesmo assim" explícito.
3. **Nunca apagar nem sobrescrever** dados existentes da planilha. Só acrescentar linhas (planejador em
   `src/lib/planilha/planejador.ts`). Colunas com fórmula nunca recebem valor. A única exclusão permitida é
   "Desfazer último lote", e só de linhas criadas pelo app que ainda conferem com o que foi gravado.
4. **Idempotência:** reenviar o mesmo arquivo/lote gera 0 linhas novas (hash do arquivo + hash da linha em `lancamentos`).
5. **Rastreabilidade:** todo valor lançado tem arquivo de origem e ID do lote (tabela `lancamentos`).
6. **Erro em um arquivo não trava o lote.**
7. **Nada passa em silêncio:** todo problema vira aviso (amarelo) ou erro (vermelho).
8. **LGPD:** nunca extrair/guardar/lançar dados de pacientes (nome, CPF, prontuário, cartão SUS). Mascarar antes de
   enviar à IA (`src/lib/extracao/privacidade.ts`). Nunca registrar conteúdo de documentos em logs.
9. **Opções da fase 2 nunca contornam as regras acima:** "aprovar verdes automaticamente" só marca a caixinha
   (lançar exige o clique da usuária) e vem desligada; comprovantes são guardados ANTES de gravar na planilha
   (falhou = nada é lançado); o de/para por aproximação nunca troca números, unidades, tamanhos ou negações, e
   fornecedor só é corrigido por CNPJ ou texto exato. Na fase 3, o alerta de preço só gera aviso (nunca muda
   valor) e os relatórios só LEEM a planilha; a exportação é gerada localmente.
10. **Repositório público:** nenhum dado real, nome de instituição, e-mail, chave ou segredo no código, testes ou exemplos.
   Exemplos são 100% fictícios (`src/lib/exemplos/ficticios.ts`, `exemplos/`). Segredos só no `.env` local.

## Versão gratuita para celular (`apps-script/`)

Google Apps Script dentro da planilha da usuária: sem servidor, sem Google Cloud, sem IA paga. XML lido direto; PDF/foto/
print pelo OCR gratuito do Drive + regras que só aceitam dado verificável (chave de acesso, CNPJ válido, qtd × unitário =
total); o resto fica vazio + amarelo. Mesmas regras inegociáveis. `src/Logica.js` é pura (testada no Node);
`src/Servidor.js` usa os serviços do Google. Depois de mudar `src/`, rode `npm run apps-script` e commite `dist/` junto
(um teste confere). Guia da usuária: `apps-script/LEIAME.md`. Escopos explícitos em `src/appsscript.json` (Gmail só
leitura, via serviço avançado `Gmail`; nunca `mail.google.com`). Configuração por pessoa em UserProperties; a planilha
pode ser outra (`planilhaId`, modo "link único"). Busca no Gmail/pasta só põe na revisão (nunca lança). Código de barras/QR
vence o OCR, mas a diferença vira aviso; alerta de preço só avisa. Testes usam `tests/simulador-apps-script.ts`.
Fornecedor pelo CNPJ e categoria pela descrição só com correspondência exata do que já está na planilha. Itens da Sefaz
(experimental, desligado): só URL `.gov.br` e só se cada item conferir e a soma bater. Escritas usam `ceTrava_()` (trava
do script); toda mudança na revisão passa por `ceComTrava_` (com `flush` antes de soltar) e, na tela, pela fila `naOrdem`.
Abas internas só recebem linhas por `ceAcrescentarInterna_` (texto nunca vira fórmula). Se o lançamento falhar no meio, só
saem as linhas recém-criadas que conferem com o gravado. Comprovantes: opcionais e guardados antes de a nota entrar na
revisão. "Produtos" só lê a planilha e nunca mistura unidades. Desconto: a pessoa escolhe por nota "pago" ou "cheio" (`info.valor`,
`ceTrocarValor`); desconto só no total nunca é rateado sozinho (só no botão, com
a conta da nota fechando; fica em `_rateado`, amarelo e com desfazer: `ceRatearDesconto`), e o lido por OCR só vale se fechar a conta. As chaves de
duplicata usam os dois totais (`ceChavesDaNota`). Aba visível "Valores padrão": é da pessoa; o app só acrescenta linhas e só muda
as duas células de valor do produto que ela editou no app (nunca fórmula). Economia/lucro usam sempre o valor pago e dizem
o que ficou fora da conta; previsão é sempre mostrada como estimativa. Nomes do mesmo
produto (`CE_Nomes`): só a pessoa liga, vale só nas contas (`ceAplicarNomes`), nunca muda a planilha nem junta unidades. Preço de venda
pelo ganho (`cfg.ganho`, % em cima do custo) é sugestão; em lote só preenche célula vazia. Comparação de fornecedores e limite do mês
(`cfg.limiteMes`) usam o valor pago, só leem e só avisam: o limite nunca impede lançar nem pode derrubar um lançamento já gravado. Versão em `CE_VERSAO` = `apps-script/VERSAO`. Relatório de erro passa por `ceRedigir` (sem dados de notas).

## Stack

- Next.js 16 (App Router; `proxy.ts` em vez de middleware) + TypeScript + Tailwind v4. Antes de mexer em APIs do Next,
  leia `node_modules/next/dist/docs/` (versão nova, diferente do que você conhece).
- SQLite via `node:sqlite` (Node ≥ 22.13), arquivo em `data/compras.db`.
- Google Sheets API v4 (`@googleapis/sheets` + `google-auth-library`), OAuth com retorno em
  `http://localhost:PORTA/api/auth/google/retorno`. Escopos: `openid email spreadsheets`; `drive.file` (via
  `@googleapis/drive`) só é pedido quando a usuária liga os comprovantes — nunca peça escopos mais amplos.
- Claude API (`@anthropic-ai/sdk`), modelo em `CLAUDE_MODEL` (padrão `claude-opus-5-5`), saída estruturada com
  `betaZodOutputFormat` + Zod, fallback de recusa no servidor (`fallbacks: "default"`).
- Imagens: `sharp` + `heic-convert`. PDF: `unpdf`. XML: `fast-xml-parser` (sem DOCTYPE).
- Testes: Vitest. CI: GitHub Actions (lint, tipos, testes, build, gitleaks).

## Comandos

```bash
npm ci                 # instalar
npm run dev            # desenvolvimento (127.0.0.1:3000)
npm test               # testes (vitest)
npm run lint           # eslint
npm run typecheck      # gera os tipos de rota do Next (next typegen) e roda tsc --noEmit
npm run build          # build de produção
npm start              # produção local; abre o navegador (NAO_ABRIR_NAVEGADOR=1 para não abrir)
npm run exemplos       # regera /exemplos (fictícios)
```

Antes de cada commit: `npm run lint && npm run typecheck && npm test`.

## Convenções

- **Português** em nomes de domínio (funções, variáveis, mensagens, commits). Termos técnicos de bibliotecas ficam em inglês.
- Mensagens para a usuária: frases curtas, sem jargão, dizendo o que fazer.
- Lógica pura em `src/lib/*` (testável, sem I/O); I/O em `src/lib/servidor/*` e `src/lib/planilha/google.ts`.
- Toda planilha é acessada pela interface `AdaptadorPlanilha` (`src/lib/planilha/tipos.ts`). Testes usam `PlanilhaMemoria`.
- Relatórios e alerta de preço partem de `registrosDaGrade` (`src/lib/relatorios.ts`) e `src/lib/precos.ts` (puros);
  a leitura da planilha com cache fica em `src/lib/servidor/relatorios.ts`. Gráficos seguem o guia de visualização
  (um tom, barras finas, valor na ponta, dica no hover/foco e tabela alternativa).
- Toda regra nova de validação, duplicata ou escrita na planilha precisa de teste em `tests/`.
- Mudança no banco = nova migração no fim de `MIGRACOES` (`src/lib/servidor/db.ts`); nunca edite uma migração já publicada.
- Testes que precisam da IA usam `vi.mock("@/lib/extracao/ia")` (ver `tests/dedup-arquivos.test.ts`); comprovantes usam
  `definirArmazemParaTestes`. Nenhum teste chama serviços externos.
- Textos são gravados em modo RAW (nunca viram fórmula); datas/fórmulas em USER_ENTERED.
- Um commit por etapa, mensagem clara em português. Uma branch por fase (`fase-1-mvp`, `fase-2`, `fase-3`) e PR ao fim de cada uma.
- Nunca commitar `.env`, `data/`, credenciais, planilhas ou notas reais (o `.gitignore` bloqueia; não force).
