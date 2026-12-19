import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, FileText, Wallet, ArrowDownLeft, ArrowUpRight, Scale } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { bancoPosicao, categoriasPosicao, filtrarPosicao, resumoPosicao, type ContaPainel, type FiltrosPosicao } from "@/lib/painel-situacao";
import { gerarPdfSituacao } from "@/lib/relatorio-situacao";
import { baixarRelatorioContasPagar, rotuloDataConta } from "@/lib/relatorio-contas";
import { formatarBRL } from "@/lib/format";
import { situacaoConta, type Baixa } from "@/lib/calc";
import { cn } from "@/lib/utils";

export function PainelSituacao({ contas, saldos, baixas, mes, area, filtros, onFiltro, onLimpar, analitico, onAnalitico }: {
  contas: ContaPainel[]; saldos: Map<string, { atual: number }>; baixas: Map<string, Baixa>; mes: string; area: string;
  filtros: FiltrosPosicao; onFiltro: (campo: keyof FiltrosPosicao, valor: string) => void; onLimpar: () => void;
  analitico: boolean; onAnalitico: (v: boolean) => void;
}) {
  const [expandidas, setExpandidas] = useState<Set<string>>(new Set());
  const [gerando, setGerando] = useState(false);
  const [pdf, setPdf] = useState<Blob | null>(null);
  const versaoPdf = useRef(0);
  const filtradas = useMemo(() => filtrarPosicao(contas, filtros, baixas), [contas, filtros, baixas]);
  const resumo = useMemo(() => resumoPosicao(filtradas, saldos, filtros.banco), [filtradas, saldos, filtros.banco]);
  const grupos = useMemo(() => categoriasPosicao(filtradas), [filtradas]);
  const bancos = [...new Set([...saldos.keys(), ...contas.map((c) => bancoPosicao(c.banco))])].sort();
  const categorias = [...new Set(contas.map((c) => c.categoria))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  useEffect(() => { versaoPdf.current += 1; setPdf(null); }, [filtradas, saldos, filtros, mes, area, analitico]);
  const preparar = async () => {
    const versao = versaoPdf.current;
    setGerando(true);
    try {
      const arquivo = await gerarPdfSituacao({ contas: filtradas, resumo, filtros, mes, area, analitico });
      if (versaoPdf.current === versao) setPdf(arquivo);
    }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível gerar o PDF."); }
    finally { setGerando(false); }
  };
  const seletor = "h-9 w-full rounded-md border bg-card px-2 text-sm text-foreground";
  const indicadores = [
    { titulo: "Saldo em conta", valor: resumo.saldo, icone: Wallet, ajuda: "Saldo atual dos bancos selecionados" },
    { titulo: "A receber", valor: resumo.receber, icone: ArrowDownLeft, ajuda: "Recebimentos pendentes filtrados" },
    { titulo: "A pagar", valor: resumo.pagar, icone: ArrowUpRight, ajuda: "Pagamentos pendentes filtrados" },
    { titulo: "Posição financeira", valor: resumo.posicao, icone: Scale, ajuda: "Saldo + a receber − a pagar" },
  ];
  return <section aria-label="Dashboard de Situação atual" className="space-y-4">
    <div className="surface-card space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-semibold">Posição financeira</h1><p className="text-sm text-muted-foreground">{area} · pendências até {mes} · {filtradas.length} de {contas.length} lançamentos</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-muted-foreground">Formato do PDF<select aria-label="Formato do PDF da posição" className={seletor} value={analitico ? "analitico" : "sintetico"} onChange={(e) => onAnalitico(e.target.value === "analitico")}><option value="sintetico">Sintético · categorias</option><option value="analitico">Analítico · lançamentos</option></select></label>
          {pdf ? <Button onClick={() => baixarRelatorioContasPagar(pdf, `situacao-${analitico ? "analitica" : "sintetica"}.pdf`)}><FileText className="size-4" />Baixar PDF da posição</Button>
            : <Button disabled={gerando} onClick={() => void preparar()}><FileText className="size-4" />{gerando ? "Gerando…" : "Gerar PDF da posição"}</Button>}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <label className="text-xs text-muted-foreground">Banco<select aria-label="Banco da posição" className={seletor} value={filtros.banco} onChange={(e) => onFiltro("banco", e.target.value)}><option value="">Todos os bancos</option>{bancos.map((b) => <option key={b}>{b}</option>)}</select></label>
        <label className="text-xs text-muted-foreground">Categoria / grupo<select aria-label="Categoria da posição" className={seletor} value={filtros.categoria} onChange={(e) => onFiltro("categoria", e.target.value)}><option value="">Todas as categorias</option>{categorias.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="text-xs text-muted-foreground">Tipo<select aria-label="Tipo de conta da posição" className={seletor} value={filtros.lado} onChange={(e) => onFiltro("lado", e.target.value)}><option value="">A pagar e a receber</option><option value="pagar">A pagar</option><option value="receber">A receber</option></select></label>
        <label className="text-xs text-muted-foreground">Situação<select aria-label="Situação das contas da posição" className={seletor} value={filtros.situacao} onChange={(e) => onFiltro("situacao", e.target.value)}><option value="">Todas as pendências</option><option value="Em aberto">Em aberto</option><option value="Vencido">Vencidas</option></select></label>
        <label className="text-xs text-muted-foreground">Buscar<Input aria-label="Buscar na posição" className="h-9" value={filtros.busca} onChange={(e) => onFiltro("busca", e.target.value)} placeholder="Nome ou categoria" /></label>
      </div>
      {Object.values(filtros).some(Boolean) && <Button variant="ghost" size="sm" onClick={onLimpar}>Limpar filtros da posição</Button>}
    </div>
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {indicadores.map(({ titulo, valor, icone: Icone, ajuda }) => <div key={titulo} data-testid={`posicao-${titulo}`} className={cn("surface-card min-w-0 p-4", titulo === "Posição financeira" && "border-primary bg-secondary/40")}>
        <div className="flex items-center justify-between gap-2"><span className="label-eyebrow">{titulo}</span><Icone className="size-4 shrink-0 text-primary" /></div>
        <div className={cn("num mt-2 break-words text-xl font-semibold", valor < 0 ? "text-negative" : titulo === "A receber" || titulo === "Posição financeira" ? "text-positive" : "text-foreground")}>{formatarBRL(valor)}</div>
        <p className="mt-1 text-xs text-muted-foreground">{ajuda}</p>
      </div>)}
    </div>
    <p className="text-xs text-muted-foreground">Pendências incluem o mês escolhido e os anteriores não baixados desde Y0. O saldo é atual, não histórico, e compartilhado entre áreas. Banco filtra saldo e contas; os demais filtros alteram apenas as pendências. O PDF usa exatamente este recorte.</p>
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Pendências por categoria</h2><div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => setExpandidas(new Set(grupos.map((g) => g.chave)))}>Expandir categorias</Button><Button size="sm" variant="ghost" onClick={() => setExpandidas(new Set())}>Recolher categorias</Button></div></div>
    <div className="grid gap-4 xl:grid-cols-2">
      {(["receber", "pagar"] as const).map((lado) => <div key={lado} className="surface-card min-w-0 overflow-hidden">
        <div className="flex justify-between gap-2 border-b bg-secondary/40 p-4"><h3 className="font-semibold">{lado === "pagar" ? "A pagar por categoria" : "A receber por categoria"}</h3><span className="num font-semibold">{formatarBRL(lado === "pagar" ? resumo.pagar : resumo.receber)}</span></div>
        {!grupos.some((g) => g.lado === lado) && <p className="p-6 text-sm text-muted-foreground">Nenhuma pendência com estes filtros.</p>}
        {grupos.filter((g) => g.lado === lado).map((g) => <div key={g.chave} className="border-b last:border-b-0">
          <button type="button" aria-label={`${expandidas.has(g.chave) ? "Recolher" : "Expandir"} ${g.categoria} · a ${lado}`} aria-expanded={expandidas.has(g.chave)} className="flex w-full items-center gap-2 p-4 text-left" onClick={() => setExpandidas((prev) => { const novo = new Set(prev); if (novo.has(g.chave)) novo.delete(g.chave); else novo.add(g.chave); return novo; })}>
            {expandidas.has(g.chave) ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}<span className="min-w-0 flex-1"><span className="block font-medium">{g.categoria}</span><span className="text-xs text-muted-foreground">{g.contas.length} lançamento(s)</span></span><span className="num shrink-0 text-sm font-semibold">{formatarBRL(g.total)}</span>
          </button>
          {expandidas.has(g.chave) && <div className="overflow-x-auto"><table aria-label={`Detalhes de ${g.categoria} · a ${lado}`} className="w-full text-sm"><thead className="bg-muted/50 text-left text-xs text-muted-foreground"><tr><th className="p-2">Vencimento</th><th className="p-2">Descrição</th><th className="p-2">Banco</th><th className="p-2">Situação</th><th className="p-2 text-right">Valor</th></tr></thead><tbody>{g.contas.map((c) => <tr key={`${c.tipo}|${c.id}|${c.mes}`} className="border-t"><td className="whitespace-nowrap p-2">{rotuloDataConta(c)}</td><td className="p-2">{c.nome}</td><td className="p-2">{bancoPosicao(c.banco)}</td><td className="p-2">{situacaoConta(c, baixas) === "Vencido" ? "Vencida" : "Em aberto"}</td><td className="num whitespace-nowrap p-2 text-right">{formatarBRL(c.valor)}</td></tr>)}</tbody></table></div>}
        </div>)}
      </div>)}
    </div>
  </section>;
}