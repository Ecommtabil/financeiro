import { createFileRoute, Link, type SearchSchemaInput } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Download, FilterX, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BotaoExcluir } from "@/components/botao-excluir";
import { LinkImportar } from "@/components/link-importar";
import { FiltroNumeroIrpf, FiltroOpcaoIrpf, FiltroTextoIrpf } from "@/components/filtros-irpf";
import { RelatorioProvisoes } from "@/components/relatorio-provisoes";
import { usePeriodo, type Coluna } from "@/components/app-shell";
import { useConfig } from "@/lib/config";
import { useLista } from "@/lib/dados";
import { chaveMes, valorSaidaProjetado } from "@/lib/calc";
import { mesesOperacionais } from "@/lib/horizonte";
import { paraNumero } from "@/lib/importacao";
import { formatarBRL, formatarMes, formatarNumero } from "@/lib/format";
import { ABAS_PROVISOES, abaProvisao } from "@/lib/navegacao";
import {
  ajustarMes, ajustesMensais, valorPessoalMes, ALIQUOTAS, custoServico, ehColaborador, funcionariosEscritorio, lancamentosDRE, linhasProvisao, movimentosProvisao, liquidoServico, mesmoNome, outraEhPositiva, percentualIrpf, regraColaborador,
  type LinhaProvisao, type Provisao, type TipoServico,
} from "@/lib/provisoes";
import { useExcluirProvisao, useIncluirNoDRE, useProvisoes, useRetirarDoDRE, useSalvarProvisoes, type NovaProvisao } from "@/lib/provisoes-dados";
import { FILTROS_IRPF_VAZIOS, SEM_RESPONSAVEL, SEM_SITUACAO, baixarListaIrpf, descricaoFiltrosIrpf, filtrarClientesIrpf, type FiltroHonorario, type FiltrosIrpf } from "@/lib/relatorio-irpf";

