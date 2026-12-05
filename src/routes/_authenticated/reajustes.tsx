import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { RotateCcw, Save, Search, X } from "lucide-react";
import { toast } from "sonner";
import { BotaoConfirmar } from "@/components/botao-confirmar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { LinkImportar } from "@/components/link-importar";
import { usePeriodo } from "@/components/app-shell";
import { chaveCatEntrada, chaveMes, fator, regraDo, valorEntrada, type Regra } from "@/lib/calc";
import { useConfig, useSalvarConfig, type Config } from "@/lib/config";
import { useLista, type Entrada } from "@/lib/dados";
import { formatarBRL, formatarNumero } from "@/lib/format";
import { norm } from "@/lib/importacao";
import { aplicarRascunho, lerPercentual, rascunhoComPercentual, rascunhoComSobe, rascunhoSemRegra, type Rascunho } from "@/lib/reajustes-lote";
import type { Json } from "@/integrations/supabase/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/reajustes")({
  head: () => ({
    meta: [
      { title: "Reajustes das entradas · Fluxo Escritório & Casa" },
      { name: "description", content: "Selecione entradas do escritório e ajuste os percentuais de reajuste em lote, na tela ou por planilha." },
      { property: "og:title", content: "Reajustes das entradas · Fluxo Escritório & Casa" },
      { property: "og:description", content: "Selecione entradas do escritório e ajuste os percentuais de reajuste em lote, na tela ou por planilha." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Reajustes,
});

const sel = "h-9 rounded-md border border-input bg-background px-2 text-sm";
const ATALHOS = [0, 2.5, 5, 5.92, 10];
const SITUACOES = [
  ["TODAS", "Todas as situações"],
  ["SIM", "Reajustam"],
  ["NAO", "Não reajustam"],
  ["INDIVIDUAL", "Com percentual individual"],
  ["ALTERADAS", "Alteradas e não salvas"],
] as const;
type Situacao = (typeof SITUACOES)[number][0];

type Linha = {
  id: string;
  nome: string;
  categoria: string;
  indice: number;
  sobe: boolean;
  excecao: boolean;
  alterada: boolean;
  base: number;
  projetado: number;
};

function Reajustes() {
  const { horizonte: h } = usePeriodo();
  const { data: cfg } = useConfig();
  const salvar = useSalvarConfig();
  const entradasQuery = useLista("entradas");
  const entradas = entradasQuery.data ?? [];
  const [busca, setBusca] = useState("");
  const [categoriaF, setCategoriaF] = useState("TODAS");
  const [situacaoF, setSituacaoF] = useState<Situacao>("TODAS");
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [rascunho, setRascunho] = useState<Rascunho>({});
  const [pctLote, setPctLote] = useState("");
  const ultimoClique = useRef<number | null>(null);

  const regrasSalvas = useMemo(() => ((cfg?.regras_item ?? {}) as Record<string, Regra>), [cfg]);
  const regrasNovas = useMemo(() => aplicarRascunho(regrasSalvas, rascunho), [regrasSalvas, rascunho]);

  const linhas = useMemo<Linha[]>(() => {
    if (!h || !cfg) return [];
    const cfgEf = { ...cfg, regras_item: regrasNovas as unknown as Json } as Config;
    const mes = { ano: h.y0, mes: cfg.reajuste_mes };
    const chave = chaveMes(mes);
    return entradas.map((registro: Entrada) => {
      const regra = regraDo(cfgEf, registro.id, chaveCatEntrada(registro), "E");
      const base = valorEntrada(registro, chave);
      return {
        id: registro.id,
        nome: registro.empresa,
        categoria: registro.carteira?.trim() || "Sem carteira",
        indice: regra.indice,
        sobe: regra.sobe !== false,
        excecao: registro.id in regrasNovas,
        alterada: registro.id in rascunho,
        base,
        projetado: base * fator(mes, h, cfg.reajuste_mes, regra),
      };
    }).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [h, cfg, entradas, regrasNovas, rascunho]);

  const categorias = useMemo(() => [...new Set(linhas.map((l) => l.categoria))].sort((a, b) => a.localeCompare(b, "pt-BR")), [linhas]);
  const q = norm(busca);
  const visiveis = linhas.filter((l) =>
    (categoriaF === "TODAS" || l.categoria === categoriaF) &&
    (situacaoF === "TODAS" || (situacaoF === "SIM" && l.sobe) || (situacaoF === "NAO" && !l.sobe) || (situacaoF === "INDIVIDUAL" && l.excecao) || (situacaoF === "ALTERADAS" && l.alterada)) &&
    (!q || norm(`${l.nome} ${l.categoria}`).includes(q)),
  );
  const baseFiltrada = visiveis.reduce((total, l) => total + l.base, 0);
  const impactoFiltrado = visiveis.reduce((total, l) => total + l.projetado - l.base, 0);
  const selecionadas = linhas.filter((l) => marcadas.has(l.id));
  const pendentes = Object.keys(rascunho).length;
  const visiveisMarcadas = visiveis.filter((l) => marcadas.has(l.id)).length;
  const todasVisiveis = visiveis.length > 0 && visiveisMarcadas === visiveis.length;

  if (!h || !cfg || entradasQuery.isLoading) {
    return <div className="px-6 py-8 text-muted-foreground lg:px-10">Carregando…</div>;
  }

  const marcar = (indice: number, id: string, valor: boolean, intervalo: boolean) => {
    setMarcadas((atual) => {
      const novo = new Set(atual);
      const de = intervalo && ultimoClique.current !== null ? Math.min(ultimoClique.current, indice) : indice;
      const ate = intervalo && ultimoClique.current !== null ? Math.max(ultimoClique.current, indice) : indice;
      for (const l of visiveis.slice(de, ate + 1)) { if (valor) novo.add(l.id); else novo.delete(l.id); }
      if (!intervalo) { if (valor) novo.add(id); else novo.delete(id); }
      return novo;
    });
    ultimoClique.current = indice;
  };
  const marcarVisiveis = (valor: boolean) => setMarcadas((atual) => {
    const novo = new Set(atual);
    for (const l of visiveis) { if (valor) novo.add(l.id); else novo.delete(l.id); }
    return novo;
  });
  const aplicarPct = (indice: number) => {
    if (!selecionadas.length) { toast.error("Marque ao menos uma entrada."); return; }
    setRascunho((r) => rascunhoComPercentual(r, selecionadas.map((l) => l.id), indice));
    setPctLote("");
  };
  const aplicarPctDigitado = () => {
    const n = lerPercentual(pctLote);
    if (n === undefined) { toast.error("Informe um percentual válido, como 5,92."); return; }
    aplicarPct(n);
  };
  const salvarTudo = async () => {
    try {
      await salvar.mutateAsync({ regras_item: regrasNovas as unknown as NonNullable<Json> });
      toast.success(`${pendentes} ${pendentes === 1 ? "reajuste salvo" : "reajustes salvos"}.`);
      setRascunho({});
      setMarcadas(new Set());
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="space-y-6 px-6 py-6 lg:px-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Reajustes das entradas</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">Entradas do escritório. Marque as entradas, aplique um percentual a todas de uma vez ou digite o percentual direto na linha, e salve no final. A planilha continua disponível.</p>
        </div>
        <LinkImportar tipo="reajustes" rotulo="Importar reajustes por planilha" variant="outline" />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Resumo rotulo="Entradas cadastradas" valor={String(linhas.length)} />
        <Resumo rotulo="Entradas no filtro" valor={String(visiveis.length)} />
        <Resumo rotulo="Valor base mensal" valor={formatarBRL(baseFiltrada)} />
        <Resumo rotulo={`Variação mensal em ${h.y0}`} valor={`${impactoFiltrado > 0 ? "+" : ""}${formatarBRL(impactoFiltrado)}`} destaque />
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Filtrar por carteira" className={sel} value={categoriaF} onChange={(e) => setCategoriaF(e.target.value)}>
            <option value="TODAS">Todas as carteiras</option>
            {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select aria-label="Filtrar por situação" className={sel} value={situacaoF} onChange={(e) => setSituacaoF(e.target.value as Situacao)}>
            {SITUACOES.map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
          </select>
          <div className="relative min-w-60 flex-1">
            <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input aria-label="Buscar entrada" className="pl-8" placeholder="Buscar entrada ou carteira" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </div>
        </div>

        <div className="surface-card z-20 space-y-3 p-3 lg:sticky lg:top-2" role="region" aria-label="Edição em lote">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold"><span className="num">{selecionadas.length}</span> {selecionadas.length === 1 ? "entrada marcada" : "entradas marcadas"}</span>
            <Button type="button" size="sm" variant="ghost" onClick={() => marcarVisiveis(true)}>Marcar as {visiveis.length} do filtro</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setMarcadas(new Set(linhas.map((l) => l.id)))}>Marcar todas</Button>
            <Button type="button" size="sm" variant="ghost" disabled={!marcadas.size} onClick={() => setMarcadas(new Set())}>Limpar seleção</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">Aplicar às marcadas:</span>
            {ATALHOS.map((a) => (
              <Button key={a} type="button" size="sm" variant="secondary" className="num" disabled={!selecionadas.length} onClick={() => aplicarPct(a)}>{formatarNumero(a)}%</Button>
            ))}
            <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); aplicarPctDigitado(); }}>
              <Input aria-label="Outro percentual" inputMode="decimal" placeholder="Outro %" className="num h-8 w-24" value={pctLote} onChange={(e) => setPctLote(e.target.value)} />
              <Button type="submit" size="sm" disabled={!selecionadas.length || !pctLote.trim()}>Aplicar</Button>
            </form>
            <span className="mx-1 hidden h-5 w-px bg-border sm:block" />
            <Button type="button" size="sm" variant="outline" disabled={!selecionadas.length} onClick={() => setRascunho((r) => rascunhoComSobe(r, selecionadas, false))}>Não reajustar</Button>
            <Button type="button" size="sm" variant="outline" disabled={!selecionadas.length} onClick={() => setRascunho((r) => rascunhoComSobe(r, selecionadas, true))}>Reajustar</Button>
            <BotaoConfirmar disabled={!selecionadas.length} onConfirmar={() => setRascunho((r) => rascunhoSemRegra(r, selecionadas.map((l) => l.id)))}>Voltar ao padrão</BotaoConfirmar>
          </div>
          {pendentes > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-sm">
              <span className="font-semibold text-warning"><span className="num">{pendentes}</span> {pendentes === 1 ? "alteração ainda não salva" : "alterações ainda não salvas"}</span>
              <Button type="button" size="sm" disabled={salvar.isPending} onClick={salvarTudo}><Save className="size-4" />{salvar.isPending ? "Salvando…" : "Salvar alterações"}</Button>
              <Button type="button" size="sm" variant="ghost" disabled={salvar.isPending} onClick={() => setRascunho({})}><X className="size-4" />Descartar</Button>
            </div>
          )}
        </div>

        <div className="surface-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b text-right">
                <th className="w-10 px-3 py-3 text-left"><Checkbox aria-label="Marcar todas as entradas do filtro" checked={todasVisiveis ? true : visiveisMarcadas ? "indeterminate" : false} onCheckedChange={(v) => marcarVisiveis(v === true)} /></th>
                <th className="px-3 py-3 text-left">Entrada</th>
                <th className="px-3 py-3 text-left">Carteira</th>
                <th className="px-3 py-3 text-left">Reajustar</th>
                <th className="px-3 py-3">Índice anual %</th>
                <th className="px-3 py-3">Valor base/mês</th>
                <th className="px-3 py-3">Em {h.y0}/mês</th>
                <th className="px-3 py-3">Diferença/mês</th>
                <th className="w-10 px-2 py-3" />
              </tr>
            </thead>
            <tbody>
              {visiveis.map((l, i) => {
                const diferenca = l.projetado - l.base;
                const marcada = marcadas.has(l.id);
                return (
                  <tr key={l.id} className={cn("border-b last:border-0", marcada && "bg-secondary/60", l.alterada && "border-l-2 border-l-warning")}>
                    <td className="px-3 py-2"><Checkbox aria-label={`Marcar ${l.nome}`} checked={marcada} onClick={(e) => { e.preventDefault(); marcar(i, l.id, !marcada, e.shiftKey); }} /></td>
                    <td className="px-3 py-2 font-medium">{l.nome}{l.excecao && <span className="chip-base ml-2 bg-secondary text-secondary-foreground">individual</span>}{l.alterada && <span className="chip-base ml-2 bg-warning/15 text-warning">não salvo</span>}</td>
                    <td className="px-3 py-2">{l.categoria}</td>
                    <td className="px-3 py-2">
                      <select aria-label={`Reajustar ${l.nome}`} className="h-8 rounded-md border border-input bg-background px-2 text-sm" value={l.sobe ? "S" : "N"}
                        onChange={(e) => setRascunho((r) => rascunhoComSobe(r, [l], e.target.value === "S"))}>
                        <option value="S">Sim</option>
                        <option value="N">Não</option>
                      </select>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Input key={`${l.id}-${l.indice}`} aria-label={`Índice anual de ${l.nome}`} inputMode="decimal" className="num ml-auto h-8 w-24 text-right" defaultValue={formatarNumero(l.indice)}
                        onFocus={(e) => e.target.select()}
                        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                        onBlur={(e) => {
                          const n = lerPercentual(e.target.value);
                          if (n === undefined) { toast.error("Informe um percentual válido, como 5,92."); e.target.value = formatarNumero(l.indice); return; }
                          if (n !== l.indice) setRascunho((r) => ({ ...r, [l.id]: { indice: n, sobe: l.sobe } }));
                          else e.target.value = formatarNumero(l.indice);
                        }} />
                    </td>
                    <td className="num px-3 py-2 text-right">{formatarBRL(l.base)}</td>
                    <td className="num px-3 py-2 text-right font-semibold">{formatarBRL(l.projetado)}</td>
                    <td className={cn("num px-3 py-2 text-right", diferenca > 0 && "text-positive", diferenca < 0 && "text-negative")}>{diferenca > 0 ? "+" : ""}{formatarBRL(diferenca)}</td>
                    <td className="px-2 py-2 text-right">
                      {l.alterada && (
                        <Button type="button" size="icon" variant="ghost" className="size-8" aria-label={`Desfazer alteração de ${l.nome}`}
                          onClick={() => setRascunho((r) => { const novo = { ...r }; delete novo[l.id]; return novo; })}><RotateCcw className="size-4" /></Button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!visiveis.length && <tr><td colSpan={9} className="px-3 py-8 text-center text-muted-foreground">Nenhuma entrada encontrada com estes filtros.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">Dica: clique em uma caixa e, segurando Shift, clique em outra para marcar todas as entradas entre elas. Nada é gravado até você clicar em "Salvar alterações". Para corrigir vigências ou valores cadastrados, use o Cadastro.</p>
      </section>
    </div>
  );
}

function Resumo({ rotulo, valor, destaque = false }: { rotulo: string; valor: string; destaque?: boolean }) {
  return <div className="surface-card p-4"><div className="label-eyebrow">{rotulo}</div><div className={cn("num mt-1 text-lg font-semibold", destaque && "text-primary")}>{valor}</div></div>;
}
