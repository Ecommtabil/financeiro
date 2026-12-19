import { createFileRoute, Link } from "@tanstack/react-router";
import { Fragment, useEffect, useMemo, useState } from "react";
import { ArrowLeft, FilterX, Pencil } from "lucide-react";
import { z } from "zod";
import { useEditorDemonstrativo } from "@/components/editor-demonstrativo";
import { useArea, usePeriodo } from "@/components/app-shell";
import { ChipDestino } from "@/components/valor";
import { FiltroOpcaoConta, FiltroTextoConta, FiltroValorConta } from "@/components/filtros-contas";
import { RelatorioContasPagar } from "@/components/relatorio-contas";
import { useConfig } from "@/lib/config";
import { useLista } from "@/lib/dados";
import { formatarBRL, formatarMes, normalizarBanco } from "@/lib/format";
import { chaveBaixa, chaveMes, contasDoMes, destinoSaida, mapaBaixas, situacaoConta, type SituacaoConta } from "@/lib/calc";
import { useBaixar, useBaixas, useEstornar } from "@/lib/situacao";
import { toast } from "sonner";
import { BotaoConfirmar } from "@/components/botao-confirmar";
import { Button } from "@/components/ui/button";
import {
  FILTROS_CONTAS_VAZIOS, SEM_BANCO, filtrarContas, filtrarContasPorGrupo, opcoesFiltroContas,
  type FiltrosContas, type LinhaConta, type ModoRelatorioContas,
} from "@/lib/relatorio-contas";
import { cn } from "@/lib/utils";

const contasSearchSchema = z.object({
  vencimento: z.string().default("").catch(""),
  nome: z.string().default("").catch(""),
  detalhe: z.string().default("").catch(""),
  grupo: z.string().default("").catch(""),
  banco: z.string().default("").catch(""),
  destino: z.string().default("").catch(""),
  situacao: z.string().default("").catch(""),
  valorMin: z.string().default("").catch(""),
  valorMax: z.string().default("").catch(""),
  relatorio: z.string().default("data").catch("data"),
  lado: z.string().default("receber").catch("receber"),
  vista: z.string().default("venc").catch("venc"),
});

