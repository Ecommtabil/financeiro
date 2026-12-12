import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { FileText, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEditorDemonstrativo } from "@/components/editor-demonstrativo";
import { usePeriodo } from "@/components/app-shell";
import { useConfig } from "@/lib/config";
import { useLista } from "@/lib/dados";
import { chaveMes, totaisHorizonte } from "@/lib/calc";
import { comissoesDoMes, ehComissao } from "@/lib/comissoes";
import { gerarPdfTabela, type LinhaPdf } from "@/lib/relatorio-pdf";
import { formatarBRL, formatarMes, formatarNumero } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/comissoes")({
  head: () => ({
    meta: [
      { title: "Comissões · Fluxo Escritório & Casa" },
      { name: "description", content: "Controle das comissões lançadas na DRE, por mês, mês a mês ou por ano." },
      { property: "og:title", content: "Comissões · Fluxo Escritório & Casa" },
      { property: "og:description", content: "Controle das comissões lançadas na DRE, por mês, mês a mês ou por ano." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Comissoes,
});

type Vista = "ano" | "mes" | "unico";

function Comissoes() {
  const { abrirEditor } = useEditorDemonstrativo();
  const { horizonte: h, periodo, anosPeriodo } = usePeriodo();
  const { data: cfg } = useConfig();
  const ent = useLista("entradas"), sai = useLista("saidas"), pes = useLista("entradas_pessoais");
  const [vista, setVista] = useState<Vista>("mes");
  const [anoMes, setAnoMes] = useState<number | null>(null);
  const [mesSel, setMesSel] = useState("");

  const dados = useMemo(() => (ent.data && sai.data && pes.data ? { entradas: ent.data, saidas: sai.data, pessoais: pes.data } : null), [ent.data, sai.data, pes.data]);
  const porMes = useMemo(() => (h && cfg && dados ? totaisHorizonte(dados, cfg, h) : null), [h, cfg, dados]);

  if (!h || !cfg || !dados || !porMes) return <div className="px-6 py-8 text-muted-foreground lg:px-10">Carregando…</div>;

  const anoEfetivo = anoMes ?? (typeof periodo === "number" ? periodo : anosPeriodo[0]?.ano);
  const anoObj = anosPeriodo.find((a) => a.ano === anoEfetivo) ?? anosPeriodo[0];
  const mesesAno = anoObj?.meses ?? [];
  const mesUnico = mesesAno.find((x) => `${x.ano}-${x.mes}` === mesSel) ?? mesesAno[0];
  const base = vista === "ano"
    ? anosPeriodo.map((a) => ({ chave: `A${a.ano}`, rotulo: a.rotulo, meses: a.meses }))
    : vista === "unico"
      ? (mesUnico ? [{ chave: `${mesUnico.ano}-${mesUnico.mes}`, rotulo: formatarMes(mesUnico.ano, mesUnico.mes), meses: [mesUnico] }] : [])
      : mesesAno.map((m) => ({ chave: `${m.ano}-${m.mes}`, rotulo: formatarMes(m.ano, m.mes), meses: [m] }));

  const cols = base.map((c) => {
    let receita = 0, total = 0;
    const porItem = new Map<string, number>();
    for (const m of c.meses) {
      receita += porMes.get(chaveMes(m))?.E ?? 0;
      for (const l of comissoesDoMes(m, dados, cfg, h)) { porItem.set(l.id, (porItem.get(l.id) ?? 0) + l.valor); total += l.valor; }
    }
    return { ...c, receita, total, porItem };
  });
  const somaCols = (f: (c: (typeof cols)[number]) => number) => cols.reduce((s, c) => s + f(c), 0);
  const receitaT = somaCols((c) => c.receita), totalT = somaCols((c) => c.total);
  const doItem = (id: string) => somaCols((c) => c.porItem.get(id) ?? 0);
  const itens = dados.saidas.filter(ehComissao).sort((a, b) => doItem(b.id) - doItem(a.id) || a.descricao.localeCompare(b.descricao));
  const comValor = itens.filter((s) => doItem(s.id));
  const pct = (v: number, b: number) => (b ? `${formatarNumero((v / b) * 100, 2)}%` : "—");
  const rotPeriodo = vista === "ano" ? anosPeriodo.map((a) => a.rotulo).join(", ") : vista === "unico" ? cols[0]?.rotulo ?? "" : anoObj?.rotulo ?? "";

  const pdf = async () => {
    const linhas: LinhaPdf[] = [
      ...comValor.map((s): LinhaPdf => ({ rotulo: s.descricao, nivel: 0, valores: [...cols.map((c) => c.porItem.get(s.id) ?? 0), doItem(s.id)] })),
      { rotulo: "Total de comissões", nivel: 0, forte: true, valores: [...cols.map((c) => c.total), totalT] },
      { rotulo: "Receita bruta (DRE)", nivel: 0, valores: [...cols.map((c) => c.receita), receitaT] },
    ];
    await gerarPdfTabela({
      titulo: "Relatório de comissões · Escritório", subtitulo: `Período: ${rotPeriodo}`,
      colunas: [...cols.map((c) => c.rotulo), "Total"], linhas,
      arquivo: `comissoes-${rotPeriodo.replace(/[^\w]+/g, "-")}.pdf`,
      extra: { titulo: "Participação na receita", cabecalho: ["Comissionado", "Total", "% da receita"], linhas: [...comValor.map((s) => [s.descricao, formatarNumero(doItem(s.id)), pct(doItem(s.id), receitaT)]), ["Total", formatarNumero(totalT), pct(totalT, receitaT)]] },
    });
  };

  return (
    <div className="space-y-5 px-6 py-6 lg:px-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Comissões</h1>
          <p className="text-sm text-muted-foreground">Saídas do escritório da categoria Comissões, com os mesmos valores da <Link to="/dre" className="underline">DRE</Link> · {rotPeriodo}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border">
            {([["ano", "Por ano"], ["mes", "Mês a mês"], ["unico", "Mês específico"]] as const).map(([v, r]) => (
              <button key={v} type="button" aria-pressed={vista === v} onClick={() => setVista(v)} className={`px-3 py-1.5 text-sm ${vista === v ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{r}</button>
            ))}
          </div>
          {vista === "unico" ? (
            <select aria-label="Mês" value={cols[0]?.chave ?? ""} onChange={(e) => setMesSel(e.target.value)} className="h-8 rounded-md border bg-background px-2 text-sm">
              {mesesAno.map((m) => <option key={`${m.ano}-${m.mes}`} value={`${m.ano}-${m.mes}`}>{formatarMes(m.ano, m.mes)}</option>)}
            </select>
          ) : null}
          {vista !== "ano" ? (
            <select aria-label="Ano" value={anoObj?.ano ?? ""} onChange={(e) => setAnoMes(Number(e.target.value))} className="h-8 rounded-md border bg-background px-2 text-sm">
              {anosPeriodo.map((a) => <option key={a.ano} value={a.ano}>{a.rotulo}</option>)}
            </select>
          ) : null}
          <Button size="sm" variant="outline" onClick={() => pdf().catch((e) => toast.error(String(e)))}><FileText className="size-4" />PDF das comissões</Button>
          <Button size="sm" asChild><Link to="/cadastro" search={{ aba: "saidas-esc" }}><Plus className="size-4" />Cadastrar comissão</Link></Button>
        </div>
      </div>

      <div className="grid gap-4 rounded-lg border bg-card px-5 py-4 sm:grid-cols-2 lg:grid-cols-4">
        <Ind rotulo="Receita bruta (DRE)" valor={formatarBRL(receitaT)} />
        <Ind rotulo="Comissões no período" valor={formatarBRL(totalT)} />
        <Ind rotulo="% da receita" valor={pct(totalT, receitaT)} extra="comissões ÷ receita bruta" />
        <Ind rotulo="Comissionados" valor={String(comValor.length)} extra={`${itens.length} cadastrados`} />
      </div>

      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-primary/10 text-xs uppercase tracking-wide text-muted-foreground">
              <th className="sticky left-0 min-w-56 bg-card px-3 py-2 text-left font-medium text-foreground">Comissionado</th>
              {cols.map((c) => <th key={c.chave} className="px-3 py-2 text-right font-medium">{c.rotulo}</th>)}
              <th className="px-3 py-2 text-right font-semibold text-foreground">Total</th>
              <th className="px-3 py-2 text-right font-medium">% receita</th>
            </tr>
          </thead>
          <tbody>
            {itens.length === 0 ? <tr><td colSpan={cols.length + 3} className="px-3 py-6 text-center text-muted-foreground">Nenhuma saída do escritório na categoria Comissões. Cadastre em Cadastro › Saídas do escritório.</td></tr> : null}
            {itens.map((s) => {
              const t = doItem(s.id);
              return (
                <tr key={s.id} className="border-t">
                  <td className="sticky left-0 bg-card px-3 py-2">
                    <span className="inline-flex items-center gap-2">{s.descricao}
                      <button type="button" className="text-primary hover:underline" aria-label={`Editar ${s.descricao}`} onClick={() => abrirEditor({ id: s.id, tabela: "saidas" })}><Pencil className="size-3.5" /></button>
                    </span>
                  </td>
                  {cols.map((c) => <td key={c.chave} className="num px-3 py-2 text-right">{formatarNumero(c.porItem.get(s.id) ?? 0)}</td>)}
                  <td className="num px-3 py-2 text-right font-medium">{formatarNumero(t)}</td>
                  <td className="num px-3 py-2 text-right text-muted-foreground">{pct(t, receitaT)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-primary/40 bg-primary/5 font-semibold text-primary">
              <td className="sticky left-0 bg-card px-3 py-2">Total de comissões</td>
              {cols.map((c) => <td key={c.chave} className="num px-3 py-2 text-right">{formatarNumero(c.total)}</td>)}
              <td className="num px-3 py-2 text-right">{formatarNumero(totalT)}</td>
              <td className="num px-3 py-2 text-right">{pct(totalT, receitaT)}</td>
            </tr>
            <tr className="border-t text-muted-foreground">
              <td className="sticky left-0 bg-card px-3 py-2">Receita bruta (DRE)</td>
              {cols.map((c) => <td key={c.chave} className="num px-3 py-2 text-right">{formatarNumero(c.receita)}</td>)}
              <td className="num px-3 py-2 text-right">{formatarNumero(receitaT)}</td><td />
            </tr>
            <tr className="border-t text-muted-foreground">
              <td className="sticky left-0 bg-card px-3 py-2">% da receita</td>
              {cols.map((c) => <td key={c.chave} className="num px-3 py-2 text-right">{pct(c.total, c.receita)}</td>)}
              <td className="num px-3 py-2 text-right">{pct(totalT, receitaT)}</td><td />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function Ind({ rotulo, valor, extra }: { rotulo: string; valor: string; extra?: string }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{rotulo}</div>
      <div className="num text-2xl font-semibold">{valor}</div>
      {extra ? <div className="text-xs text-muted-foreground">{extra}</div> : null}
    </div>
  );
}
