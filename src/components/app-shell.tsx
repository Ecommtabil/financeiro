import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient, useIsMutating } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { BarChart3, Building2, CalendarRange, Check, ChevronDown, ClipboardList, CreditCard, FileSpreadsheet, House, LineChart, LogOut, Loader2, Menu, Percent, PiggyBank } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ABAS_CADASTRO, ABAS_PROVISOES, abaCadastro, abaProvisao } from "@/lib/navegacao";
import { supabase } from "@/integrations/supabase/client";
import { useConfig } from "@/lib/config";
import { calcularHorizonte, faixaCurta, isoParaBR, type AnoHorizonte, type Horizonte, type MesRef } from "@/lib/horizonte";
import { formatarMes } from "@/lib/format";
import { ModalBaseZero } from "./modal-base-zero";
import { BotaoEditorDemonstrativo, EditorDemonstrativoProvider } from "./editor-demonstrativo";
import { ThemeToggle } from "./theme-provider";

const ABAS = [
  { to: "/", label: "Dashboard", periodo: true, pessoal: true },
  { to: "/carteira", label: "Carteira", periodo: false, pessoal: true, soPessoal: true },
  { to: "/dre", label: "DRE", periodo: true, pessoal: true },
  { to: "/comissoes", label: "Comissões", periodo: true },
  { to: "/situacao", label: "Situação atual", periodo: false, pessoal: true },
  { to: "/investimentos", label: "Investimentos", periodo: true },
  { to: "/balanco", label: "Balanço", periodo: true },
] as const;

/** Módulos expansíveis da navegação lateral. */
const MODULOS = [
  { id: "cadastro", to: "/cadastro", label: "Cadastro", icon: ClipboardList },
  { id: "cartoes", to: "/cartoes", label: "Cartões", icon: CreditCard },
  { id: "reajustes", to: "/reajustes", label: "Reajustes", icon: Percent },
  { id: "provisoes", to: "/provisoes", label: "Provisões", icon: PiggyBank },
  { id: "projecao", to: "/projecao", label: "Projeção", icon: LineChart },
  { id: "analise", to: "/", label: "Análise", icon: BarChart3 },
] as const;

export type Periodo = number | "todos";
export type Coluna = { chave: string; rotulo: string; meses: MesRef[] };

export type Area = "ESCRITORIO" | "PESSOAL";
export type Fase = "base" | "ano1" | "projecao";
type Ctx = { horizonte: Horizonte | null; periodo: Periodo; colunas: Coluna[]; area: Area; fase: Fase; anosPeriodo: AnoHorizonte[]; mesesPeriodo: MesRef[] };
const PeriodoCtx = createContext<Ctx>({ horizonte: null, periodo: "todos", colunas: [], area: "ESCRITORIO", fase: "ano1", anosPeriodo: [], mesesPeriodo: [] });
/** Anos de cada período: base zero = ano da base; 1 ano = Y0; projeção = depois de Y0. */
export function anosDaFase(h: Horizonte, f: Fase): AnoHorizonte[] {
  if (f === "base") return h.anos.filter((a) => a.ano < h.y0);
  if (f === "ano1") return h.anos.filter((a) => a.ano === h.y0);
  return h.anos.filter((a) => a.ano > h.y0);
}
/** Área escolhida no topo (Escritório | Pessoal). Destino vazio conta como Escritório. */
export const useArea = () => useContext(PeriodoCtx).area;
export const daArea = (destino: string | null | undefined, area: Area) => (destino === "PESSOAL" ? "PESSOAL" : "ESCRITORIO") === area;
export const usePeriodo = () => useContext(PeriodoCtx);

function colunasDo(h: Horizonte, p: Periodo, anos: AnoHorizonte[]): Coluna[] {
  if (p === "todos") return anos.map((a) => ({ chave: String(a.ano), rotulo: a.rotulo, meses: a.meses }));
  const ano = h.anos.find((a) => a.ano === p);
  return (ano?.meses ?? []).map((m) => ({ chave: `${m.ano}-${m.mes}`, rotulo: formatarMes(m.ano, m.mes), meses: [m] }));
}

