import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, FileText, Wallet, ArrowDownLeft, ArrowUpRight, Scale, CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { bancoPosicao, categoriasPosicao, filtrarPosicao, resumoPosicao, selecaoParaBaixa, type ContaPainel, type FiltrosPosicao } from "@/lib/painel-situacao";
import { gerarPdfSituacao } from "@/lib/relatorio-situacao";
import { baixarRelatorioContasPagar, rotuloDataConta } from "@/lib/relatorio-contas";
import { formatarBRL } from "@/lib/format";
import { chaveBaixa, situacaoConta, type Baixa } from "@/lib/calc";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useBaixar } from "@/lib/situacao";

export function PainelSituacao({ contas, saldos, baixas, mes, area, filtros, onFiltro, onLimpar, analitico, onAnalitico, modo = "dashboard" }: {
  contas: ContaPainel[]; saldos: Map<string, { atual: number }>; baixas: Map<string, Baixa>; mes: string; area: string;
  filtros: FiltrosPosicao; onFiltro: (campo: keyof FiltrosPosicao, valor: string) => void; onLimpar: () => void;
  analitico: boolean; onAnalitico: (v: boolean) => void;
  modo?: "dashboard" | "receber" | "pagar";
}) {
  const [expandidas, setExpandidas] = useState<Set<string>>(new Set());
  const baixar = useBaixar();
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());
  const [confirmacao, setConfirmacao] = useState<ContaPainel[]>([]);
  const [gerando, setGerando] = useState(false);
  const [pdf, setPdf] = useState<Blob | null>(null);
  const versaoPdf = useRef(0);
  const filtradas = useMemo(() => filtrarPosicao(contas, filtros, baixas), [contas, filtros, baixas]);
  const resumo = useMemo(() => resumoPosicao(filtradas, saldos, filtros.banco), [filtradas, saldos, filtros.banco]);
  const selecionadasVisiveis = selecaoParaBaixa(filtradas, selecionadas, baixas);
  const confirmadas = selecaoParaBaixa(contas, new Set(confirmacao.map((c) => chaveBaixa(c.tipo, c.id, c.mes))), baixas);
  const totalConfirmacao = confirmadas.reduce((t, c) => t + c.valor, 0);
  const selecionar = (itens: ContaPainel[], marcado: boolean) => setSelecionadas((prev) => {
    const novo = new Set(prev);
    for (const c of itens) { const chave = chaveBaixa(c.tipo, c.id, c.mes); if (marcado) novo.add(chave); else novo.delete(chave); }
    return novo;
  });
  useEffect(() => { setSelecionadas(new Set()); setConfirmacao([]); }, [filtros, mes, area]);
  const confirmarBaixa = () => {
    if (!confirmadas.length || baixar.isPending) return;
    baixar.mutate(confirmadas, {
      onSuccess: () => { setConfirmacao([]); setSelecionadas(new Set()); toast.success("Baixas registradas. Posição e saldo atualizados."); },
      onError: () => toast.error("Não foi possível registrar as baixas. Confira e tente novamente."),
    });
  };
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
  const dashboard = modo === "dashboard";
  const titulo = dashboard ? "Posição financeira" : modo === "pagar" ? "A pagar" : "A receber";
  const lados = dashboard ? (["receber", "pagar"] as const) : [modo];
  return <section aria-label={dashboard ? "Dashboard de Situação atual" : `Pendências a ${modo}`} className="space-y-4">
    <div className="surface-card space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-semibold">{titulo}</h1><p className="text-sm text-muted-foreground">{area} · pendências até {mes} · {filtradas.length} de {contas.length} lançamentos</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-muted-foreground">Formato do PDF<select aria-label="Formato do PDF da posição" className={seletor} value={analitico ? "analitico" : "sintetico"} onChange={(e) => onAnalitico(e.target.value === "analitico")}><option value="sintetico">Sintético · categorias</option><option value="analitico">Analítico · lançamentos</option></select></label>
          {pdf ? <Button onClick={() => baixarRelatorioContasPagar(pdf, `situacao-${analitico ? "analitica" : "sintetica"}.pdf`)}><FileText className="size-4" />Baixar PDF da posição</Button>
            : <Button disabled={gerando} onClick={() => void preparar()}><FileText className="size-4" />{gerando ? "Gerando…" : "Gerar PDF da posição"}</Button>}
        </div>
      </div>
      <details open={!dashboard} className="group">
      <summary className="cursor-pointer text-sm font-medium">Filtros do resumo e do PDF{Object.values(filtros).some(Boolean) ? " · filtros ativos" : ""}</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <label className="text-xs text-muted-foreground">Banco<select aria-label="Banco da posição" className={seletor} value={filtros.banco} onChange={(e) => onFiltro("banco", e.target.value)}><option value="">Todos os bancos</option>{bancos.map((b) => <option key={b}>{b}</option>)}</select></label>
        <label className="text-xs text-muted-foreground">Categoria / grupo<select aria-label="Categoria da posição" className={seletor} value={filtros.categoria} onChange={(e) => onFiltro("categoria", e.target.value)}><option value="">Todas as categorias</option>{categorias.map((c) => <option key={c}>{c}</option>)}</select></label>
        {dashboard && <label className="text-xs text-muted-foreground">Tipo<select aria-label="Tipo de conta da posição" className={seletor} value={filtros.lado} onChange={(e) => onFiltro("lado", e.target.value)}><option value="">A pagar e a receber</option><option value="pagar">A pagar</option><option value="receber">A receber</option></select></label>}
        <label className="text-xs text-muted-foreground">Situação<select aria-label="Situação das contas da posição" className={seletor} value={filtros.situacao} onChange={(e) => onFiltro("situacao", e.target.value)}><option value="">Todas as pendências</option><option value="Em aberto">Em aberto</option><option value="Vencido">Vencidas</option></select></label>
        <label className="text-xs text-muted-foreground">Buscar<Input aria-label="Buscar na posição" className="h-9" value={filtros.busca} onChange={(e) => onFiltro("busca", e.target.value)} placeholder="Nome ou categoria" /></label>
      </div>
      {Object.values(filtros).some(Boolean) && <Button variant="ghost" size="sm" onClick={onLimpar}>Limpar filtros da posição</Button>}
      </details>
    </div>
    <div className={dashboard ? "grid grid-cols-2 gap-3 xl:grid-cols-4" : "grid gap-3"}>
      {indicadores.filter((i) => dashboard || i.titulo === titulo).map(({ titulo, valor, icone: Icone, ajuda }) => <div key={titulo} data-testid={`posicao-${titulo}`} className={cn("surface-card min-w-0 p-4", titulo === "Posição financeira" && "border-primary bg-secondary/40")}>
        <div className="flex items-center justify-between gap-2"><span className="label-eyebrow">{titulo}</span><Icone className="size-4 shrink-0 text-primary" /></div>
        <div className={cn("num mt-2 break-words text-xl font-semibold", valor < 0 ? "text-negative" : titulo === "A receber" || titulo === "Posição financeira" ? "text-positive" : "text-foreground")}>{formatarBRL(valor)}</div>
        <p className="mt-1 text-xs text-muted-foreground">{ajuda}</p>
      </div>)}
    </div>
    <p className="text-xs text-muted-foreground">Pendências incluem o mês escolhido e os anteriores não baixados desde Y0. O saldo é atual, não histórico, e compartilhado entre áreas. Banco filtra saldo e contas; os demais filtros alteram apenas as pendências. O PDF usa exatamente este recorte.</p>
    {!dashboard && <>
    <div className="surface-card space-y-3 p-4">
      <div className="flex items-center gap-2"><CheckCheck className="size-5 text-primary" /><h2 className="font-semibold">Dar baixa nas pendências</h2></div>
      <p className="text-sm text-muted-foreground">1. Expanda uma categoria. 2. Marque os lançamentos. 3. Confira e confirme. Para uma única conta, use Pagar ou Receber na própria linha.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" disabled={!filtradas.length} onClick={() => selecionar(filtradas, true)}>Selecionar todas as filtradas</Button>
        <Button size="sm" variant="ghost" disabled={!selecionadasVisiveis.length} onClick={() => setSelecionadas(new Set())}>Limpar seleção</Button>
        <span role="status" className="text-sm text-muted-foreground">{selecionadasVisiveis.length} selecionada(s) · <span className="num">{formatarBRL(selecionadasVisiveis.reduce((t, c) => t + c.valor, 0))}</span></span>
        {lados.map((lado) => {
          const itens = selecionadasVisiveis.filter((c) => (c.tipo === "saida" ? "pagar" : "receber") === lado);
          return <Button key={lado} size="sm" disabled={!itens.length || baixar.isPending} onClick={() => setConfirmacao(itens)}>{lado === "pagar" ? "Pagar selecionadas" : "Receber selecionadas"} ({itens.length})</Button>;
        })}
      </div>
      <p className="text-xs text-muted-foreground">Somente as pendências dos filtros atuais serão baixadas, inclusive meses anteriores ao corte. Nenhuma baixa é gravada antes da confirmação.</p>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Pendências por categoria</h2><div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => setExpandidas(new Set(grupos.map((g) => g.chave)))}>Expandir categorias</Button><Button size="sm" variant="ghost" onClick={() => setExpandidas(new Set())}>Recolher categorias</Button></div></div>
    <div className="grid gap-4">
      {lados.map((lado) => <div key={lado} className="surface-card min-w-0 overflow-hidden">
        <div className="flex justify-between gap-2 border-b bg-secondary/40 p-4"><h3 className="font-semibold">{lado === "pagar" ? "A pagar por categoria" : "A receber por categoria"}</h3><span className="num font-semibold">{formatarBRL(lado === "pagar" ? resumo.pagar : resumo.receber)}</span></div>
        {!grupos.some((g) => g.lado === lado) && <p className="p-6 text-sm text-muted-foreground">Nenhuma pendência com estes filtros.</p>}
        {grupos.filter((g) => g.lado === lado).map((g) => <div key={g.chave} className="border-b last:border-b-0">
          <div className="flex items-center gap-2 px-4">
          <Checkbox aria-label={`Selecionar categoria ${g.categoria} · a ${lado}`} checked={g.contas.every((c) => selecionadas.has(chaveBaixa(c.tipo, c.id, c.mes))) ? true : g.contas.some((c) => selecionadas.has(chaveBaixa(c.tipo, c.id, c.mes))) ? "indeterminate" : false} onCheckedChange={(v) => selecionar(g.contas, v === true)} />
          <button type="button" aria-label={`${expandidas.has(g.chave) ? "Recolher" : "Expandir"} ${g.categoria} · a ${lado}`} aria-expanded={expandidas.has(g.chave)} className="flex min-w-0 flex-1 items-center gap-2 py-4 text-left" onClick={() => setExpandidas((prev) => { const novo = new Set(prev); if (novo.has(g.chave)) novo.delete(g.chave); else novo.add(g.chave); return novo; })}>
            {expandidas.has(g.chave) ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}<span className="min-w-0 flex-1"><span className="block font-medium">{g.categoria}</span><span className="text-xs text-muted-foreground">{g.contas.length} lançamento(s)</span></span><span className="num shrink-0 text-sm font-semibold">{formatarBRL(g.total)}</span>
          </button>
          </div>
          {expandidas.has(g.chave) && <div className="overflow-x-auto"><table aria-label={`Detalhes de ${g.categoria} · a ${lado}`} className="w-full text-sm"><thead className="bg-muted/50 text-left text-xs text-muted-foreground"><tr><th className="p-2"><span className="sr-only">Selecionar</span></th><th className="p-2">Vencimento</th><th className="p-2">Descrição</th><th className="p-2">Banco</th><th className="p-2">Situação</th><th className="p-2 text-right">Valor</th><th className="p-2">Baixa</th></tr></thead><tbody>{g.contas.map((c) => <tr key={`${c.tipo}|${c.id}|${c.mes}`} className={cn("border-t", selecionadas.has(chaveBaixa(c.tipo, c.id, c.mes)) && "bg-secondary/60")}><td className="p-2"><Checkbox aria-label={`Selecionar ${c.nome} · ${rotuloDataConta(c)} · a ${lado}`} checked={selecionadas.has(chaveBaixa(c.tipo, c.id, c.mes))} onCheckedChange={(v) => selecionar([c], v === true)} /></td><td className="whitespace-nowrap p-2">{rotuloDataConta(c)}</td><td className="p-2">{c.nome}</td><td className="p-2">{bancoPosicao(c.banco)}</td><td className="p-2">{situacaoConta(c, baixas) === "Vencido" ? "Vencida" : "Em aberto"}</td><td className="num whitespace-nowrap p-2 text-right">{formatarBRL(c.valor)}</td><td className="p-2"><Button size="sm" variant="outline" aria-label={`${lado === "pagar" ? "Pagar" : "Receber"} ${c.nome} · ${rotuloDataConta(c)}`} disabled={baixar.isPending} onClick={() => setConfirmacao([c])}>{lado === "pagar" ? "Pagar" : "Receber"}</Button></td></tr>)}</tbody></table></div>}
        </div>)}
      </div>)}
    </div>
    <Dialog open={confirmacao.length > 0} onOpenChange={(v) => { if (!v && !baixar.isPending) setConfirmacao([]); }}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%_-_2rem)] overflow-y-auto sm:max-w-xl" onEscapeKeyDown={(e) => { if (baixar.isPending) e.preventDefault(); }} onPointerDownOutside={(e) => { if (baixar.isPending) e.preventDefault(); }}>
        <DialogHeader><DialogTitle>{confirmacao[0]?.tipo === "saida" ? "Confirmar pagamento" : "Confirmar recebimento"}</DialogTitle><DialogDescription>Confira os lançamentos, os meses e os bancos. A baixa será registrada hoje pelo valor integral de cada conta.</DialogDescription></DialogHeader>
        <div className="max-h-[40dvh] space-y-2 overflow-y-auto">
          {confirmadas.map((c) => <div key={chaveBaixa(c.tipo, c.id, c.mes)} className="rounded-md border p-3"><div className="flex justify-between gap-3"><span className="min-w-0 font-medium">{c.nome}</span><span className="num shrink-0">{formatarBRL(c.valor)}</span></div><p className="text-xs text-muted-foreground">{rotuloDataConta(c)} · {c.categoria} · {bancoPosicao(c.banco)}</p></div>)}
        </div>
        <div className="flex justify-between gap-3 rounded-md bg-secondary p-3 font-semibold"><span>{confirmadas.length} lançamento(s)</span><span className="num">{formatarBRL(totalConfirmacao)}</span></div>
        <p className="text-xs text-muted-foreground">O saldo dos bancos e as pendências serão atualizados. Contas sem banco não alteram saldo bancário. Para desfazer depois, use Estornar na tela Contas ou na lista do mês.</p>
        {!confirmadas.length && <p className="text-sm text-muted-foreground">Estes lançamentos já não estão pendentes. Feche e atualize a seleção.</p>}
        {baixar.isError && <p role="alert" className="text-sm text-negative">Não foi possível gravar. Tente novamente.</p>}
        <DialogFooter><Button variant="outline" disabled={baixar.isPending} onClick={() => setConfirmacao([])}>Cancelar</Button><Button disabled={!confirmadas.length || baixar.isPending} onClick={confirmarBaixa}>{baixar.isPending ? "Registrando…" : "Confirmar baixa"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    </>}
  </section>;
}