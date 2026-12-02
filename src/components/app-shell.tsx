import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient, useIsMutating } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { BarChart3, Building2, Check, ClipboardList, CreditCard, FileSpreadsheet, House, LineChart, LogOut, Loader2, Percent } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useConfig } from "@/lib/config";
import { calcularHorizonte, faixaCurta, isoParaBR, type AnoHorizonte, type Horizonte, type MesRef } from "@/lib/horizonte";
import { formatarMes } from "@/lib/format";
import { ModalBaseZero } from "./modal-base-zero";
import { BotaoEditorDemonstrativo, EditorDemonstrativoProvider } from "./editor-demonstrativo";

const ABAS = [
  { to: "/", label: "Dashboard", periodo: true, pessoal: true },
  { to: "/carteira", label: "Carteira", periodo: false, pessoal: true, soPessoal: true },
  { to: "/dre", label: "DRE", periodo: true, pessoal: true },
  { to: "/situacao", label: "Situação atual", periodo: false },
  { to: "/contas", label: "Contas a pagar e receber", periodo: true },
  { to: "/investimentos", label: "Investimentos", periodo: true },
  { to: "/balanco", label: "Balanço", periodo: true },
] as const;

/** Módulos do topo: Cadastro, Cartões, Reajustes, Projeção e Análise. O Período fica sempre visível. */
const MODULOS = [
  { id: "cadastro", to: "/cadastro", label: "Cadastro", icon: ClipboardList },
  { id: "cartoes", to: "/cartoes", label: "Cartões", icon: CreditCard },
  { id: "reajustes", to: "/reajustes", label: "Reajustes", icon: Percent },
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
  useEffect(() => { if (localStorage.getItem("fluxo-area") === "PESSOAL") setAreaSt("PESSOAL"); setAreaPronta(true); }, []);
  const setArea = (a: Area) => { setAreaSt(a); localStorage.setItem("fluxo-area", a); };
  const pathname = useRouterState({ select: (s) => s.location.pathname });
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
  const abaAtual = ABAS.find((a) => (a.to === "/" ? pathname === "/" : pathname.startsWith(a.to)));
  const modulo = pathname.startsWith("/cadastro") ? "cadastro"
    : pathname.startsWith("/cartoes") ? "cartoes"
    : pathname.startsWith("/reajustes") ? "reajustes"
    : pathname.startsWith("/projecao") ? "projecao"
    : abaAtual ? "analise" : "outro";
  useEffect(() => {
    if (faseEf === "base" && (modulo === "analise" || modulo === "projecao")) {
      navigate({ to: "/cadastro", replace: true });
    }
  }, [faseEf, modulo, navigate]);
  // Na área Pessoal, só Dashboard e Carteira ficam visíveis; as outras abas voltam ao Dashboard.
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

  return (
    <PeriodoCtx.Provider value={{ horizonte, periodo, colunas, area, fase: faseEf, anosPeriodo, mesesPeriodo }}>
      <EditorDemonstrativoProvider area={area} horizonte={horizonte} mesesPeriodo={mesesPeriodo}>
      <div className="min-h-screen">
        <header className="sticky top-0 z-30 border-b border-border bg-card/85 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-6 py-3 lg:px-10">
            <div className="flex items-center gap-3">
              <div className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground">
                <span className="text-sm font-bold">FE</span>
              </div>
              <div className="leading-tight">
                <p className="text-sm font-semibold">Fluxo Escritório & Casa</p>
                <p className="text-xs text-muted-foreground">
                  Entradas − Saídas = Lucro · Lucro − Saídas pessoais = Reserva
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="label-eyebrow">Período</span>
              {horizonte ? (
                <>
                  <Select value={faseEf} onValueChange={(v) => setFase(v as Fase)}>
                    <SelectTrigger className="h-8 w-48"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {fases.map((f) => (
                        <SelectItem key={f} value={f}>{ROT_FASE[f]} · {f === "base" ? `${horizonte.base.ano} · Cadastro` : anosDaFase(horizonte, f).map((a) => a.rotuloPeriodo).join(f === "projecao" ? "–" : ", ").replace(/–.*–/, "–")}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {faseEf === "projecao" && anosPeriodo.length > 1 ? (
                    <Select value={String(periodo)} onValueChange={(v) => setAnoProj(v === "todos" ? "todos" : Number(v))}>
                      <SelectTrigger className="h-8 w-40"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {anosPeriodo.map((a) => <SelectItem key={a.ano} value={String(a.ano)}>{a.rotuloPeriodo}</SelectItem>)}
                        <SelectItem value="todos">Todos da projeção</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : null}
                </>
              ) : null}
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                {salvando ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3" />}
                {salvando ? "Salvando…" : "Salvo"}
              </span>
              <Button variant="outline" size="sm" onClick={() => setModal(true)} className="num">
                {horizonte && config?.base_data
                  ? `Base zero ${isoParaBR(config.base_data)} · ${faixaCurta(horizonte)}`
                  : "Base zero —"}
              </Button>
              <Button size="sm" asChild>
                <Link to="/importar"><FileSpreadsheet className="size-4" />Importar planilha</Link>
              </Button>
              <Button variant="ghost" size="icon" onClick={sair} aria-label="Sair"><LogOut className="size-4" /></Button>
            </div>
          </div>
          <nav aria-label="Módulos" className="flex items-center gap-1 overflow-x-auto bg-sidebar px-6 py-2 lg:px-10">
            {MODULOS.map((m) => (
              <Link key={m.to} to={m.to} aria-current={modulo === m.id ? "page" : undefined}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm whitespace-nowrap ${modulo === m.id ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground shadow-[inset_0_-2px_0_var(--color-gold)]" : "font-medium text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"}`}>
                <m.icon className="size-4" />{m.label}
              </Link>
            ))}
            {modulo !== "cadastro" && modulo !== "cartoes" && modulo !== "reajustes" && modulo !== "outro" ? (
              <div className="ml-auto flex shrink-0 items-center gap-2 [&>button:first-child]:text-sidebar-foreground [&>button:first-child]:hover:bg-sidebar-accent [&>button:first-child]:hover:text-sidebar-accent-foreground">
                <BotaoEditorDemonstrativo />
                <div className="inline-flex shrink-0 rounded-md border bg-background p-0.5">
                  {(["ESCRITORIO", "PESSOAL"] as const).map((a) => (
                    <button key={a} onClick={() => setArea(a)}
                      className={`flex items-center gap-1.5 rounded px-3 py-1 text-sm font-medium whitespace-nowrap ${area === a ? (a === "ESCRITORIO" ? "bg-office text-office-foreground" : "bg-personal text-personal-foreground") : "text-muted-foreground hover:text-foreground"}`}>
                      {a === "ESCRITORIO" ? <><Building2 className="size-4" />Escritório</> : <><House className="size-4" />Pessoal</>}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </nav>
          {modulo === "analise" ? (
            <nav className="flex gap-1 overflow-x-auto px-4 lg:px-8">
              {abasVisiveis.map((a) => (
                <Link
                  key={a.to}
                  to={a.to}
                  activeOptions={{ exact: a.to === "/" }}
                  className="border-b-2 border-transparent px-3 py-2 text-sm font-medium whitespace-nowrap text-muted-foreground hover:text-foreground"
                  activeProps={{ className: "border-primary text-foreground" }}
                >
                  {a.label}
                </Link>
              ))}
            </nav>
          ) : null}
        </header>
        <main className="min-w-0">{faseEf === "base" && (modulo === "analise" || modulo === "projecao") ? null : children}</main>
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