export function AppShell({ children }: { children: ReactNode }) {
  const { data: config, isLoading } = useConfig();
  const salvando = useIsMutating() > 0;
  const [modal, setModal] = useState(false);
  const [fase, setFaseSt] = useState<Fase>("ano1");
  const [anoProj, setAnoProj] = useState<Periodo>("todos");
  const [area, setAreaSt] = useState<Area>("ESCRITORIO");
  const [areaPronta, setAreaPronta] = useState(false);
  const [menuAberto, setMenuAberto] = useState(false);
  const [expandidos, setExpandidos] = useState<Record<string, boolean>>({ analise: true });
  useEffect(() => { if (localStorage.getItem("fluxo-area") === "PESSOAL") setAreaSt("PESSOAL"); setAreaPronta(true); }, []);
  const setArea = (a: Area) => { setAreaSt(a); localStorage.setItem("fluxo-area", a); };
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const buscaAtual = useRouterState({ select: (s) => s.location.search });
  const cadastroAtual = abaCadastro("aba" in buscaAtual ? buscaAtual.aba : undefined);
  const provisaoAtual = abaProvisao("aba" in buscaAtual ? buscaAtual.aba : undefined);
  const navigate = useNavigate();
  const qc = useQueryClient();

  const horizonte = useMemo(
    () => (config?.base_data ? calcularHorizonte(config.base_data, config.anos_projecao, config.incluir_restante) : null),
    [config],
  );
  const fases = horizonte ? (["base", "ano1", "projecao"] as Fase[]).filter((f) => f === "base" || anosDaFase(horizonte, f).length) : [];
  const faseEf: Fase = fases.includes(fase) ? fase : (fases[0] ?? "ano1");
  const anosPeriodo = useMemo(() => (horizonte ? anosDaFase(horizonte, faseEf) : []), [horizonte, faseEf]);
  const periodo: Periodo = faseEf === "projecao"
    ? (anoProj !== "todos" && anosPeriodo.some((a) => a.ano === anoProj) ? anoProj : "todos")
    : (anosPeriodo[0]?.ano ?? "todos");
  const setFase = (f: Fase) => { setFaseSt(f); setAnoProj("todos"); };
  const colunas = useMemo(() => (horizonte ? colunasDo(horizonte, periodo, anosDaFase(horizonte, faseEf)) : []), [horizonte, periodo, faseEf]);
  const mesesPeriodo = useMemo(() => colunas.flatMap((c) => c.meses), [colunas]);
  const ROT_FASE: Record<Fase, string> = { base: "Período base zero", ano1: "Período 1 ano", projecao: "Período projeção" };
  // A tela Contas é aberta por Situação atual e conta como parte dela no menu.
  const caminhoMenu = (pathname.startsWith("/contas") || pathname.startsWith("/lancamentos")) ? "/situacao" : pathname;
  const abaAtual = ABAS.find((a) => (a.to === "/" ? caminhoMenu === "/" : caminhoMenu.startsWith(a.to)));
  const emCadastro = pathname.startsWith("/cadastro");
  const modulo = emCadastro || pathname.startsWith("/listas") ? "cadastro"
    : pathname.startsWith("/cartoes") ? "cartoes"
    : pathname.startsWith("/reajustes") ? "reajustes"
    : pathname.startsWith("/provisoes") ? "provisoes"
    : pathname.startsWith("/projecao") ? "projecao"
    : abaAtual ? "analise" : "outro";
  useEffect(() => {
    setExpandidos((atual) => ({ ...atual, [modulo]: true }));
    setMenuAberto(false);
  }, [modulo, pathname]);
  useEffect(() => {
    if (faseEf === "base" && (modulo === "analise" || modulo === "projecao")) {
      navigate({ to: "/cadastro", replace: true });
    }
  }, [faseEf, modulo, navigate]);
  // Preserva as abas disponíveis em cada área.
  const abasVisiveis = area === "PESSOAL" ? ABAS.filter((a) => "pessoal" in a && a.pessoal) : ABAS.filter((a) => !("soPessoal" in a));
  useEffect(() => {
    if (!areaPronta) return;
    if (area !== "PESSOAL") { if (abaAtual && "soPessoal" in abaAtual) navigate({ to: "/", replace: true }); return; }
    if (abaAtual && !("pessoal" in abaAtual && abaAtual.pessoal)) navigate({ to: "/", replace: true });
  }, [area, areaPronta, abaAtual, navigate]);
  const obrigatorio = !isLoading && !config?.base_data;

  async function sair() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  const estiloLink = (ativo: boolean) => `h-auto min-h-9 w-full justify-start whitespace-normal border-l-2 px-3 py-2 text-left text-sm ${ativo ? "border-gold bg-sidebar-accent font-semibold text-sidebar-accent-foreground" : "border-transparent text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"}`;
  const estiloGrupo = "w-full justify-start text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground";
  const fecharMenu = () => setMenuAberto(false);
  const navegacao = (
    <div className="flex h-full min-h-0 flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex items-center gap-3 border-b border-sidebar-border px-5 py-6">
        <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-sidebar-accent text-sidebar-accent-foreground"><span className="text-sm font-bold">FE</span></div>
        <div className="text-sm font-semibold leading-tight text-sidebar-accent-foreground">Fluxo Escritório<br />& Casa</div>
      </div>
      <nav aria-label="Menu principal" className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-4">
        <div className="space-y-2 px-2 pb-2">
          <Button variant="ghost" onClick={() => { setModal(true); fecharMenu(); }} className={`${estiloGrupo} num h-auto whitespace-normal px-0 text-left text-xs`}>
            <CalendarRange />{config?.base_data ? `Base zero ${isoParaBR(config.base_data)}` : "Base zero —"}
          </Button>
          {horizonte ? <p className="num text-xs">{faixaCurta(horizonte)}</p> : null}
        </div>
        <div className="my-3 border-t border-sidebar-border" />
        {MODULOS.map((m) => (
          <Collapsible key={m.id} open={expandidos[m.id] ?? false} onOpenChange={(aberto) => setExpandidos((v) => ({ ...v, [m.id]: aberto }))}>
            <CollapsibleTrigger asChild>
              <Button variant="ghost" className={`${estiloGrupo} ${modulo === m.id ? "font-semibold text-sidebar-accent-foreground" : ""}`}>
                <m.icon />{m.label}<ChevronDown className={`ml-auto transition-transform motion-reduce:transition-none ${expandidos[m.id] ? "rotate-180" : ""}`} />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-1 pb-2 pl-5 pt-1">
              {m.id === "cadastro" ? ABAS_CADASTRO.map((aba) => (
                <Button key={aba.id} asChild variant="ghost" className={estiloLink(emCadastro && cadastroAtual === aba.id)}>
                  <Link to="/cadastro" search={{ aba: aba.id }} aria-current={emCadastro && cadastroAtual === aba.id ? "page" : undefined} onClick={fecharMenu}>{aba.label}</Link>
                </Button>
              )).concat(
                <Button key="listas" asChild variant="ghost" className={estiloLink(pathname.startsWith("/listas"))}>
                  <Link to="/listas" aria-current={pathname.startsWith("/listas") ? "page" : undefined} onClick={fecharMenu}>Listas de seleção</Link>
                </Button>,
              ) : m.id === "provisoes" ? ABAS_PROVISOES.map((aba) => {
                const ativo = modulo === "provisoes" && provisaoAtual === aba.id;
                return (
                  <Button key={aba.id} asChild variant="ghost" className={estiloLink(ativo)}>
                    <Link to="/provisoes" search={{ aba: aba.id }} aria-current={ativo ? "page" : undefined} onClick={fecharMenu}>{aba.label}</Link>
                  </Button>
                );
              }) : m.id === "analise" ? abasVisiveis.map((aba) => (
                <Button key={aba.to} asChild variant="ghost" className={estiloLink(caminhoMenu === aba.to)}>
                  <Link to={aba.to} aria-current={caminhoMenu === aba.to ? "page" : undefined} onClick={fecharMenu}>{aba.label}</Link>
                </Button>
              )) : (
                <Button asChild variant="ghost" className={estiloLink(modulo === m.id)}>
                  <Link to={m.to} aria-current={modulo === m.id ? "page" : undefined} onClick={fecharMenu}>{m.id === "cartoes" ? "Faturas e gastos" : m.id === "reajustes" ? "Entradas" : "Visão da projeção"}</Link>
                </Button>
              )}
            </CollapsibleContent>
          </Collapsible>
        ))}
        <div className="my-3 border-t border-sidebar-border" />
        <Button asChild variant="ghost" className={estiloGrupo}><Link to="/importar" onClick={fecharMenu}><FileSpreadsheet />Importar planilha</Link></Button>
        {modulo === "analise" || modulo === "projecao" ? <div className="[&>button]:w-full [&>button]:justify-start [&>button]:text-sidebar-foreground [&>button]:hover:bg-sidebar-accent [&>button]:hover:text-sidebar-accent-foreground"><BotaoEditorDemonstrativo /></div> : null}
      </nav>
      <div className="border-t border-sidebar-border"><ThemeToggle /></div>
      <div className="flex items-center justify-between border-t border-sidebar-border px-5 py-3">
        <span role="status" className="flex items-center gap-2 text-xs">{salvando ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3" />}{salvando ? "Salvando…" : "Salvo"}</span>
        <Button variant="ghost" size="icon" onClick={sair} aria-label="Sair" title="Sair" className="text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"><LogOut /></Button>
      </div>
    </div>
  );

  return (
    <PeriodoCtx.Provider value={{ horizonte, periodo, colunas, area, fase: faseEf, anosPeriodo, mesesPeriodo }}>
      <EditorDemonstrativoProvider area={area} horizonte={horizonte} mesesPeriodo={mesesPeriodo}>
      <div className="min-h-screen">
        <aside aria-label="Navegação lateral" className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-sidebar-border lg:block">{navegacao}</aside>
        <Sheet open={menuAberto} onOpenChange={setMenuAberto}>
          <SheetContent side="left" className="w-72 max-w-[85vw] border-sidebar-border bg-sidebar p-0 text-sidebar-foreground [&>button]:text-sidebar-foreground">
            <SheetTitle className="sr-only">Menu principal</SheetTitle>
            {navegacao}
          </SheetContent>
        </Sheet>
        <div className="min-w-0 lg:ml-64">
          <header className="sticky top-0 z-30 grid grid-cols-[2.5rem_1fr_2.5rem] items-center gap-y-3 border-b border-border bg-card px-3 py-4 lg:px-6 2xl:grid-cols-[1fr_auto_1fr]">
            <Button variant="ghost" size="icon" aria-label="Abrir menu" title="Abrir menu" onClick={() => setMenuAberto(true)} className="lg:hidden"><Menu /></Button>
            <nav aria-label="Área financeira" className="col-start-2 flex justify-center gap-1">
              {(["ESCRITORIO", "PESSOAL"] as const).map((a) => (
                <Button key={a} variant="ghost" aria-pressed={area === a} onClick={() => setArea(a)} className={`h-10 border-b-2 px-4 sm:px-6 ${area === a ? (a === "ESCRITORIO" ? "border-office bg-office/10 text-office" : "border-personal bg-personal/10 text-personal") : "border-transparent text-muted-foreground"}`}>
                  {a === "ESCRITORIO" ? <><Building2 />Escritório</> : <><House />Pessoal</>}
                </Button>
              ))}
            </nav>
            {horizonte ? <div aria-label="Período dos demonstrativos" className="col-span-3 flex min-w-0 flex-wrap items-center justify-end gap-2 2xl:col-span-1 2xl:col-start-3 2xl:row-start-1">
              <Select value={faseEf} onValueChange={(v) => setFase(v as Fase)}>
                <SelectTrigger aria-label="Selecionar período" className="h-10 min-w-0 flex-1 sm:w-52 sm:flex-none"><SelectValue /></SelectTrigger>
                <SelectContent>{fases.map((f) => <SelectItem key={f} value={f}>{ROT_FASE[f]}</SelectItem>)}</SelectContent>
              </Select>
              {faseEf === "projecao" && anosPeriodo.length > 1 ? <Select value={String(periodo)} onValueChange={(v) => setAnoProj(v === "todos" ? "todos" : Number(v))}>
                <SelectTrigger aria-label="Selecionar ano da projeção" className="num h-10 min-w-0 flex-1 sm:w-44 sm:flex-none"><SelectValue /></SelectTrigger>
                <SelectContent>{anosPeriodo.map((a) => <SelectItem key={a.ano} value={String(a.ano)}>{a.rotuloPeriodo}</SelectItem>)}<SelectItem value="todos">Todos da projeção</SelectItem></SelectContent>
              </Select> : <span className="num text-xs text-muted-foreground">{faseEf === "base" ? `${horizonte.base.ano} · Cadastro` : anosPeriodo.map((a) => a.rotuloPeriodo).join(" · ")}</span>}
            </div> : null}
          </header>
          <main className="min-w-0">{faseEf === "base" && (modulo === "analise" || modulo === "projecao") ? null : children}</main>
        </div>
      </div>
      <ModalBaseZero aberto={obrigatorio || modal} obrigatorio={obrigatorio} config={config} onFechar={() => setModal(false)} />
      </EditorDemonstrativoProvider>
    </PeriodoCtx.Provider>
  );
}

/** Conteúdo provisório de uma aba vazia. */
export function AbaVazia({ titulo, descricao, usaPeriodo }: { titulo: string; descricao: string; usaPeriodo?: boolean }) {
  const { colunas } = usePeriodo();
  return (
    <div className="px-6 py-8 lg:px-10">
      <h1 className="text-2xl font-semibold">{titulo}</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{descricao}</p>
      {usaPeriodo && colunas.length ? (
        <div className="surface-card mt-6 overflow-x-auto p-4">
          <p className="label-eyebrow mb-3">Colunas do período</p>
          <div className="flex gap-2">
            {colunas.map((c) => (
              <span key={c.chave} className="num rounded-md bg-muted px-2 py-1 text-xs whitespace-nowrap">{c.rotulo}</span>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