export const Route = createFileRoute("/_authenticated/provisoes")({
  validateSearch: (search: { aba?: unknown } & SearchSchemaInput) => ({ aba: abaProvisao(search.aba) }),
  head: () => ({
    meta: [
      { title: "Provisões · Fluxo Escritório & Casa" },
      { name: "description", content: "Provisões de férias, 13º salário, multa do FGTS, outras provisões e serviços variáveis, com inclusão na DRE." },
      { property: "og:title", content: "Provisões · Fluxo Escritório & Casa" },
      { property: "og:description", content: "Provisões de férias, 13º salário, multa do FGTS, outras provisões e serviços variáveis, com inclusão na DRE." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Provisoes,
});

type Salvar = (linhas: NovaProvisao[]) => void;
type Mes = { k: string; rotulo: string };
const soma = (l: LinhaProvisao, c: Coluna) => c.meses.reduce((t, m) => t + (l.valores[chaveMes(m)] ?? 0), 0);
const th = "px-3 py-2 text-right font-medium", thE = "px-3 py-2 text-left font-medium", td = "px-3 py-1.5", tdN = "num px-3 py-1.5 text-right";

function Provisoes() {
  const { aba } = Route.useSearch();
  const [mesEscolhido, setMesEscolhido] = useState<string | null>(null);
  const { horizonte: h, colunas, fase } = usePeriodo();
  const { data: cfg } = useConfig();
  const sai = useLista("saidas"), ent = useLista("entradas"), pro = useProvisoes();
  const salvarM = useSalvarProvisoes(), excluirM = useExcluirProvisao(), incluir = useIncluirNoDRE(), retirar = useRetirarDoDRE();

  const linhas = useMemo(() => (h && cfg && sai.data && pro.data ? linhasProvisao(pro.data, sai.data, cfg, h) : []), [h, cfg, sai.data, pro.data]);
  const movs = useMemo(() => (h && cfg && sai.data && pro.data ? movimentosProvisao(pro.data, sai.data, cfg, h) : []), [h, cfg, sai.data, pro.data]);
  const lanc = useMemo(() => (h && cfg && sai.data && ent.data ? lancamentosDRE(linhas, cfg, h, { saidas: sai.data, entradas: ent.data }) : null), [linhas, h, cfg, sai.data, ent.data]);

  if (!h || !cfg || !sai.data || !ent.data || !pro.data || !lanc) return <div className="px-6 py-8 text-muted-foreground lg:px-10">Carregando…</div>;

  const provs = pro.data;
  const erro = (e: unknown) => toast.error(e instanceof Error ? e.message : String(e));
  const salvar: Salvar = (ls) => salvarM.mutate(ls, { onError: erro });
  const excluir = (id: string) => excluirM.mutate(id, { onError: erro });
  // No período base zero (só cadastral) a tela mostra o primeiro ano dos demonstrativos.
  const cols: Coluna[] = fase === "base"
    ? (h.anos.find((a) => a.ano === h.y0)?.meses ?? []).map((m) => ({ chave: chaveMes(m), rotulo: formatarMes(m.ano, m.mes), meses: [m] }))
    : colunas;
  const meses: Mes[] = mesesOperacionais(h).map((m) => ({ k: chaveMes(m), rotulo: formatarMes(m.ano, m.mes) }));
  const mesRef = cols[0]?.meses[0];
  const mesEdicao = mesEscolhido ?? (mesRef ? chaveMes(mesRef) : meses[0]?.k ?? "");
  const mesCusto = mesesOperacionais(h).find((m) => chaveMes(m) === mesEdicao) ?? mesRef;
  const equipe = funcionariosEscritorio(sai.data);
  const rotStatus = { fora: "Fora da DRE", emdia: "Na DRE, em dia", desatualizado: "Na DRE, desatualizado" }[lanc.status];
  const corStatus = { fora: "border-border text-muted-foreground", emdia: "border-positive/40 bg-positive/10 text-positive", desatualizado: "border-warning/40 bg-warning/10 text-warning" }[lanc.status];

  return (
    <div className="space-y-5 px-6 py-6 lg:px-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Provisões</h1>
          <p className="text-sm text-muted-foreground">Férias + 1/3, 13º salário, multa do FGTS, outras provisões e serviços variáveis do escritório.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span role="status" className={`rounded-md border px-2.5 py-1 text-xs font-medium ${corStatus}`}>{rotStatus}</span>
          <Button size="sm" disabled={incluir.isPending || !linhas.length && lanc.status === "fora"} onClick={() => incluir.mutate({ l: lanc, cfg }, { onError: erro, onSuccess: () => toast.success("Provisões incluídas na DRE e nos demais demonstrativos.") })}>
            <RefreshCw className="size-4" />{lanc.status === "fora" ? "Incluir provisões no DRE" : "Atualizar provisões no DRE"}
          </Button>
          {lanc.status !== "fora" ? <BotaoExcluir rotulo="Retirar do DRE" onConfirmar={() => retirar.mutate(undefined, { onError: erro, onSuccess: () => toast.success("Provisões retiradas da DRE.") })} /> : null}
          <LinkImportar tipo={aba === "irpf" ? "irpf" : "provisoes"} rotulo={aba === "irpf" ? "Importar clientes de IRPF" : "Importar planilha"} />
        </div>
      </div>

      <nav aria-label="Tipos de provisão" className="flex flex-wrap gap-1 border-b">
        {ABAS_PROVISOES.map((a) => (
          <Link key={a.id} to="/provisoes" search={{ aba: a.id }} aria-current={aba === a.id ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${aba === a.id ? "border-primary font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{a.label}</Link>
        ))}
      </nav>

      {aba === "pessoal" || aba === "outras" ? <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm font-medium">Mês das provisões
          <select aria-label="Mês das provisões" value={mesEdicao} onChange={(e) => setMesEscolhido(e.target.value)} className="num h-9 rounded-md border bg-background px-3 text-sm">
            <option value="padrao">Valores padrão</option>{meses.map((m) => <option key={m.k} value={m.k}>{m.rotulo}</option>)}
          </select>
        </label>
        <LinkImportar tipo="provisoes_mensais" rotulo="Importar ajustes mensais" />
      </div> : null}
      {aba === "resumo" ? <Resumo linhas={linhas} cols={cols} status={lanc.status} /> : null}
      {aba === "pessoal" ? <Pessoal saidas={sai.data.filter(ehColaborador)} provs={provs} salvar={salvar} mes={mesEdicao} custo={(s) => (mesCusto ? valorSaidaProjetado(s, mesCusto, cfg, h) : 0)} rotMes={mesCusto ? formatarMes(mesCusto.ano, mesCusto.mes) : ""} /> : null}
      {aba === "outras" ? <Outras provs={provs} mes={mesEdicao} meses={meses} salvar={salvar} excluir={excluir} /> : null}
      {aba === "periciais" ? <Servicos tipo="pericial" provs={provs} meses={meses} equipe={equipe} salvar={salvar} excluir={excluir} mesPadrao={mesRef ? chaveMes(mesRef) : meses[0]?.k} /> : null}
      {aba === "societarios" ? <Servicos tipo="societario" provs={provs} meses={meses} equipe={equipe} salvar={salvar} excluir={excluir} mesPadrao={mesRef ? chaveMes(mesRef) : meses[0]?.k} /> : null}
      {aba === "relatorio" ? <RelatorioProvisoes movs={movs} /> : null}
      {aba === "irpf" ? <Servicos tipo="irpf" provs={provs} meses={meses} equipe={equipe} salvar={salvar} excluir={excluir} mesPadrao={mesRef ? chaveMes(mesRef) : meses[0]?.k} /> : null}
    </div>
  );
}

/* ---------------- campos ---------------- */
function Num({ rotulo, valor, onSalvar, placeholder, disabled, className = "" }: { rotulo: string; valor: number | null; onSalvar: (n: number | null) => void; placeholder?: string; disabled?: boolean; className?: string }) {
  const [t, setT] = useState<string | null>(null);
  return (
    <Input aria-label={rotulo} inputMode="decimal" disabled={disabled} placeholder={placeholder} className={`num h-8 w-28 text-right ${className}`}
      value={t ?? (valor == null ? "" : formatarNumero(valor))} onChange={(e) => setT(e.target.value)}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      onBlur={() => {
        if (t == null) return;
        const n = t.trim() === "" ? null : paraNumero(t);
        setT(null);
        if (t.trim() !== "" && n == null) return void toast.error("Informe um número, por exemplo 1.234,56.");
        if (n !== valor) onSalvar(n);
      }} />
  );
}
function Txt({ rotulo, valor, onSalvar, placeholder, lista, largura = "w-56" }: { rotulo: string; valor: string; onSalvar: (v: string) => void; placeholder?: string; lista?: string; largura?: string }) {
  const [t, setT] = useState<string | null>(null);
  return (
    <Input aria-label={rotulo} list={lista} placeholder={placeholder} className={`h-8 ${largura}`} value={t ?? valor} onChange={(e) => setT(e.target.value)}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      onBlur={() => { if (t == null) return; const v = t.trim(); setT(null); if (v !== valor) onSalvar(v); }} />
  );
}
function SelMes({ rotulo, valor, meses, onSalvar, vazio }: { rotulo: string; valor: string | null; meses: Mes[]; onSalvar: (k: string | null) => void; vazio?: string }) {
  return (
    <select aria-label={rotulo} value={valor ?? ""} onChange={(e) => onSalvar(e.target.value || null)} className="num h-8 rounded-md border bg-background px-2 text-sm">
      {vazio ? <option value="">{vazio}</option> : null}
      {valor && !meses.some((m) => m.k === valor) ? <option value={valor}>{`${valor.slice(5, 7)}/${valor.slice(0, 4)} (fora do período)`}</option> : null}
      {meses.map((m) => <option key={m.k} value={m.k}>{m.rotulo}</option>)}
    </select>
  );
}
const Tabela = ({ children }: { children: React.ReactNode }) => <div className="overflow-x-auto rounded-lg border bg-card"><table className="w-full text-sm">{children}</table></div>;
const Cab = ({ children }: { children: React.ReactNode }) => <thead><tr className="border-b bg-primary/10 text-xs uppercase tracking-wide text-muted-foreground">{children}</tr></thead>;

/* ---------------- resumo ---------------- */
function Resumo({ linhas, cols, status }: { linhas: LinhaProvisao[]; cols: Coluna[]; status: string }) {
  const tot = (ls: LinhaProvisao[]) => cols.map((c) => ls.reduce((t, l) => t + soma(l, c), 0));
  const pes = linhas.filter((l) => l.grupo === "pessoal");
  const porTipo = ["Férias + 1/3", "13º Salário", "Multa FGTS 40%"].map((r) => ({ nome: r, v: tot(pes.filter((l) => l.nome.startsWith(r))) }));
  const outras = linhas.filter((l) => l.grupo === "outras"), recServ = linhas.filter((l) => l.grupo === "servicos" && l.lado === "E"), custos = linhas.filter((l) => l.grupo === "servicos" && l.lado === "S");
  const desp = tot(linhas.filter((l) => l.lado === "S")), receita = tot(linhas.filter((l) => l.lado === "E")), recServTot = tot(recServ);
  const sinalOutra = (l: LinhaProvisao) => (l.lado === "E" ? 1 : -1);
  const totalOutras = cols.map((c) => outras.reduce((t, l) => t + soma(l, c) * sinalOutra(l), 0));
  const secoes: { titulo: string; itens: { nome: string; v: number[] }[]; total?: { nome: string; v: number[] } }[] = [
    { titulo: "Provisões de pessoal", itens: porTipo, total: { nome: "Total de pessoal", v: tot(pes) } },
    { titulo: "Outras provisões", itens: outras.map((l) => ({ nome: l.nome, v: tot([l]).map((x) => x * sinalOutra(l)) })), total: { nome: "Total de outras provisões", v: totalOutras } },
    { titulo: "Serviços variáveis", itens: [...recServ.map((l) => ({ nome: `Receita · ${l.nome}`, v: tot([l]) })), ...custos.map((l) => ({ nome: l.nome, v: tot([l]).map((x) => -x) }))], total: { nome: "Líquido do escritório", v: recServTot.map((x, i) => x - (tot(custos)[i] ?? 0)) } },
  ];
  const Linha = ({ nome, v, forte }: { nome: string; v: number[]; forte?: boolean }) => (
    <tr className={`border-t ${forte ? "bg-primary/5 font-semibold" : ""}`}>
      <td className={`sticky left-0 bg-card px-3 py-2 ${forte ? "" : "pl-6"}`}>{nome}</td>
      {v.map((x, i) => <td key={i} className="num px-3 py-2 text-right">{formatarNumero(x)}</td>)}
      <td className="num px-3 py-2 text-right font-medium">{formatarNumero(v.reduce((a, b) => a + b, 0))}</td>
    </tr>
  );
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {status === "fora" ? "As provisões abaixo ainda não entram na DRE. Use “Incluir provisões no DRE” para levá-las à DRE e aos demais demonstrativos."
          : status === "emdia" ? "Estes valores já estão na DRE e nos demais demonstrativos."
          : "As provisões mudaram depois da última inclusão. Use “Atualizar provisões no DRE” para a DRE mostrar estes valores."}
      </p>
      <Tabela>
        <Cab><th className={`sticky left-0 min-w-64 bg-card ${thE} text-foreground`}>Provisão</th>{cols.map((c) => <th key={c.chave} className={th}>{c.rotulo}</th>)}<th className={`${th} text-foreground`}>Total</th></Cab>
        <tbody>
          {secoes.map((s) => (
            <SecaoResumo key={s.titulo} titulo={s.titulo} n={cols.length + 2}>
              {s.itens.length ? s.itens.map((i) => <Linha key={i.nome} nome={i.nome} v={i.v} />) : <tr className="border-t"><td colSpan={cols.length + 2} className="px-6 py-2 text-muted-foreground">Nada lançado.</td></tr>}
              {s.total ? <Linha nome={s.total.nome} v={s.total.v} forte /> : null}
            </SecaoResumo>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-primary/40 font-semibold"><td className="sticky left-0 bg-card px-3 py-2">Despesas provisionadas</td>{desp.map((x, i) => <td key={i} className="num px-3 py-2 text-right">{formatarNumero(x)}</td>)}<td className="num px-3 py-2 text-right">{formatarNumero(desp.reduce((a, b) => a + b, 0))}</td></tr>
          <tr className="border-t font-semibold"><td className="sticky left-0 bg-card px-3 py-2">Receitas provisionadas</td>{receita.map((x, i) => <td key={i} className="num px-3 py-2 text-right">{formatarNumero(x)}</td>)}<td className="num px-3 py-2 text-right">{formatarNumero(receita.reduce((a, b) => a + b, 0))}</td></tr>
          <tr className="border-t bg-primary/5 font-semibold text-primary"><td className="sticky left-0 bg-card px-3 py-2">Efeito no resultado</td>{receita.map((x, i) => <td key={i} className="num px-3 py-2 text-right">{formatarNumero(x - (desp[i] ?? 0))}</td>)}<td className="num px-3 py-2 text-right">{formatarNumero(receita.reduce((a, b) => a + b, 0) - desp.reduce((a, b) => a + b, 0))}</td></tr>
        </tfoot>
      </Tabela>
    </div>
  );
}
function SecaoResumo({ titulo, n, children }: { titulo: string; n: number; children: React.ReactNode }) {
  return <><tr className="border-t bg-muted/50"><td colSpan={n} className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{titulo}</td></tr>{children}</>;
}

/* ---------------- pessoal ---------------- */
type Saida = NonNullable<ReturnType<typeof useLista<"saidas">>["data"]>[number];
const TIPOS_PES = [
  { campo: "ferias", valor: "valor_ferias", rotulo: "Férias + 1/3", aliq: ALIQUOTAS.ferias },
  { campo: "decimo", valor: "valor_decimo", rotulo: "13º salário", aliq: ALIQUOTAS.decimo },
  { campo: "fgts", valor: "valor_fgts", rotulo: "Multa FGTS 40%", aliq: ALIQUOTAS.fgts },
] as const;

function Pessoal({ saidas, provs, salvar, custo, rotMes, mes }: { mes: string; saidas: Saida[]; provs: Provisao[]; salvar: Salvar; custo: (s: Saida) => number; rotMes: string }) {
  const colab = saidas.filter((s, i) => saidas.findIndex((x) => mesmoNome(x.descricao, s.descricao)) === i).sort((a, b) => (a.categoria ?? "").localeCompare(b.categoria ?? "", "pt-BR") || a.descricao.localeCompare(b.descricao, "pt-BR"));
  const custoDe = (s: Saida) => saidas.filter((x) => mesmoNome(x.descricao, s.descricao)).reduce((t, x) => t + custo(x), 0);
  const linha = (s: Saida, patch: Partial<Provisao>): NovaProvisao => {
    const { id, ...r } = regraColaborador(s, provs);
    return id ? { id, tipo: "pessoal", ...patch } : { ...r, tipo: "pessoal", descricao: s.descricao.trim(), ...patch };
  };
  let totalGeral = 0;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Colaboradores vêm das saídas do escritório de funcionários, estagiários, sócios e terceiristas. Marque quem gera cada provisão; o valor é calculado sobre o custo do mês
        (férias + 1/3 = 11,11%; 13º = 8,33%; multa = 40% do FGTS de 8% = 3,2%). Digite um valor para substituir o cálculo; apague para voltar ao automático.
      </p>
      <Tabela>
        <Cab>
          <th className={thE}>Colaborador</th><th className={thE}>Categoria</th><th className={th}>Custo em {rotMes}</th>
          {TIPOS_PES.map((t) => {
            const todos = colab.length > 0 && colab.every((s) => regraColaborador(s, provs)[t.campo]);
            return (
              <th key={t.campo} className={thE}>
                <label className="flex items-center gap-2"><input type="checkbox" aria-label={`Marcar todos em ${t.rotulo}`} checked={todos} onChange={() => salvar(colab.map((s) => linha(s, { [t.campo]: !todos })))} />{t.rotulo}</label>
              </th>
            );
          })}
          <th className={th}>Provisão no mês</th>
        </Cab>
        <tbody>
          {colab.length === 0 ? <tr><td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">Nenhuma saída do escritório nas categorias de pessoal. Cadastre os colaboradores em Cadastro › Saídas do escritório.</td></tr> : null}
          {colab.map((s) => {
            const r = regraColaborador(s, provs), c = custoDe(s), p = provs.find((x) => x.id === r.id);
            let total = 0;
            const celulas = TIPOS_PES.map((t) => {
              const mensal = ajustesMensais(p)[mes]?.[t.campo];
              const auto = r[t.valor] ?? c * t.aliq, v = valorPessoalMes(p, t.campo, mes, c);
              if (r[t.campo] && c) total += v;
              return (
                <td key={t.campo} className={td}>
                  <span className="flex items-center gap-2">
                    <input type="checkbox" aria-label={`${t.rotulo} de ${s.descricao}`} checked={r[t.campo]} onChange={() => salvar([linha(s, { [t.campo]: !r[t.campo] })])} />
                    <Num rotulo={`Valor de ${t.rotulo} de ${s.descricao}`} valor={mes === "padrao" ? r[t.valor] : mensal ?? null} placeholder={formatarNumero(auto)} disabled={!r[t.campo]} onSalvar={(n) => { if (n != null && n < 0) return void toast.error("A provisão de pessoal não pode ser negativa."); salvar([linha(s, mes === "padrao" ? { [t.valor]: n } : { valores_mensais: ajustarMes(p, mes, t.campo, n) })]); }} />
                  </span>
                </td>
              );
            });
            totalGeral += total;
            return <tr key={s.id} className="border-t"><td className={td}>{s.descricao}</td><td className={`${td} text-muted-foreground`}>{s.categoria ?? "—"}</td><td className={tdN}>{formatarNumero(c)}</td>{celulas}<td className={`${tdN} font-medium`}>{formatarNumero(total)}</td></tr>;
          })}
        </tbody>
        <tfoot><tr className="border-t-2 border-primary/40 bg-primary/5 font-semibold text-primary"><td className={td} colSpan={6}>Total provisionado em {rotMes}</td><td className={tdN}>{formatarNumero(totalGeral)}</td></tr></tfoot>
      </Tabela>
    </div>
  );
}

/* ---------------- outras provisões ---------------- */
function ValorOutra({ rotulo, valor, positiva, onSalvar }: { rotulo: string; valor: number; positiva: boolean; onSalvar: (valor: number, positiva: boolean) => void }) {
  const [t, setT] = useState<string | null>(null);
  const abs = Math.abs(valor);
  return (
    <Input aria-label={rotulo} inputMode="decimal" className={`num h-8 w-28 text-right ${positiva ? "text-positive" : "text-negative"}`}
      value={t ?? formatarNumero(abs)} onChange={(e) => setT(e.target.value)}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      onBlur={() => {
        if (t == null) return;
        const bruto = t.trim(), n = bruto === "" ? 0 : paraNumero(bruto);
        setT(null);
        if (bruto !== "" && n == null) return void toast.error("Informe um número, por exemplo 1.234,56 ou -500,00.");
        const pos = bruto.startsWith("-") ? false : bruto.startsWith("+") ? true : positiva;
        const final = (n ?? 0) === 0 ? 0 : (pos ? 1 : -1) * Math.abs(n ?? 0);
        if (final !== valor || pos !== positiva) onSalvar(final, pos);
      }} />
  );
}

function Outras({ provs, meses, salvar, excluir, mes }: { mes: string; provs: Provisao[]; meses: Mes[]; salvar: Salvar; excluir: (id: string) => void }) {
  const itens = provs.filter((p) => p.tipo === "outra");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Provisões livres, positivas (entrada) ou negativas (saída), com valor por mês e vigência.</p>
        <Button size="sm" onClick={() => salvar([{ tipo: "outra", processo: "negativa" }])}><Plus className="size-4" />Adicionar provisão</Button>
      </div>
      <Tabela>
        <Cab><th className={thE}>Descrição</th><th className={thE}>Tipo</th><th className={th}>Valor padrão</th>{mes !== "padrao" ? <th className={th}>Valor em {meses.find((m) => m.k === mes)?.rotulo}</th> : null}<th className={thE}>Início</th><th className={thE}>Fim</th><th /></Cab>
        <tbody>
          {itens.length === 0 ? <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">Nenhuma outra provisão cadastrada.</td></tr> : null}
          {itens.map((p, i) => {
            const pos = outraEhPositiva(p), val = Number(p.valor);
            const trocar = (novaPos: boolean) => salvar([{ id: p.id, tipo: p.tipo, processo: novaPos ? "positiva" : "negativa", valor: val === 0 ? 0 : (novaPos ? 1 : -1) * Math.abs(val) }]);
            return (
              <tr key={p.id} className="border-t">
                <td className={td}><Txt rotulo={`Descrição da provisão ${i + 1}`} valor={p.descricao} placeholder="Descrição" largura="w-72" onSalvar={(v) => salvar([{ id: p.id, tipo: p.tipo, descricao: v }])} /></td>
                <td className={td}>
                  <div role="group" aria-label={`Tipo da provisão ${i + 1}`} className="inline-flex rounded-md border bg-muted/40 p-0.5 text-xs">
                    <button type="button" aria-pressed={pos} onClick={() => !pos && trocar(true)} className={`whitespace-nowrap rounded px-2 py-1 font-medium transition ${pos ? "bg-positive/15 text-positive" : "text-muted-foreground hover:text-foreground"}`}>+ Positiva</button>
                    <button type="button" aria-pressed={!pos} onClick={() => pos && trocar(false)} className={`whitespace-nowrap rounded px-2 py-1 font-medium transition ${!pos ? "bg-negative/15 text-negative" : "text-muted-foreground hover:text-foreground"}`}>− Negativa</button>
                  </div>
                </td>
                <td className={`${td} text-right`}><ValorOutra rotulo={`Valor por mês da provisão ${i + 1}`} valor={val} positiva={pos} onSalvar={(v, novaPos) => salvar([{ id: p.id, tipo: p.tipo, valor: v, processo: novaPos ? "positiva" : "negativa" }])} /></td>
                {mes !== "padrao" ? <td className={td}><Num rotulo={`Valor mensal da provisão ${i + 1}`} valor={ajustesMensais(p)[mes]?.valor ?? null} placeholder={formatarNumero(val)} onSalvar={(v) => salvar([{ id: p.id, tipo: p.tipo, valores_mensais: ajustarMes(p, mes, "valor", v) }])} /></td> : null}
                <td className={td}><SelMes rotulo={`Início da provisão ${i + 1}`} valor={p.inicio} meses={meses} vazio="Desde o início" onSalvar={(k) => salvar([{ id: p.id, tipo: p.tipo, inicio: k }])} /></td>
                <td className={td}><SelMes rotulo={`Fim da provisão ${i + 1}`} valor={p.fim} meses={meses} vazio="Sem fim" onSalvar={(k) => salvar([{ id: p.id, tipo: p.tipo, fim: k }])} /></td>
                <td className={`${td} text-right`}><BotaoExcluir onConfirmar={() => excluir(p.id)} /></td>
              </tr>
            );
          })}
        </tbody>
      </Tabela>
    </div>
  );
}

/* ---------------- serviços variáveis ---------------- */
const DEF: Record<TipoServico, { nome: string; cliente: string; novo: string; texto: string }> = {
  pericial: { nome: "cálculo pericial", cliente: "Cliente / processo", novo: "Adicionar cálculo", texto: "Cálculos periciais: valor cobrado, valor pago ao terceirista e líquido do escritório." },
  societario: { nome: "ato societário", cliente: "Empresa", novo: "Adicionar ato", texto: "Alterações contratuais, aberturas e baixas feitas por pessoa de fora da equipe: valor cobrado, valor do terceirista e líquido do escritório. O nome é livre e editável." },
  irpf: { nome: "declaração", cliente: "Cliente", novo: "Adicionar cliente", texto: "Declarações de imposto de renda pessoa física: honorário de cada cliente, funcionário do escritório responsável e comissão paga." },
};
const PROCESSOS = ["Abertura", "Alteração Contratual", "Baixa"];

function Servicos({ tipo, provs, meses, equipe, salvar, excluir, mesPadrao }: { tipo: TipoServico; provs: Provisao[]; meses: Mes[]; equipe: string[]; salvar: Salvar; excluir: (id: string) => void; mesPadrao: string | undefined }) {
  const d = DEF[tipo], irpf = tipo === "irpf";
  const [filtros, setFiltros] = useState({ ...FILTROS_IRPF_VAZIOS });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [respLote, setRespLote] = useState("");
  const [pctLote, setPctLote] = useState("");
  const [situacaoLote, setSituacaoLote] = useState("");
  const [valorLote, setValorLote] = useState("");
  const [pdfOcupado, setPdfOcupado] = useState(false);
  const todos = provs.filter((p) => p.tipo === tipo).sort((a, b) => (a.inicio ?? "").localeCompare(b.inicio ?? "") || a.created_at.localeCompare(b.created_at) || a.descricao.localeCompare(b.descricao, "pt-BR"));
  const itens = filtrarClientesIrpf(todos, filtros, provs);
  const marcados = todos.filter((p) => sel.has(p.id));
  const visiveisMarcados = itens.filter((p) => sel.has(p.id));
  const responsaveis = [...new Set(todos.map((p) => p.comissionado?.trim()).filter((x): x is string => Boolean(x)))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const situacoes = [...new Set(todos.map((p) => p.processo?.trim()).filter((x): x is string => Boolean(x)))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const temFiltros = JSON.stringify(filtros) !== JSON.stringify(FILTROS_IRPF_VAZIOS);
  const mudarFiltro = <K extends keyof FiltrosIrpf>(campo: K, valor: FiltrosIrpf[K]) => setFiltros((atual) => ({ ...atual, [campo]: valor }));
  const alternar = (id: string) => setSel((v) => { const n = new Set(v); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const alternarVisiveis = () => setSel((atual) => {
    const n = new Set(atual), remover = visiveisMarcados.length === itens.length;
    for (const p of itens) { if (remover) n.delete(p.id); else n.add(p.id); }
    return n;
  });
  const aplicarLote = (patch: Partial<Provisao>) => { salvar(marcados.map((p) => ({ id: p.id, tipo: p.tipo, ...patch }))); setSel(new Set()); };
  const aplicarNumeroLote = (campo: "percentual" | "valor") => {
    const texto = campo === "percentual" ? pctLote : valorLote;
    if (campo === "valor" && !texto.trim()) return void toast.error("Digite o honorário que será aplicado aos selecionados.");
    const n = texto.trim() ? paraNumero(texto) : null;
    if (texto.trim() && n == null) return void toast.error("Informe um número, por exemplo 100,00 ou 30.");
    aplicarLote({ [campo]: n });
    if (campo === "percentual") setPctLote(""); else setValorLote("");
  };
  const fazerPdf = async (selecionados: boolean) => {
    const dados = selecionados ? marcados : itens;
    if (!dados.length) return void toast.error("Nenhum cliente para incluir no PDF.");
    setPdfOcupado(true);
    try {
      const escopo = selecionados ? "Clientes selecionados" : `Lista filtrada · ${descricaoFiltrosIrpf(filtros)}`;
      await baixarListaIrpf(dados, provs, escopo, `clientes-irpf-${selecionados ? "selecionados" : "filtrados"}-${new Date().toISOString().slice(0, 10)}.pdf`);
      toast.success("PDF da lista de IRPF gerado.");
    } catch (e) { erroPdf(e); } finally { setPdfOcupado(false); }
  };
  const erroPdf = (e: unknown) => toast.error(e instanceof Error ? e.message : "Não foi possível gerar o PDF.");
  const pctEquipe = (nome: string) => provs.find((x) => x.tipo === "equipe" && mesmoNome(x.descricao, nome));
  const tValor = itens.reduce((t, p) => t + Number(p.valor), 0), tCusto = itens.reduce((t, p) => t + custoServico(p, provs), 0);
  const nCols = (tipo === "societario" ? 1 : 0) + 7 + (irpf ? 3 : 0);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{d.texto}</p>
        <div className="flex flex-wrap gap-2">
          {irpf ? <Button size="sm" variant="outline" disabled={pdfOcupado || !itens.length} onClick={() => void fazerPdf(false)}><Download className="size-4" />{pdfOcupado ? "Gerando PDF…" : "PDF da lista filtrada"}</Button> : null}
          <Button size="sm" onClick={() => salvar([{ tipo, inicio: mesPadrao ?? null, fim: mesPadrao ?? null }])}><Plus className="size-4" />{d.novo}</Button>
        </div>
      </div>
      {irpf ? (
        <section aria-label="Equipe e comissão" className="rounded-lg border bg-card px-4 py-3">
          <h2 className="text-sm font-semibold">Funcionários e % de comissão</h2>
          <p className="mb-2 text-xs text-muted-foreground">Somente funcionários do escritório podem receber comissão. O percentual de cada um vale para os clientes dele, salvo quando o cliente tiver um percentual próprio.</p>
          {equipe.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum funcionário cadastrado nas saídas do escritório com a categoria Funcionário.</p> : null}
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {equipe.map((nome) => {
              const eq = pctEquipe(nome);
              return <label key={nome} className="flex items-center gap-2 text-sm">{nome}<Num rotulo={`% de comissão de ${nome}`} valor={eq?.percentual == null ? null : Number(eq.percentual)} placeholder="0,00" onSalvar={(n) => salvar([eq ? { id: eq.id, tipo: "equipe", percentual: n } : { tipo: "equipe", descricao: nome, percentual: n }])} /><span className="text-muted-foreground">%</span></label>;
            })}
          </div>
        </section>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {!irpf ? <Input aria-label="Buscar" placeholder="Buscar cliente, responsável ou situação…" value={filtros.busca} onChange={(e) => mudarFiltro("busca", e.target.value)} className="h-8 w-72" /> : <p className="text-xs text-muted-foreground">Use os ícones de filtro nos cabeçalhos das colunas.</p>}
        <span className="text-xs text-muted-foreground">{itens.length} de {todos.length}</span>
        {irpf && temFiltros ? <Button size="sm" variant="ghost" onClick={() => setFiltros({ ...FILTROS_IRPF_VAZIOS })}><FilterX className="size-4" />Limpar filtros</Button> : null}
      </div>
      {irpf && marcados.length ? (
        <section aria-label="Alterar selecionados" className="space-y-3 rounded-lg border bg-card px-4 py-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h2 className="font-semibold">Alteração em lote</h2><p className="text-xs text-muted-foreground">{marcados.length} {marcados.length === 1 ? "cliente selecionado" : "clientes selecionados"}; cada campo só muda ao clicar em aplicar.</p></div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={pdfOcupado} onClick={() => void fazerPdf(true)}><Download className="size-4" />PDF dos selecionados</Button>
              <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}>Limpar seleção</Button>
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-xs text-muted-foreground">Responsável
              <span className="flex gap-1"><select aria-label="Responsável dos selecionados" value={respLote} onChange={(e) => setRespLote(e.target.value)} className="h-8 max-w-48 rounded-md border bg-background px-2 text-sm text-foreground">
                <option value="">Escolher…</option><option value={SEM_RESPONSAVEL}>Remover responsável</option>{equipe.map((x) => <option key={x} value={x}>{x}</option>)}
              </select><Button size="sm" variant="outline" disabled={!respLote} onClick={() => { aplicarLote({ comissionado: respLote === SEM_RESPONSAVEL ? null : respLote }); setRespLote(""); }}>Aplicar</Button></span>
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">Mês da declaração
              <SelMes rotulo="Mês dos selecionados" valor={null} meses={meses} vazio="Escolher…" onSalvar={(k) => { if (k) aplicarLote({ inicio: k, fim: k }); }} />
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">% de comissão (vazio = equipe)
              <span className="flex gap-1"><Input aria-label="Percentual dos selecionados" inputMode="decimal" placeholder="Ex.: 30" value={pctLote} onChange={(e) => setPctLote(e.target.value)} className="num h-8 w-24 text-right" /><Button size="sm" variant="outline" onClick={() => aplicarNumeroLote("percentual")}>Aplicar</Button></span>
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">Situação (vazio = limpar)
              <span className="flex gap-1"><Input aria-label="Situação dos selecionados" placeholder="Ex.: Concluído" value={situacaoLote} onChange={(e) => setSituacaoLote(e.target.value)} className="h-8 w-40" /><Button size="sm" variant="outline" onClick={() => { aplicarLote({ processo: situacaoLote.trim() || null }); setSituacaoLote(""); }}>Aplicar</Button></span>
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">Honorário por cliente
              <span className="flex gap-1"><Input aria-label="Honorário dos selecionados" inputMode="decimal" placeholder="Ex.: 500,00" value={valorLote} onChange={(e) => setValorLote(e.target.value)} className="num h-8 w-28 text-right" /><Button size="sm" variant="outline" onClick={() => aplicarNumeroLote("valor")}>Aplicar</Button></span>
            </label>
          </div>
        </section>
      ) : null}
      <datalist id="lista-processos">{PROCESSOS.map((p) => <option key={p} value={p} />)}</datalist>
      <datalist id="lista-equipe">{equipe.map((p) => <option key={p} value={p} />)}</datalist>
      <Tabela>
        <Cab>
          {irpf ? <>
            <th className="px-3 py-2"><input type="checkbox" aria-label="Selecionar todos os filtrados" checked={itens.length > 0 && visiveisMarcados.length === itens.length} onChange={alternarVisiveis} /></th>
            <FiltroTextoIrpf titulo="Cliente" valor={filtros.cliente} onChange={(v) => mudarFiltro("cliente", v)} />
            <FiltroOpcaoIrpf titulo="Situação" valor={filtros.situacao} onChange={(v) => mudarFiltro("situacao", v)} todos="Todas as situações" opcoes={[{ valor: SEM_SITUACAO, rotulo: "Sem situação" }, ...situacoes.map((x) => ({ valor: x, rotulo: x }))]} />
            <FiltroOpcaoIrpf titulo="Mês" valor={filtros.mes} onChange={(v) => mudarFiltro("mes", v)} todos="Todos os meses" opcoes={meses.map((m) => ({ valor: m.k, rotulo: m.rotulo }))} />
            <FiltroNumeroIrpf titulo="Valor" min={filtros.valorMin} max={filtros.valorMax} onMin={(v) => mudarFiltro("valorMin", v)} onMax={(v) => mudarFiltro("valorMax", v)} ativoExtra={filtros.honorario !== "todos"}>
              <select aria-label="Tipo de honorário" value={filtros.honorario} onChange={(e) => mudarFiltro("honorario", e.target.value as FiltroHonorario)} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="todos">Com e sem honorário</option><option value="com">Somente com honorário</option><option value="sem">Somente sem honorário</option>
              </select>
            </FiltroNumeroIrpf>
            <FiltroOpcaoIrpf titulo="Responsável" valor={filtros.responsavel} onChange={(v) => mudarFiltro("responsavel", v)} todos="Todos os responsáveis" opcoes={[{ valor: SEM_RESPONSAVEL, rotulo: "Sem responsável" }, ...responsaveis.map((x) => ({ valor: x, rotulo: x }))]} />
            <FiltroNumeroIrpf titulo="% comissão" min={filtros.percentualMin} max={filtros.percentualMax} onMin={(v) => mudarFiltro("percentualMin", v)} onMax={(v) => mudarFiltro("percentualMax", v)} />
            <FiltroNumeroIrpf titulo="Comissão" min={filtros.comissaoMin} max={filtros.comissaoMax} onMin={(v) => mudarFiltro("comissaoMin", v)} onMax={(v) => mudarFiltro("comissaoMax", v)} />
            <FiltroNumeroIrpf titulo="Líquido do escritório" min={filtros.liquidoMin} max={filtros.liquidoMax} onMin={(v) => mudarFiltro("liquidoMin", v)} onMax={(v) => mudarFiltro("liquidoMax", v)} />
            <th />
          </> : <>
            {tipo === "societario" ? <th className={thE}>Tipo de processo</th> : null}
            <th className={thE}>{d.cliente}</th><th className={thE}>Mês</th><th className={th}>Valor</th>
            <th className={th}>Valor do terceirista</th><th className={thE}>{tipo === "societario" ? "Comissionado" : "Terceirista"}</th>
            <th className={th}>Líquido do escritório</th><th />
          </>}
        </Cab>
        <tbody>
          {itens.length === 0 ? <tr><td colSpan={nCols} className="px-3 py-6 text-center text-muted-foreground">Nada cadastrado. Use “{d.novo}” ou importe a planilha.</td></tr> : null}
          {itens.map((p, i) => {
            const n = i + 1;
            return (
              <tr key={p.id} className="border-t">
                {irpf ? <td className={td}><input type="checkbox" aria-label={`Selecionar ${p.descricao || `linha ${n}`}`} checked={sel.has(p.id)} onChange={() => alternar(p.id)} /></td> : null}
                {tipo === "societario" ? <td className={td}><Txt rotulo={`Tipo de processo da linha ${n}`} valor={p.processo ?? ""} lista="lista-processos" placeholder="Abertura, alteração…" largura="w-44" onSalvar={(v) => salvar([{ id: p.id, tipo: p.tipo, processo: v || null }])} /></td> : null}
                <td className={td}><Txt rotulo={`${d.cliente} da linha ${n}`} valor={p.descricao} placeholder={d.cliente} onSalvar={(v) => salvar([{ id: p.id, tipo: p.tipo, descricao: v }])} /></td>
                {irpf ? <td className={td}><Txt rotulo={`Situação da linha ${n}`} valor={p.processo ?? ""} placeholder="—" largura="w-32" onSalvar={(v) => salvar([{ id: p.id, tipo: p.tipo, processo: v || null }])} /></td> : null}
                <td className={td}><SelMes rotulo={`Mês da linha ${n}`} valor={p.inicio} meses={meses} onSalvar={(k) => salvar([{ id: p.id, tipo: p.tipo, inicio: k, fim: k }])} /></td>
                <td className={`${td} text-right`}><Num rotulo={`Valor da linha ${n}`} valor={Number(p.valor)} onSalvar={(v) => salvar([{ id: p.id, tipo: p.tipo, valor: v ?? 0 }])} /></td>
                {irpf ? (
                  <>
                    <td className={td}>
                      <select aria-label={`Responsável da linha ${n}`} value={p.comissionado ?? ""} onChange={(e) => salvar([{ id: p.id, tipo: p.tipo, comissionado: e.target.value || null }])} className="h-8 rounded-md border bg-background px-2 text-sm">
                        <option value="">—</option>
                        {p.comissionado && !equipe.some((x) => mesmoNome(x, p.comissionado)) ? <option value={p.comissionado}>{p.comissionado}</option> : null}
                        {equipe.map((x) => <option key={x} value={x}>{x}</option>)}
                      </select>
                    </td>
                    <td className={`${td} text-right`}><Num rotulo={`% de comissão da linha ${n}`} valor={p.percentual == null ? null : Number(p.percentual)} placeholder={formatarNumero(percentualIrpf({ ...p, percentual: null }, provs))} onSalvar={(v) => salvar([{ id: p.id, tipo: p.tipo, percentual: v }])} /></td>
                    <td className={tdN}>{formatarNumero(custoServico(p, provs))}</td>
                  </>
                ) : (
                  <>
                    <td className={`${td} text-right`}><Num rotulo={`Valor do terceirista da linha ${n}`} valor={Number(p.valor_terceiro)} onSalvar={(v) => salvar([{ id: p.id, tipo: p.tipo, valor_terceiro: v ?? 0 }])} /></td>
                    <td className={td}><Txt rotulo={`${tipo === "societario" ? "Comissionado" : "Terceirista"} da linha ${n}`} valor={p.comissionado ?? ""} placeholder="Nome da pessoa, mesmo fora da equipe" largura="w-44" onSalvar={(v) => salvar([{ id: p.id, tipo: p.tipo, comissionado: v || null }])} /></td>
                  </>
                )}
                <td className={`${tdN} font-medium`}>{formatarNumero(liquidoServico(p, provs))}</td>
                <td className={`${td} text-right`}><BotaoExcluir onConfirmar={() => excluir(p.id)} /></td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-primary/40 bg-primary/5 font-semibold text-primary">
            <td className={td} colSpan={tipo === "societario" ? 3 : irpf ? 4 : 2}>Total · {itens.length} {itens.length === 1 ? d.nome : `${d.nome.replace("ato societário", "atos societários").replace("cálculo pericial", "cálculos periciais").replace("declaração", "declarações")}`}</td>
            <td className={tdN}>{formatarBRL(tValor)}</td>
            {irpf ? <><td /><td /><td className={tdN}>{formatarBRL(tCusto)}</td></> : <><td className={tdN}>{formatarBRL(tCusto)}</td><td /></>}
            <td className={tdN}>{formatarBRL(tValor - tCusto)}</td><td />
          </tr>
        </tfoot>
      </Tabela>
    </div>
  );
}