export const Route = createFileRoute("/_authenticated/contas")({
  validateSearch: contasSearchSchema,
  head: () => ({
    meta: [
      { title: "Contas · Fluxo Escritório & Casa" },
      { name: "description", content: "Contas a receber e a pagar com filtros por coluna, totais filtrados e relatório por data ou categoria." },
      { property: "og:title", content: "Contas · Fluxo Escritório & Casa" },
      { property: "og:description", content: "Contas a receber e a pagar com filtros por coluna, totais filtrados e relatório por data ou categoria." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Contas,
});

type Linha = LinhaConta;
type MudarFiltro = <K extends keyof FiltrosContas>(campo: K, valor: FiltrosContas[K]) => void;
const chaveLinha = (l: Linha) => `${l.tipo}|${l.id}|${l.mes}`;
const rotMes = (k: string) => { const [a, m] = k.split("-").map(Number); return formatarMes(a!, m!); };

function ChipSituacao({ s }: { s: SituacaoConta }) {
  return <span className={cn("chip-base", s === "Baixado" ? "text-positive" : s === "Vencido" ? "text-negative" : "text-muted-foreground")}>{s === "Vencido" ? "Vencida" : s === "Baixado" ? "Baixada" : s}</span>;
}

function Contas() {
  const { horizonte: h, mesesPeriodo } = usePeriodo();
  const { data: cfg } = useConfig();
  const ent = useLista("entradas"), sai = useLista("saidas"), pes = useLista("entradas_pessoais");
  const baixas = useBaixas();
  const [de, setDe] = useState(""), [ate, setAte] = useState("");
  const destino = useArea();
  const [selecao, setSelecao] = useState<Set<string>>(new Set());
  const baixar = useBaixar(), estornar = useEstornar();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const lado: "receber" | "pagar" = search.lado === "pagar" ? "pagar" : "receber";
  const vista: "venc" | "grupo" = search.vista === "grupo" ? "grupo" : "venc";
  const filtros = useMemo<FiltrosContas>(() => ({
    vencimento: search.vencimento, nome: search.nome, detalhe: search.detalhe, grupo: search.grupo,
    banco: search.banco, destino: search.destino, situacao: search.situacao, valorMin: search.valorMin, valorMax: search.valorMax,
  }), [search.vencimento, search.nome, search.detalhe, search.grupo, search.banco, search.destino, search.situacao, search.valorMin, search.valorMax]);
  const modoRelatorio: ModoRelatorioContas = search.relatorio === "categoria" || search.relatorio === "completo" ? search.relatorio : "data";
  const mudarFiltro: MudarFiltro = (campo, valor) => {
    void navigate({ to: ".", replace: true, search: (prev) => ({ ...prev, [campo]: valor }) });
  };
  const limparFiltros = () => {
    void navigate({ to: ".", replace: true, search: (prev) => ({ ...prev, ...FILTROS_CONTAS_VAZIOS }) });
  };
  const limparValores = () => {
    void navigate({ to: ".", replace: true, search: (prev) => ({ ...prev, valorMin: "", valorMax: "" }) });
  };
  const limparDetalhe = () => {
    void navigate({ to: ".", replace: true, search: (prev) => ({ ...prev, grupo: "", detalhe: "" }) });
  };
  const mudarLado = (novo: "receber" | "pagar") => {
    void navigate({ to: ".", replace: true, search: (prev) => ({ ...prev, ...FILTROS_CONTAS_VAZIOS, lado: novo }) });
  };
  const mudarVista = (nova: "venc" | "grupo") => {
    void navigate({ to: ".", replace: true, search: (prev) => ({ ...prev, ...FILTROS_CONTAS_VAZIOS, vista: nova }) });
  };
  useEffect(() => setSelecao(new Set()), [lado, destino]);

  const chaves = useMemo(() => (h ? h.meses.map(chaveMes) : []), [h]);
  useEffect(() => {
    if (!chaves.length) return;
    const doAno = mesesPeriodo.length ? mesesPeriodo.map(chaveMes) : chaves;
    setDe(doAno[0]!); setAte(doAno[doAno.length - 1]!);
  }, [mesesPeriodo, chaves]);

  const linhasBase = useMemo<Linha[]>(() => {
    if (!h || !cfg || !ent.data || !sai.data || !pes.data || !baixas.data || !de) return [];
    const d = { entradas: ent.data, saidas: sai.data, pessoais: pes.data };
    const mb = mapaBaixas(baixas.data);
    const mP = new Map(pes.data.map((p) => [p.id, p]));
    const mE = new Map(ent.data.map((e) => [e.id, e])), mS = new Map(sai.data.map((s) => [s.id, s]));
    const out: Linha[] = [];
    for (const m of h.meses) {
      const k = chaveMes(m);
      if (k < de || k > ate) continue;
      const c = contasDoMes(m, d, cfg, h);
      for (const x of lado === "receber" ? c.receber : c.pagar) {
        const b = mb.get(chaveBaixa(x.tipo, x.id, x.mes));
        let dst: "ESCRITORIO" | "PESSOAL" = "ESCRITORIO", detalhe = "", grupoNome = "";
        if (x.tipo === "entrada") { const e = mE.get(x.id); detalhe = [e?.carteira, e?.grupo].filter(Boolean).join(" · "); grupoNome = e?.grupo?.trim() || "Sem grupo"; }
        else if (x.tipo === "pessoal") { dst = "PESSOAL"; detalhe = "Entrada pessoal"; grupoNome = mP.get(x.id)?.categoria?.trim() || "Entradas pessoais"; }
        else { const s = mS.get(x.id)!; dst = destinoSaida(s); detalhe = [s.categoria, s.pgto].filter(Boolean).join(" · "); grupoNome = s.categoria?.trim() || "Sem categoria"; }
        out.push({ ...x, banco: x.banco ? normalizarBanco(x.banco) : null, exibido: b ? Number(b.valor) : x.valor, situacao: situacaoConta(x, mb), destino: dst, detalhe, grupoNome, baixaId: b?.id ?? null });
      }
    }
    return out
      .filter((l) => l.destino === destino)
      .sort((a, b) => a.mes.localeCompare(b.mes) || (a.dia ?? 99) - (b.dia ?? 99) || a.nome.localeCompare(b.nome, "pt-BR"));
  }, [h, cfg, ent.data, sai.data, pes.data, baixas.data, de, ate, lado, destino]);

  const vistaEf = lado === "receber" ? vista : "venc";
  const linhas = useMemo(() => vistaEf === "grupo" ? filtrarContasPorGrupo(linhasBase, filtros) : filtrarContas(linhasBase, filtros), [linhasBase, filtros, vistaEf]);
  if (!h || !cfg) return <div className="px-6 py-8 text-muted-foreground lg:px-10">Carregando…</div>;

  const soma = (f: (l: Linha) => boolean) => linhas.filter(f).reduce((t, l) => t + l.exibido, 0);
  const ind = [
    ["Total filtrado", soma(() => true)], ["Em aberto", soma((l) => l.situacao === "Em aberto")],
    ["Vencidas", soma((l) => l.situacao === "Vencido")], ["Baixadas", soma((l) => l.situacao === "Baixado")],
  ] as const;
  const selLinhas = linhas.filter((l) => selecao.has(chaveLinha(l)));
  const abertas = selLinhas.filter((l) => !l.baixaId);
  const baixadas = selLinhas.flatMap((l) => (l.baixaId ? [l.baixaId] : []));
  const sel = "rounded-md border bg-card px-2 py-1.5 text-sm text-foreground";
  const toggle = (ativo: boolean) => cn("rounded px-3 py-1.5 text-sm font-medium", ativo ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground");
  const temFiltros = Object.values(filtros).some(Boolean);
  const relatorio = <RelatorioContasPagar key={lado} lado={lado} linhas={linhas} periodo={`${rotMes(de)} a ${rotMes(ate)}`} filtros={filtros} modo={modoRelatorio} onModo={(relatorio) => void navigate({ to: ".", replace: true, search: (prev) => ({ ...prev, relatorio }) })} />;

  return (
    <div className="space-y-5 px-6 py-6 lg:px-10">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-2xl font-semibold">Contas</h1><p className="mt-1 text-sm text-muted-foreground">Todos os lançamentos do período, com baixas, estornos e relatório em PDF.</p></div>
        <Button asChild variant="outline" size="sm"><Link to="/situacao" search={{ aba: lado }}><ArrowLeft className="size-4" />Voltar para Situação atual</Link></Button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-md border bg-card p-0.5">
          <button className={toggle(lado === "receber")} onClick={() => mudarLado("receber")}>A receber</button>
          <button className={toggle(lado === "pagar")} onClick={() => mudarLado("pagar")}>A pagar</button>
        </div>
        {lado === "receber" && (
          <div className="flex rounded-md border bg-card p-0.5">
            <button className={toggle(vista === "venc")} onClick={() => mudarVista("venc")}>Por vencimento</button>
            <button className={toggle(vista === "grupo")} onClick={() => mudarVista("grupo")}>Por grupo</button>
          </div>
        )}
      </div>

      {lado === "pagar" ? relatorio : null}

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-muted-foreground">De<br />
          <select aria-label="Mês inicial" className={sel} value={de} onChange={(e) => { const novo = e.target.value; setDe(novo); if (novo > ate) setAte(novo); }}>{chaves.map((k) => <option key={k} value={k}>{rotMes(k)}</option>)}</select></label>
        <label className="text-xs text-muted-foreground">Até<br />
          <select aria-label="Mês final" className={sel} value={ate} onChange={(e) => setAte(e.target.value)}>{chaves.filter((k) => k >= de).map((k) => <option key={k} value={k}>{rotMes(k)}</option>)}</select></label>
        <span className="pb-2 text-sm text-muted-foreground">{linhas.length} de {linhasBase.length} contas · filtros nos cabeçalhos das colunas</span>
        {temFiltros ? <Button size="sm" variant="ghost" onClick={limparFiltros}><FilterX className="size-4" />Limpar filtros</Button> : null}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {ind.map(([r, v]) => (
          <div key={r} className="surface-card p-4">
            <div className="label-eyebrow">{r}</div>
            <div className={cn("num mt-1 text-xl font-semibold", r === "Vencidas" && v > 0 && "text-negative", r === "Baixadas" && "text-positive")}>{formatarBRL(v)}</div>
          </div>
        ))}
      </div>

      {lado === "receber" ? relatorio : null}

      {vistaEf === "venc" && selLinhas.length > 0 && (
        <div className="surface-card flex flex-wrap items-center gap-3 p-3">
          <span className="text-sm font-medium">{selLinhas.length} selecionada(s) · <span className="num">{formatarBRL(selLinhas.reduce((t, l) => t + l.exibido, 0))}</span></span>
          <BotaoConfirmar disabled={!abertas.length || baixar.isPending} onConfirmar={() => baixar.mutate(abertas, { onSuccess: () => { toast.success(`${abertas.length} conta(s) baixada(s)`); setSelecao(new Set()); }, onError: (e) => toast.error(e.message) })}>
            {lado === "receber" ? "Receber" : "Pagar"} selecionadas ({abertas.length})
          </BotaoConfirmar>
          <BotaoConfirmar disabled={!baixadas.length || estornar.isPending} onConfirmar={() => estornar.mutate(baixadas, { onSuccess: () => { toast.success(`${baixadas.length} baixa(s) estornada(s)`); setSelecao(new Set()); }, onError: (e) => toast.error(e.message) })}>
            Estornar selecionadas ({baixadas.length})
          </BotaoConfirmar>
          <Button size="sm" variant="ghost" onClick={() => setSelecao(new Set())}>Limpar seleção</Button>
        </div>
      )}

      {vistaEf === "venc" ? <PorVencimento linhas={linhas} todasLinhas={linhasBase} lado={lado} selecao={selecao} setSelecao={setSelecao} filtros={filtros} mudarFiltro={mudarFiltro} limparValores={limparValores} limparDetalhe={limparDetalhe} /> : <PorGrupo linhas={linhas} todasLinhas={linhasBase} filtros={filtros} mudarFiltro={mudarFiltro} limparValores={limparValores} />}
    </div>
  );
}

type PropsFiltros = { filtros: FiltrosContas; mudarFiltro: MudarFiltro; todasLinhas: Linha[]; limparValores: () => void };

function PorVencimento({ linhas, todasLinhas, lado, selecao, setSelecao, filtros, mudarFiltro, limparValores, limparDetalhe }: { linhas: Linha[]; lado: "receber" | "pagar"; selecao: Set<string>; setSelecao: (s: Set<string>) => void; limparDetalhe: () => void } & PropsFiltros) {
  const { abrirEditor } = useEditorDemonstrativo();
  const baixar = useBaixar(), estornar = useEstornar();
  const verbo = lado === "receber" ? "Receber" : "Pagar";
  const meses = [...new Set(linhas.map((l) => l.mes))];
  const total = linhas.reduce((t, l) => t + l.exibido, 0);
  const opcoes = useMemo(() => opcoesFiltroContas(todasLinhas), [todasLinhas]);
  const marcar = (ks: string[], on: boolean) => { const n = new Set(selecao); ks.forEach((k) => (on ? n.add(k) : n.delete(k))); setSelecao(n); };
  const todas = linhas.map(chaveLinha);
  const nomeColuna = lado === "receber" ? "Cliente" : "Despesa";
  const detalheColuna = lado === "receber" ? "Carteira · grupo" : "Categoria · pagamento";
  return (
    <div className="surface-card overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr className="border-b">
            <th className="w-8 px-3 py-2"><input type="checkbox" aria-label="Selecionar todas" checked={todas.length > 0 && todas.every((k) => selecao.has(k))} onChange={(e) => marcar(todas, e.target.checked)} /></th>
            <FiltroOpcaoConta titulo="Venc." valor={filtros.vencimento} onChange={(v) => mudarFiltro("vencimento", v)} todos="Todas as datas" opcoes={opcoes.vencimentos} />
            <FiltroTextoConta titulo={nomeColuna} valor={filtros.nome} onChange={(v) => mudarFiltro("nome", v)} />
            <FiltroTextoConta titulo={detalheColuna} valor={filtros.detalhe} onChange={(v) => mudarFiltro("detalhe", v)} grupos={opcoes.grupos} grupo={filtros.grupo} onGrupo={(v) => mudarFiltro("grupo", v)} onLimpar={limparDetalhe} />
            <FiltroOpcaoConta titulo="Banco" valor={filtros.banco} onChange={(v) => mudarFiltro("banco", v)} todos="Todos os bancos" opcoes={[{ valor: SEM_BANCO, rotulo: "Sem banco" }, ...opcoes.bancos.map((banco) => ({ valor: banco, rotulo: banco }))]} />
            <FiltroOpcaoConta titulo="Destino" valor={filtros.destino} onChange={(v) => mudarFiltro("destino", v)} todos="Todos" opcoes={[{ valor: "ESCRITORIO", rotulo: "Escritório" }, { valor: "PESSOAL", rotulo: "Pessoal" }]} />
            <FiltroOpcaoConta titulo="Situação" valor={filtros.situacao} onChange={(v) => mudarFiltro("situacao", v)} todos="Todas" opcoes={[{ valor: "Em aberto", rotulo: "Em aberto" }, { valor: "Vencido", rotulo: "Vencidas" }, { valor: "Baixado", rotulo: "Baixadas" }]} />
            <FiltroValorConta min={filtros.valorMin} max={filtros.valorMax} onMin={(v) => mudarFiltro("valorMin", v)} onMax={(v) => mudarFiltro("valorMax", v)} onLimpar={limparValores} />
            <th className="bg-secondary/50 px-3 py-3 text-left">Baixa</th>
          </tr>
        </thead>
        <tbody>
          {!linhas.length && <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">Nenhuma conta neste período com esses filtros. Ajuste ou limpe os filtros acima.</td></tr>}
          {meses.map((k) => {
            const doMes = linhas.filter((l) => l.mes === k);
            const ksMes = doMes.map(chaveLinha);
            const m = k.split("-")[1];
            let diaAnt: number | null | undefined;
            return (
              <Fragment key={k}>
                <tr className="bg-muted/50">
                  <td className="px-3 py-2"><input type="checkbox" aria-label={`Selecionar ${rotMes(k)}`} checked={ksMes.length > 0 && ksMes.every((x) => selecao.has(x))} onChange={(e) => marcar(ksMes, e.target.checked)} /></td>
                  <td colSpan={8} className="px-3 py-2 font-semibold">{rotMes(k)}</td></tr>
                {doMes.map((l) => {
                  const novoDia = l.dia !== diaAnt; diaAnt = l.dia;
                  const ck = chaveLinha(l);
                  return (
                    <tr key={ck} className={cn("border-b last:border-0", novoDia && "border-t", selecao.has(ck) && "bg-primary/5")}>
                      <td className="px-3 py-1.5"><input type="checkbox" aria-label={`Selecionar ${l.nome} ${rotMes(l.mes)}`} checked={selecao.has(ck)} onChange={(e) => marcar([ck], e.target.checked)} /></td>
                      <td className="num px-3 py-1.5">{novoDia ? (l.dia ? `${String(l.dia).padStart(2, "0")}/${m}` : "—") : ""}</td>
                      <td className="px-3 py-1.5"><span className="inline-flex items-center gap-2">{l.nome}<button type="button" className="text-primary" aria-label={`Editar ${l.nome}`} onClick={() => abrirEditor({ id: l.id, tabela: l.tipo === "entrada" ? "entradas" : l.tipo === "pessoal" ? "entradas_pessoais" : "saidas" })}><Pencil className="size-3.5" /></button></span></td>
                      <td className="px-3 py-1.5 text-muted-foreground">{l.detalhe || "—"}</td>
                      <td className="px-3 py-1.5">{l.banco ?? "—"}</td>
                      <td className="px-3 py-1.5"><ChipDestino destino={l.destino} /></td>
                      <td className="px-3 py-1.5"><ChipSituacao s={l.situacao} /></td>
                      <td className="num px-3 py-1.5 text-right">{formatarBRL(l.exibido)}</td>
                      <td className="whitespace-nowrap px-3 py-1.5">{l.baixaId
                        ? <BotaoConfirmar disabled={estornar.isPending} onConfirmar={() => estornar.mutate([l.baixaId!], { onSuccess: () => toast.success(`Baixa de ${l.nome} estornada`), onError: (e) => toast.error(e.message) })}><span aria-label={`Estornar ${l.nome} ${rotMes(l.mes)}`}>Estornar</span></BotaoConfirmar>
                        : <Button size="sm" variant="outline" aria-label={`${verbo} ${l.nome} ${rotMes(l.mes)}`} disabled={baixar.isPending} onClick={() => baixar.mutate([l], { onSuccess: () => toast.success(`${l.nome} · ${rotMes(l.mes)} baixada`), onError: (e) => toast.error(e.message) })}>{verbo}</Button>}</td>
                    </tr>
                  );
                })}
                <tr className="border-b"><td colSpan={7} className="px-3 py-1.5 text-right text-xs text-muted-foreground">Subtotal {rotMes(k)}</td>
                  <td className="num px-3 py-1.5 text-right font-semibold">{formatarBRL(doMes.reduce((t, l) => t + l.exibido, 0))}</td><td /></tr>
              </Fragment>
            );
          })}
          <tr className="bg-muted"><td colSpan={7} className="px-3 py-2 text-right font-semibold">Total filtrado</td>
            <td className="num px-3 py-2 text-right font-bold">{formatarBRL(total)}</td><td /></tr>
        </tbody>
      </table>
    </div>
  );
}

function PorGrupo({ linhas, todasLinhas, filtros, mudarFiltro, limparValores }: { linhas: Linha[] } & PropsFiltros) {
  const meses = [...new Set(todasLinhas.map((l) => l.mes))].filter((k) => !filtros.vencimento || k === filtros.vencimento || filtros.vencimento.startsWith(`${k}|`));
  const grupos = [...new Set(linhas.map((l) => l.grupoNome))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const opcoes = useMemo(() => opcoesFiltroContas(todasLinhas), [todasLinhas]);
  const cel = (g: string | null, k: string | null) => linhas.filter((l) => (g == null || l.grupoNome === g) && (k == null || l.mes === k)).reduce((t, l) => t + l.exibido, 0);
  const situ = (g: string) => {
    const ls = linhas.filter((l) => l.grupoNome === g);
    if (ls.some((l) => l.situacao === "Vencido")) return "Vencido";
    return ls.every((l) => l.situacao === "Baixado") ? "Baixado" : "Em aberto";
  };
  return (
    <div className="surface-card overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b">
            <FiltroOpcaoConta titulo="Grupo" valor={filtros.grupo} onChange={(v) => mudarFiltro("grupo", v)} todos="Todos os grupos" opcoes={opcoes.grupos.map((grupo) => ({ valor: grupo, rotulo: grupo }))} />
            {meses.map((k) => <FiltroOpcaoConta key={k} titulo={rotMes(k)} valor={filtros.vencimento} onChange={(v) => mudarFiltro("vencimento", v)} todos="Todos os meses" opcoes={[...new Set(todasLinhas.map((l) => l.mes))].map((mes) => ({ valor: mes, rotulo: `Somente ${rotMes(mes)}` }))} numerico />)}
            <FiltroValorConta titulo="Total" min={filtros.valorMin} max={filtros.valorMax} onMin={(v) => mudarFiltro("valorMin", v)} onMax={(v) => mudarFiltro("valorMax", v)} onLimpar={limparValores} />
            <FiltroOpcaoConta titulo="Situação" valor={filtros.situacao} onChange={(v) => mudarFiltro("situacao", v)} todos="Todas" opcoes={[{ valor: "Em aberto", rotulo: "Em aberto" }, { valor: "Vencido", rotulo: "Vencidas" }, { valor: "Baixado", rotulo: "Baixadas" }]} />
          </tr>
        </thead>
        <tbody>
          {!linhas.length && <tr><td colSpan={meses.length + 3} className="p-8 text-center text-muted-foreground">Nenhuma conta neste período com esses filtros. Ajuste ou limpe os filtros acima.</td></tr>}
          {grupos.map((g) => (
            <tr key={g} className="border-b">
              <td className="sticky left-0 bg-card px-3 py-1.5">{g}</td>
              {meses.map((k) => <td key={k} className="num px-3 py-1.5 text-right">{cel(g, k) ? formatarBRL(cel(g, k)) : "—"}</td>)}
              <td className="num px-3 py-1.5 text-right font-semibold">{formatarBRL(cel(g, null))}</td>
              <td className="px-3 py-1.5"><ChipSituacao s={situ(g)} /></td>
            </tr>
          ))}
          <tr className="bg-muted font-semibold">
            <td className="sticky left-0 bg-muted px-3 py-2">Total filtrado</td>
            {meses.map((k) => <td key={k} className="num px-3 py-2 text-right">{formatarBRL(cel(null, k))}</td>)}
            <td className="num px-3 py-2 text-right">{formatarBRL(cel(null, null))}</td><td />
          </tr>
        </tbody>
      </table>
    </div>
  );
}
