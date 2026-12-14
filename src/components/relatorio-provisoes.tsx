import { Fragment, useMemo, useState } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, FileText, FilterX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePeriodo } from "@/components/app-shell";
import { chaveMes } from "@/lib/calc";
import { formatarBRL, formatarMes, formatarNumero } from "@/lib/format";
import type { MovimentoProvisao } from "@/lib/provisoes";
import { gerarPdfTabela, type LinhaPdf } from "@/lib/relatorio-pdf";
import {
  FILTROS_RELATORIO_VAZIOS, ROTULO_DIMENSAO, ROTULO_MEDIDA, filtrarMovimentos, opcoesDimensao, tabelaRelatorio, totaisRelatorio,
  type ColunaRelatorio, type Dimensao, type FiltrosRelatorio, type Medida,
} from "@/lib/relatorio-provisoes";

type Vista = "ano" | "mes" | "unico";
const DIMENSOES: Dimensao[] = ["provisao", "pessoa", "item", "grupo"];
const MEDIDAS: Medida[] = ["custo", "receita", "liquido"];
const sel = "h-8 rounded-md border bg-background px-2 text-sm";

/** Relatório dinâmico das provisões: por mês ou por ano, com filtros e agrupamentos livres. */
export function RelatorioProvisoes({ movs }: { movs: MovimentoProvisao[] }) {
  const { horizonte: h, fase, periodo, anosPeriodo } = usePeriodo();
  const [vista, setVista] = useState<Vista>("mes");
  const [anoSel, setAnoSel] = useState<number | null>(null);
  const [mesSel, setMesSel] = useState("");
  const [dim, setDim] = useState<Dimensao>("provisao");
  const [detalhe, setDetalhe] = useState<Dimensao | "">("pessoa");
  const [medida, setMedida] = useState<Medida>("custo");
  const [filtros, setFiltros] = useState<FiltrosRelatorio>(FILTROS_RELATORIO_VAZIOS);
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [pdfOcupado, setPdfOcupado] = useState(false);

  // No período base zero (só cadastral) o relatório mostra o primeiro ano dos demonstrativos.
  const anos = useMemo(() => (h && fase === "base" ? h.anos.filter((a) => a.ano === h.y0) : anosPeriodo), [h, fase, anosPeriodo]);
  const anoObj = anos.find((a) => a.ano === (anoSel ?? (typeof periodo === "number" ? periodo : undefined))) ?? anos[0];
  const mesesAno = anoObj?.meses ?? [];
  const mesUnico = mesesAno.find((m) => chaveMes(m) === mesSel) ?? mesesAno[0];
  const cols: ColunaRelatorio[] = useMemo(() => vista === "ano"
    ? anos.map((a) => ({ chave: `A${a.ano}`, rotulo: a.rotulo, meses: a.meses.map(chaveMes) }))
    : (vista === "unico" ? (mesUnico ? [mesUnico] : []) : mesesAno).map((m) => ({ chave: chaveMes(m), rotulo: formatarMes(m.ano, m.mes), meses: [chaveMes(m)] })),
  [vista, anos, mesesAno, mesUnico]);

  const filtrados = useMemo(() => filtrarMovimentos(movs, filtros), [movs, filtros]);
  const sub = detalhe && detalhe !== dim ? detalhe : null;
  const linhas = useMemo(() => tabelaRelatorio(filtrados, cols, dim, sub, medida), [filtrados, cols, dim, sub, medida]);
  const tot = useMemo(() => totaisRelatorio(filtrados, cols), [filtrados, cols]);
  const totalCols = cols.map((_, i) => linhas.reduce((t, l) => t + (l.valores[i] ?? 0), 0));
  const totalGeral = totalCols.reduce((a, b) => a + b, 0);
  const temFiltros = Object.values(filtros).some(Boolean);
  const mudar = (campo: keyof FiltrosRelatorio, valor: string) => setFiltros((f) => ({ ...f, [campo]: valor }));
  const alternar = (k: string) => setAbertos((v) => { const n = new Set(v); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const todosAbertos = sub != null && linhas.length > 0 && linhas.every((l) => abertos.has(l.chave));
  const rotPeriodo = vista === "ano" ? anos.map((a) => a.rotulo).join(", ") : vista === "unico" ? cols[0]?.rotulo ?? "" : anoObj?.rotulo ?? "";
  const descFiltros = [filtros.grupo, filtros.provisao, filtros.pessoa, filtros.busca && `busca “${filtros.busca}”`].filter(Boolean).join(" · ") || "sem filtros";

  const pdf = async () => {
    if (!linhas.length) return void toast.error("Nada para incluir no PDF com estes filtros.");
    setPdfOcupado(true);
    try {
      const corpo: LinhaPdf[] = linhas.flatMap((l): LinhaPdf[] => [
        { rotulo: l.rotulo, nivel: 0, valores: [...l.valores, l.total] },
        ...(abertos.has(l.chave) ? l.filhos.map((f): LinhaPdf => ({ rotulo: f.rotulo, nivel: 1, valores: [...f.valores, f.total] })) : []),
      ]);
      await gerarPdfTabela({
        titulo: `Relatório de provisões · ${ROTULO_MEDIDA[medida]}`,
        subtitulo: `Período: ${rotPeriodo} · Por ${ROTULO_DIMENSAO[dim].toLowerCase()} · ${descFiltros}`,
        colunas: [...cols.map((c) => c.rotulo), "Total"],
        linhas: [...corpo, { rotulo: "Total", nivel: 0, forte: true, valores: [...totalCols, totalGeral] }],
        arquivo: `provisoes-${rotPeriodo.replace(/[^\w]+/g, "-")}.pdf`,
      });
      toast.success("PDF do relatório gerado.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível gerar o PDF."); } finally { setPdfOcupado(false); }
  };

  const opcoes = (d: Dimensao) => opcoesDimensao(movs, d);
  const filtro = (campo: "grupo" | "provisao" | "pessoa", d: Dimensao, todos: string) => (
    <label className="grid gap-1 text-xs text-muted-foreground">{ROTULO_DIMENSAO[d]}
      <select aria-label={ROTULO_DIMENSAO[d]} value={filtros[campo]} onChange={(e) => mudar(campo, e.target.value)} className={`${sel} min-w-44 text-foreground ${filtros[campo] ? "border-primary" : ""}`}>
        <option value="">{todos}</option>
        {opcoes(d).map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Mesmos valores das provisões levadas à DRE · {rotPeriodo}</p>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border">
            {([["ano", "Por ano"], ["mes", "Mês a mês"], ["unico", "Mês específico"]] as const).map(([v, r]) => (
              <button key={v} type="button" aria-pressed={vista === v} onClick={() => setVista(v)} className={`px-3 py-1.5 text-sm ${vista === v ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{r}</button>
            ))}
          </div>
          {vista === "unico" ? (
            <select aria-label="Mês" value={cols[0]?.chave ?? ""} onChange={(e) => setMesSel(e.target.value)} className={sel}>
              {mesesAno.map((m) => <option key={chaveMes(m)} value={chaveMes(m)}>{formatarMes(m.ano, m.mes)}</option>)}
            </select>
          ) : null}
          {vista !== "ano" && anos.length > 1 ? (
            <select aria-label="Ano" value={anoObj?.ano ?? ""} onChange={(e) => setAnoSel(Number(e.target.value))} className={sel}>
              {anos.map((a) => <option key={a.ano} value={a.ano}>{a.rotulo}</option>)}
            </select>
          ) : null}
          <Button size="sm" variant="outline" disabled={pdfOcupado} onClick={() => void pdf()}><FileText className="size-4" />PDF do relatório</Button>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-card px-4 py-3">
        {filtro("grupo", "grupo", "Todos os grupos")}
        {filtro("provisao", "provisao", "Todas as provisões e serviços")}
        {filtro("pessoa", "pessoa", "Todas as pessoas")}
        <label className="grid gap-1 text-xs text-muted-foreground">Buscar
          <Input aria-label="Buscar" value={filtros.busca} onChange={(e) => mudar("busca", e.target.value)} placeholder="Cliente, empresa, pessoa…" className="h-8 w-56 text-foreground" />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">Agrupar por
          <select aria-label="Agrupar por" value={dim} onChange={(e) => { setDim(e.target.value as Dimensao); setAbertos(new Set()); }} className={`${sel} text-foreground`}>
            {DIMENSOES.map((d) => <option key={d} value={d}>{ROTULO_DIMENSAO[d]}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">Detalhar por
          <select aria-label="Detalhar por" value={sub ?? ""} onChange={(e) => { setDetalhe(e.target.value as Dimensao | ""); setAbertos(new Set()); }} className={`${sel} text-foreground`}>
            <option value="">Sem detalhe</option>
            {DIMENSOES.filter((d) => d !== dim).map((d) => <option key={d} value={d}>{ROTULO_DIMENSAO[d]}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">Mostrar
          <select aria-label="Mostrar" value={medida} onChange={(e) => setMedida(e.target.value as Medida)} className={`${sel} text-foreground`}>
            {MEDIDAS.map((m) => <option key={m} value={m}>{ROTULO_MEDIDA[m]}</option>)}
          </select>
        </label>
        {temFiltros ? <Button size="sm" variant="ghost" onClick={() => setFiltros(FILTROS_RELATORIO_VAZIOS)}><FilterX className="size-4" />Limpar filtros</Button> : null}
      </div>

      <div className="grid gap-4 rounded-lg border bg-card px-5 py-4 sm:grid-cols-2 lg:grid-cols-4">
        <Ind rotulo="Receitas" valor={formatarBRL(tot.receita)} extra="honorários e provisões positivas" />
        <Ind rotulo="Provisões e comissões" valor={formatarBRL(tot.custo)} extra="pessoal, comissões e terceiristas" />
        <Ind rotulo="Líquido do escritório" valor={formatarBRL(tot.liquido)} extra="receitas − provisões e comissões" />
        <Ind rotulo="Pessoas" valor={String(tot.pessoas)} extra="colaboradores e comissionados no período" />
      </div>

      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-primary/10 text-xs uppercase tracking-wide text-muted-foreground">
              <th className="sticky left-0 min-w-64 bg-card px-3 py-2 text-left font-medium text-foreground">
                <span className="inline-flex items-center gap-2">{ROTULO_DIMENSAO[dim]}
                  {sub ? <button type="button" className="normal-case text-primary hover:underline" onClick={() => setAbertos(todosAbertos ? new Set() : new Set(linhas.map((l) => l.chave)))}>{todosAbertos ? "Recolher tudo" : "Expandir tudo"}</button> : null}
                </span>
              </th>
              {cols.map((c) => <th key={c.chave} className="px-3 py-2 text-right font-medium">{c.rotulo}</th>)}
              <th className="px-3 py-2 text-right font-semibold text-foreground">Total</th>
            </tr>
          </thead>
          <tbody>
            {linhas.length === 0 ? <tr><td colSpan={cols.length + 2} className="px-3 py-6 text-center text-muted-foreground">Nenhum valor de {ROTULO_MEDIDA[medida].toLowerCase()} neste período com estes filtros.</td></tr> : null}
            {linhas.map((l) => {
              const aberto = abertos.has(l.chave);
              return (
                <Fragment key={l.chave}>
                  <tr className="border-t">
                    <td className="sticky left-0 bg-card px-3 py-2 font-medium">
                      {sub ? (
                        <button type="button" aria-expanded={aberto} onClick={() => alternar(l.chave)} className="inline-flex items-center gap-1 text-left hover:underline">
                          {aberto ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}{l.rotulo}
                          <span className="text-xs font-normal text-muted-foreground">({l.filhos.length})</span>
                        </button>
                      ) : l.rotulo}
                    </td>
                    {l.valores.map((v, i) => <td key={i} className="num px-3 py-2 text-right">{formatarNumero(v)}</td>)}
                    <td className="num px-3 py-2 text-right font-medium">{formatarNumero(l.total)}</td>
                  </tr>
                  {aberto ? l.filhos.map((f) => (
                    <tr key={f.chave} className="border-t bg-muted/30 text-muted-foreground">
                      <td className="sticky left-0 bg-card px-3 py-1.5 pl-9">{f.rotulo}</td>
                      {f.valores.map((v, i) => <td key={i} className="num px-3 py-1.5 text-right">{formatarNumero(v)}</td>)}
                      <td className="num px-3 py-1.5 text-right">{formatarNumero(f.total)}</td>
                    </tr>
                  )) : null}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-primary/40 bg-primary/5 font-semibold text-primary">
              <td className="sticky left-0 bg-card px-3 py-2">Total · {ROTULO_MEDIDA[medida]}</td>
              {totalCols.map((v, i) => <td key={i} className="num px-3 py-2 text-right">{formatarNumero(v)}</td>)}
              <td className="num px-3 py-2 text-right">{formatarNumero(totalGeral)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function Ind({ rotulo, valor, extra }: { rotulo: string; valor: string; extra: string }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{rotulo}</div>
      <div className="num text-2xl font-semibold">{valor}</div>
      <div className="text-xs text-muted-foreground">{extra}</div>
    </div>
  );
}
