<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

# Decisões técnicas

- Keep Reajustes PDF/Excel grouping in relatorio-reajustes.ts to reuse screen values.

- Keep theme state in the root ThemeProvider, persist it locally after hydration, and apply the shared dark class to the document; this keeps pages, mobile drawers and notifications on the same theme without SSR browser reads.

- Keep module navigation in the collapsible sidebar in `app-shell.tsx`, reused by the mobile drawer; period selectors sit top right, area selector centered, wrapping on narrow screens.
- Keep Cadastro subview IDs in `src/lib/navegacao.ts` and the active view in the validated `aba` search parameter, so links, reloads and history open the same view.
- As abas de saídas do Cadastro (escritório, pessoais, comissões) usam o mesmo componente `Saidas`, filtrado por `daArea(destino)` e `ehComissao`, para cada item aparecer num só lugar.
- Cabeçalho + abas (`src/components/app-shell.tsx`) é renderizado pelo layout `_authenticated`, não pelo `__root`, para a tela de login ficar sem o layout do app.
- Horizonte da projeção vem só de `calcularHorizonte` em `src/lib/horizonte.ts`, para toda tela usar a mesma regra de meses/anos/Y0.
- Período do cabeçalho tem 3 fases (base zero = ano da base, 1 ano = Y0, projeção = depois de Y0) via `anosDaFase`; abas leem `usePeriodo()` (`colunas`, `anosPeriodo`, `mesesPeriodo`), para todas obedecerem ao mesmo recorte.
- Área Escritório | Pessoal escolhida no topo vem só de `useArea()`/`daArea()` em `app-shell.tsx` (destino vazio = Escritório), para todas as abas filtrarem igual.
- Configuração do usuário (tabela `config`, 1 linha por usuário) é lida/salva por `useConfig`/`useSalvarConfig` em `src/lib/config.ts`.
- Todo valor do mês, reajuste e total (E, SE, SP, EP, L, R) vem de `src/lib/calc.ts`, para as telas nunca divergirem nos números.
- Baixas e saldos moram em `src/lib/situacao.ts`; saldo atual, situação da conta e caixa projetado vêm só de `src/lib/calc.ts`, para Situação e Balanço baterem.
- Sugestão de linha da DRE por IA roda só no servidor (`src/lib/dre-ia.functions.ts` + `dre-ia.server.ts`, login obrigatório), para a chave da IA nunca ir ao navegador.
- Investimentos, bens e dívidas são lidos/gravados por `src/lib/patrimonio.ts`; evolução e saldo devedor vêm só de `src/lib/calc.ts`, para Investimentos e Balanço baterem.
- Toda importação/exportação por planilha (modelo preenchido, backup completo) mora em `src/lib/importador.ts` e na tela `/importar?tipo=…`; as abas só apontam para lá.
- Every color, radius, shadow and chart axis/grid value comes from the semantic tokens in `src/styles.css` (state text via `--*-strong`, navigation bar via `--sidebar*`); components never hard-code colors, so a palette change stays in one file.
- Carteira pessoal (tabela carteira, aba /carteira só na área Pessoal, importável tipo "carteira") é lida/gravada por useListaPat em src/lib/patrimonio.ts.
- Valores do mês partem de meses-base = meses projetados do ano da base zero (`horizonte.mesesBase`/`fimBase`; entradas e pessoais em `valores_base`, saídas em `valores_mes`); `fator` em `src/lib/calc.ts` só conta reajustes depois de `fimBase` (dezembro do ano da base), para toda tela aplicar a mesma regra.
- Do 2º reajuste em diante, o `fator` de `src/lib/calc.ts` usa `config.premissas` (% por ano, entradas/saídas, padrão = índice padrão); o 1º reajuste usa a regra do item/categoria, para a Projeção e todas as abas baterem.

- Keep card chart presentation in `src/components/graficos-cartoes.tsx` and reuse the existing aggregates without changing financial calculations, so visualization modes always share the same values.
- Keep projection charts in `src/components/graficos-projecao.tsx`, fed by the route's existing annual totals, so charts match the tables without duplicated logic.
- Use `mesesOperacionais` for financial movements and accumulated projections, and keep the base phase in Cadastro; this prevents cadastral months and opening cash from entering later statements while preserving adjustment references.
- Keep Reajustes edits as an unsaved draft built by the helpers in `src/lib/reajustes-lote.ts` and write `config.regras_item` once on save, so batch and per-row changes preview with the shared calculation and other rules stay untouched.

- Build Reajustes rows in `src/lib/reajustes-entradas.ts` from the shared calculation, so edits and totals match.
- Commissions are office saídas in category Comissões, selected only by `src/lib/comissoes.ts`, so Cadastro › Comissões, `/comissoes` and the DRE match with no second table.
- Keep select-list definitions, casing and rename helpers in `src/lib/listas.ts` (screen `/listas`); DB triggers apply the same casing.
- Provisions are computed in `src/lib/provisoes.ts` and reach the DRE only as office saídas/entradas with origem `provisao` (hidden in Cadastro and Reajustes), so every statement uses the shared calculation.
- Provision reports group `movimentosProvisao` (the detail rows behind `linhasProvisao`) through `src/lib/relatorio-provisoes.ts`, so report totals always equal what goes to the DRE.

- Store provision month overrides in `provisoes.valores_mensais`; apply them in `movimentosProvisao` after grouping employee costs, so month edits, reports and DRE share values without duplicating overrides.

- Keep one-off Lançamentos in the existing financial tables with origem `lancamento` and one-month validity; shared `fator` skips their adjustments, so statements and payment records use exactly the entered value.
