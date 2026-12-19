import { useEffect, useMemo, useState } from "react";
import { FileText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatarBRL } from "@/lib/format";
import {
  ROTULO_MODO_CONTAS, agruparContasPagar, baixarRelatorioContasPagar, gerarRelatorioContasPagar, resumoContas, rotuloDataConta,
  type FiltrosContas, type LinhaConta, type ModoRelatorioContas,
} from "@/lib/relatorio-contas";
import { cn } from "@/lib/utils";

export function RelatorioContasPagar({ linhas, periodo, filtros, modo, onModo, lado }: {
  lado: "pagar" | "receber";
  linhas: LinhaConta[];
  periodo: string;
  filtros: FiltrosContas;
  modo: ModoRelatorioContas;
  onModo: (modo: ModoRelatorioContas) => void;
}) {
  const [gerando, setGerando] = useState(false);
  const [pronto, setPronto] = useState<{ blob: Blob; nome: string } | null>(null);
  const total = resumoContas(linhas);
  const grupos = useMemo(() => modo === "completo" ? [] : agruparContasPagar(linhas, modo), [linhas, modo]);
  useEffect(() => setPronto(null), [linhas, modo, periodo, filtros, lado]);

  const preparar = async () => {
    if (!linhas.length) return;
    setGerando(true);
    try {
      const blob = await gerarRelatorioContasPagar(linhas, modo, periodo, filtros, lado);
      setPronto({ blob, nome: `contas-a-${lado}-${modo}.pdf` });
      toast.success("PDF pronto para baixar.");
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível gerar o PDF.");
    } finally {
      setGerando(false);
    }
  };

  return (
    <section className="surface-card space-y-4 p-4" aria-labelledby="titulo-relatorio-contas">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="titulo-relatorio-contas" className="text-lg font-semibold">Relatório de contas a {lado}</h2>
          <p className="text-sm text-muted-foreground">{total.quantidade} lançamentos · mesmos filtros da tabela · <span className="num font-medium text-foreground">{formatarBRL(total.total)}</span></p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border bg-card p-0.5" aria-label="Organização do relatório">
            {(Object.keys(ROTULO_MODO_CONTAS) as ModoRelatorioContas[]).map((m) => (
              <button key={m} type="button" aria-pressed={modo === m} onClick={() => onModo(m)} className={cn("rounded px-3 py-1.5 text-sm font-medium", modo === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{ROTULO_MODO_CONTAS[m]}</button>
            ))}
          </div>
          {pronto ? (
            <Button size="sm" onClick={() => baixarRelatorioContasPagar(pronto.blob, pronto.nome)}><FileText className="size-4" />Baixar PDF</Button>
          ) : (
            <Button size="sm" variant="outline" disabled={!linhas.length || gerando} onClick={() => void preparar()}><FileText className="size-4" />{gerando ? "Gerando…" : "Gerar PDF"}</Button>
          )}
        </div>
      </div>

      <details key={lado}>
        <summary className="cursor-pointer text-sm font-medium text-primary">Ver prévia do relatório</summary>
        <div className="mt-3">
      <p className="mb-3 text-sm text-muted-foreground">Esta é a prévia do PDF. Para filtrar, use os botões Filtrar nos cabeçalhos da tabela de contas, abaixo.</p>
      {linhas.length === 0 ? (
        <p className="py-5 text-center text-sm text-muted-foreground">Nenhuma conta para o relatório com estes filtros.</p>
      ) : modo === "completo" ? (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground"><tr>
              <th className="px-3 py-2">Vencimento</th><th className="px-3 py-2">{lado === "receber" ? "Cliente" : "Despesa"}</th><th className="px-3 py-2">{lado === "receber" ? "Carteira · grupo" : "Categoria · pagamento"}</th><th className="px-3 py-2">Banco</th><th className="px-3 py-2">Situação</th><th className="px-3 py-2 text-right">Valor</th>
            </tr></thead>
            <tbody>{linhas.map((l) => <tr key={`${l.tipo}|${l.id}|${l.mes}`} className="border-t">
              <td className="num px-3 py-2">{rotuloDataConta(l)}</td><td className="px-3 py-2">{l.nome}</td><td className="px-3 py-2 text-muted-foreground">{l.detalhe || "—"}</td><td className="px-3 py-2">{l.banco ?? "—"}</td><td className="px-3 py-2">{l.situacao === "Baixado" ? "Baixada" : l.situacao === "Vencido" ? "Vencida" : l.situacao}</td><td className="num px-3 py-2 text-right">{formatarBRL(l.exibido)}</td>
            </tr>)}</tbody>
            <tfoot><tr className="border-t bg-muted font-semibold"><td colSpan={5} className="px-3 py-2 text-right">Total filtrado</td><td className="num px-3 py-2 text-right">{formatarBRL(total.total)}</td></tr></tfoot>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground"><tr>
              <th className="px-3 py-2">{modo === "data" ? "Data" : lado === "receber" ? "Grupo / categoria" : "Categoria"}</th><th className="px-3 py-2 text-right">Contas</th><th className="px-3 py-2 text-right">Em aberto</th><th className="px-3 py-2 text-right">Vencidas</th><th className="px-3 py-2 text-right">Baixadas</th><th className="px-3 py-2 text-right">Total</th>
            </tr></thead>
            <tbody>{grupos.map((g) => <tr key={g.chave} className="border-t">
              <td className="px-3 py-2 font-medium">{g.rotulo}</td><td className="num px-3 py-2 text-right">{g.quantidade}</td><td className="num px-3 py-2 text-right">{formatarBRL(g.aberto)}</td><td className="num px-3 py-2 text-right">{formatarBRL(g.vencido)}</td><td className="num px-3 py-2 text-right">{formatarBRL(g.baixado)}</td><td className="num px-3 py-2 text-right font-semibold">{formatarBRL(g.total)}</td>
            </tr>)}</tbody>
            <tfoot><tr className="border-t bg-muted font-semibold"><td className="px-3 py-2">Total filtrado</td><td className="num px-3 py-2 text-right">{total.quantidade}</td><td className="num px-3 py-2 text-right">{formatarBRL(total.aberto)}</td><td className="num px-3 py-2 text-right">{formatarBRL(total.vencido)}</td><td className="num px-3 py-2 text-right">{formatarBRL(total.baixado)}</td><td className="num px-3 py-2 text-right">{formatarBRL(total.total)}</td></tr></tfoot>
          </table>
        </div>
      )}
        </div>
      </details>
    </section>
  );
}
