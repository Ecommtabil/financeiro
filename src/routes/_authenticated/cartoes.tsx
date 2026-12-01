import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronDown, CreditCard, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { ControleParcelasCartao } from "@/components/controle-parcelas-cartao";
import { FaturaCartao } from "@/components/fatura-cartao";
import { BotaoExcluir } from "@/components/botao-excluir";
import { SelLista } from "@/components/listas-cadastro";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  chaveParaCompetenciaUi,
  useAdicionarFaturaItem,
  useAtualizarFaturaItem,
  useCartoes,
  useExcluirCartao,
  useExcluirFatura,
  useFaturaItensDeFaturas,
  useFaturas,
  type AtualizarFaturaItemInput,
  type Fatura,
  type FaturaItem,
} from "@/lib/cartoes";
import { agregarGastosPorCategoria } from "@/lib/categorias-cartao";
import { formatarBRL } from "@/lib/format";
import {
  criarLancamentoAjusteFatura,
  ehAjusteProjecao,
  mediaTotaisFaturas,
  resumoFaturaItens,
  sugerirAjusteFatura,
  type DestinoFatura,
  type TipoFatura,
} from "@/lib/fatura-cartao";

const CORES_CAT = [
  "var(--color-chart-1)", "var(--color-chart-2)", "var(--color-chart-3)",
  "var(--color-chart-4)", "var(--color-chart-5)", "var(--color-primary)",
  "var(--color-muted-foreground)", "var(--color-accent-foreground)", "var(--color-border)",
];

export const Route = createFileRoute("/_authenticated/cartoes")({
  head: () => ({
    meta: [
      { title: "Cartões · Fluxo Escritório & Casa" },
      { name: "description", content: "Controle de faturas de cartão separado dos demonstrativos." },
    ],
  }),
  component: CartoesPage,
});

const seletor = "h-8 rounded-md border border-input bg-background px-2 text-sm";
const tipos: { id: TipoFatura; rotulo: string }[] = [
  { id: "PONTUAL", rotulo: "Pontual" },
  { id: "PARCELA", rotulo: "Parcela" },
  { id: "ASSINATURA", rotulo: "Assinatura" },
];

function CartoesPage() {
  const [busca, setBusca] = useState("");
  const [cartaoId, setCartaoId] = useState<string | null>(null);
  const [abertas, setAbertas] = useState<Set<string>>(() => new Set());
  const cartoes = useCartoes();
  const faturas = useFaturas(cartaoId);
  const faturaIds = useMemo(() => (faturas.data ?? []).map((f) => f.id), [faturas.data]);
  const itensLote = useFaturaItensDeFaturas(faturaIds);
  const excluir = useExcluirFatura();
  const excluirCartao = useExcluirCartao();
  const atualizar = useAtualizarFaturaItem();
  const adicionar = useAdicionarFaturaItem();
  const cartaoSelecionado = (cartoes.data ?? []).find((c) => c.id === cartaoId) ?? null;

  const itensPorFatura = useMemo(() => {
    const map = new Map<string, FaturaItem[]>();
    for (const i of itensLote.data ?? []) {
      const lista = map.get(i.fatura_id) ?? [];
      lista.push(i);
      map.set(i.fatura_id, lista);
    }
    return map;
  }, [itensLote.data]);

  const resumos = useMemo(() => {
    const map = new Map<string, ReturnType<typeof resumoFaturaItens>>();
    for (const f of faturas.data ?? []) {
      map.set(f.id, resumoFaturaItens(itensPorFatura.get(f.id) ?? []));
    }
    return map;
  }, [faturas.data, itensPorFatura]);

  const mediaFaturas = useMemo(() => {
    const totais = (faturas.data ?? [])
      .filter((f) => f.status === "confirmada")
      .map((f) => resumos.get(f.id)?.total ?? 0);
    return mediaTotaisFaturas(totais);
  }, [faturas.data, resumos]);

  const evolucao = useMemo(() => {
    const lista = [...(faturas.data ?? [])]
      .filter((f) => f.status === "confirmada")
      .sort((a, b) => a.competencia.localeCompare(b.competencia));
    return lista.map((f) => {
      const r = resumos.get(f.id) ?? resumoFaturaItens([]);
      return {
        competencia: chaveParaCompetenciaUi(f.competencia),
        Escritório: Math.round(r.porDestino.ESCRITORIO * 100) / 100,
        Pessoal: Math.round(r.porDestino.PESSOAL * 100) / 100,
        Total: Math.round(r.total * 100) / 100,
      };
    });
  }, [faturas.data, resumos]);

  const porCategoria = useMemo(() => {
    const agg = agregarGastosPorCategoria(faturas.data ?? [], itensLote.data ?? []);
    return {
      ...agg,
      porCompetencia: agg.porCompetencia.map((row) => ({
        ...row,
        competencia: chaveParaCompetenciaUi(String(row["competencia"])),
      })),
    };
  }, [faturas.data, itensLote.data]);

  function toggle(id: string) {
    setAbertas((atual) => {
      const next = new Set(atual);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function salvarItem(faturaId: string, item: FaturaItem, patch: Parameters<typeof atualizar.mutateAsync>[0]["patch"]) {
    try {
      await atualizar.mutateAsync({ id: item.id, faturaId, patch });
      toast.success("Lançamento atualizado e consolidado recalculado.");
    } catch (e) {
      toast.error((e as Error).message || "Não foi possível salvar.");
    }
  }

  return (
    <div className="px-6 py-8 lg:px-10">
      <div className="flex flex-wrap items-start gap-4">
        <div className="mr-auto">
          <h1 className="flex items-center gap-2 text-2xl font-semibold">
            <CreditCard className="size-6 text-primary" />Cartões
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Controle à parte de faturas. Demonstrativos recebem só o consolidado Escritório / Pessoal por cartão.
            Depois de importar, revise tipo, categoria e área. O gráfico de categorias usa os lançamentos incluídos.
          </p>
        </div>
        <Input className="h-8 w-72" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar lançamentos…" />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-[220px_1fr]">
        <div className="surface-card p-3">
          <p className="label-eyebrow px-1">Cartões</p>
          <ul className="mt-2 space-y-1">
            <li>
              <button type="button" onClick={() => setCartaoId(null)}
                className={`w-full rounded-md px-2 py-1.5 text-left text-sm ${!cartaoId ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
                Todos
              </button>
            </li>
            {(cartoes.data ?? []).map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => setCartaoId(c.id)}
                  className={`w-full rounded-md px-2 py-1.5 text-left text-sm ${cartaoId === c.id ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
                  {c.nome}
                </button>
              </li>
            ))}
            {!cartoes.data?.length ? <li className="px-2 py-2 text-xs text-muted-foreground">Nenhum cartão ainda. Confirme uma fatura abaixo.</li> : null}
          </ul>
          {cartaoSelecionado ? (
            <div className="mt-3 border-t border-border pt-3">
              <p className="px-1 text-[11px] text-muted-foreground">
                Remove o cartão, todas as faturas e o consolidado do DRE. O nome fica livre para cadastrar de novo.
              </p>
              <div className="mt-2">
                <BotaoExcluir
                  rotulo="Excluir cartão"
                  onConfirmar={() => {
                    void excluirCartao.mutateAsync(cartaoSelecionado.id).then(() => {
                      setCartaoId(null);
                      setAbertas(new Set());
                      toast.success(`Cartão “${cartaoSelecionado.nome}” removido.`);
                    }).catch((e) => toast.error((e as Error).message || "Não foi possível excluir o cartão."));
                  }}
                />
              </div>
            </div>
          ) : null}
        </div>

        <div className="space-y-4">
          <div className="grid gap-4 xl:grid-cols-2">
            <div className="surface-card p-4">
              <p className="label-eyebrow">Evolução das faturas</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Totais por competência{cartaoId ? " deste cartão" : ""} — Escritório e Pessoal.
              </p>
              {evolucao.length ? (
                <div className="mt-3 h-64 w-full">
                  <ResponsiveContainer>
                    <BarChart data={evolucao} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 3" />
                      <XAxis dataKey="competencia" tickLine={false} axisLine={false} fontSize={11} />
                      <YAxis tickFormatter={(v: number) => formatarBRL(v).replace(/\s/g, "")} tickLine={false} axisLine={false} width={72} fontSize={11} />
                      <Tooltip
                        formatter={(v) => formatarBRL(Number(v))}
                        contentStyle={{ background: "var(--color-popover)", border: "1px solid var(--color-border)", borderRadius: 10 }}
                      />
                      <Legend />
                      <Bar dataKey="Escritório" stackId="a" fill="var(--color-chart-1)" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="Pessoal" stackId="a" fill="var(--color-chart-2)" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="mt-4 text-sm text-muted-foreground">Confirme faturas para ver a evolução.</p>
              )}
            </div>

            <div className="surface-card p-4">
              <p className="label-eyebrow">Gastos por categoria</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Detalhe dos lançamentos{cartaoId ? " deste cartão" : ""} — top categorias por competência.
              </p>
              {porCategoria.porCompetencia.length ? (
                <>
                  <div className="mt-3 h-64 w-full">
                    <ResponsiveContainer>
                      <BarChart data={porCategoria.porCompetencia} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 3" />
                        <XAxis dataKey="competencia" tickLine={false} axisLine={false} fontSize={11} />
                        <YAxis tickFormatter={(v: number) => formatarBRL(v).replace(/\s/g, "")} tickLine={false} axisLine={false} width={72} fontSize={11} />
                        <Tooltip
                          formatter={(v) => formatarBRL(Number(v))}
                          contentStyle={{ background: "var(--color-popover)", border: "1px solid var(--color-border)", borderRadius: 10 }}
                        />
                        <Legend />
                        {porCategoria.categoriasTop.map((cat, idx) => (
                          <Bar
                            key={cat}
                            dataKey={cat}
                            stackId="cat"
                            fill={CORES_CAT[idx % CORES_CAT.length]}
                            radius={idx === porCategoria.categoriasTop.length - 1 ? [6, 6, 0, 0] : [0, 0, 0, 0]}
                          />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="mt-3 max-h-40 overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-border text-left text-muted-foreground">
                          <th className="py-1">Categoria</th>
                          <th className="py-1 text-right">Total</th>
                          <th className="py-1 text-right">%</th>
                        </tr>
                      </thead>
                      <tbody>
                        {porCategoria.porCategoria.map((c) => (
                          <tr key={c.categoria} className="border-b border-border/50">
                            <td className="py-1">{c.categoria}</td>
                            <td className="num py-1 text-right">{formatarBRL(c.total)}</td>
                            <td className="num py-1 text-right">{c.pct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <p className="mt-4 text-sm text-muted-foreground">Confirme faturas com categorias para ver o ranking.</p>
              )}
            </div>
          </div>

          <ControleParcelasCartao
            cartoes={(cartoes.data ?? []).map((c) => ({ id: c.id, nome: c.nome }))}
            faturas={(faturas.data ?? []).map((f) => ({
              id: f.id, cartao_id: f.cartao_id, competencia: f.competencia, status: f.status,
            }))}
            itens={(itensLote.data ?? []).map((i) => ({
              id: i.id,
              fatura_id: i.fatura_id,
              descricao: i.descricao,
              valor: i.valor,
              tipo: i.tipo,
              parcela_atual: i.parcela_atual,
              parcelas_total: i.parcelas_total,
              incluir: i.incluir,
            }))}
            cartaoId={cartaoId}
          />

          <div className="space-y-2">
            <p className="label-eyebrow px-1">Faturas</p>
            {(faturas.data ?? []).map((f) => (
              <FaturaAccordion
                key={f.id}
                fatura={f}
                aberta={abertas.has(f.id)}
                onToggle={() => toggle(f.id)}
                itens={itensPorFatura.get(f.id) ?? []}
                resumo={resumos.get(f.id) ?? resumoFaturaItens([])}
                mediaAlvo={mediaFaturas}
                busca={busca}
                salvando={atualizar.isPending || adicionar.isPending}
                onSalvar={(item, patch) => void salvarItem(f.id, item, patch)}
                onAdicionarAjuste={async () => {
                  const itens = itensPorFatura.get(f.id) ?? [];
                  const sugestao = sugerirAjusteFatura({ mediaAlvo: mediaFaturas, itens }) ?? 0;
                  try {
                    await adicionar.mutateAsync({
                      faturaId: f.id,
                      item: criarLancamentoAjusteFatura({ valor: sugestao, destino: "PESSOAL" }),
                    });
                    setAbertas((a) => new Set(a).add(f.id));
                    toast.success(
                      sugestao > 0
                        ? `Projeção adicionada (${formatarBRL(sugestao)} sugerido pela média). Ajuste o valor se quiser.`
                        : "Projeção adicionada. Informe o valor mensal do ajuste.",
                    );
                  } catch (e) {
                    toast.error((e as Error).message || "Não foi possível adicionar.");
                  }
                }}
                onExcluir={() => {
                  void excluir.mutateAsync(f.id).then(() => {
                    setAbertas((a) => { const n = new Set(a); n.delete(f.id); return n; });
                    toast.success("Fatura removida e consolidado recalculado.");
                  }).catch((e) => toast.error((e as Error).message));
                }}
              />
            ))}
            {!faturas.data?.length ? (
              <p className="surface-card px-4 py-6 text-sm text-muted-foreground">Sem faturas neste filtro. Importe uma abaixo.</p>
            ) : null}
          </div>
        </div>
      </div>

      <div className="mt-8">
        <FaturaCartao busca={busca} />
      </div>

      <p className="mt-6 text-xs text-muted-foreground">
        Cadastro geral continua em <Link to="/cadastro" className="underline">Cadastro</Link>. Esta tela é só o controle de cartões.
      </p>
      <div className="mt-2">
        <Button variant="outline" size="sm" asChild><Link to="/cadastro">Voltar ao cadastro</Link></Button>
      </div>
    </div>
  );
}

function FaturaAccordion({
  fatura,
  aberta,
  onToggle,
  itens,
  resumo,
  mediaAlvo,
  busca,
  salvando,
  onSalvar,
  onAdicionarAjuste,
  onExcluir,
}: {
  fatura: Fatura;
  aberta: boolean;
  onToggle: () => void;
  itens: FaturaItem[];
  resumo: ReturnType<typeof resumoFaturaItens>;
  mediaAlvo: number | null;
  busca: string;
  salvando: boolean;
  onSalvar: (item: FaturaItem, patch: AtualizarFaturaItemInput["patch"]) => void;
  onAdicionarAjuste: () => void | Promise<void>;
  onExcluir: () => void;
}) {
  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return itens;
    return itens.filter((i) => `${i.descricao} ${i.categoria}`.toLowerCase().includes(q));
  }, [itens, busca]);

  return (
    <div className="surface-card overflow-hidden">
      <button type="button" onClick={onToggle} className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left hover:bg-muted/40">
        <ChevronDown className={`size-4 shrink-0 transition-transform ${aberta ? "rotate-0" : "-rotate-90"}`} />
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            {chaveParaCompetenciaUi(fatura.competencia)}
            <span className="ml-2 text-xs font-normal text-muted-foreground">{fatura.status}{fatura.arquivo_nome ? ` · ${fatura.arquivo_nome}` : ""}</span>
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Pontual {formatarBRL(resumo.porTipo.PONTUAL)} · Parcela {formatarBRL(resumo.porTipo.PARCELA)} · Assinatura {formatarBRL(resumo.porTipo.ASSINATURA)}
          </p>
        </div>
        <div className="text-right text-xs">
          <p className="num text-sm font-semibold">{formatarBRL(resumo.total)}</p>
          <p className="text-muted-foreground">Esc. {formatarBRL(resumo.porDestino.ESCRITORIO)} · Pes. {formatarBRL(resumo.porDestino.PESSOAL)}</p>
        </div>
      </button>

      {aberta ? (
        <div className="border-t border-border px-4 py-3">
          <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <MiniStat rotulo="Total" valor={resumo.total} />
            <MiniStat rotulo="Pontual" valor={resumo.porTipo.PONTUAL} />
            <MiniStat rotulo="Parcela" valor={resumo.porTipo.PARCELA} />
            <MiniStat rotulo="Assinatura" valor={resumo.porTipo.ASSINATURA} />
            <div className="rounded-md border border-border/80 px-3 py-2 text-xs">
              <p className="text-muted-foreground">Áreas</p>
              <p className="num mt-1 font-medium">Esc. {formatarBRL(resumo.porDestino.ESCRITORIO)}</p>
              <p className="num font-medium">Pes. {formatarBRL(resumo.porDestino.PESSOAL)}</p>
            </div>
          </div>

          <div className="mb-2 flex flex-wrap items-center justify-end gap-2">
            <p className="mr-auto text-xs text-muted-foreground max-w-md">
              Projeção / ajuste completa a média mensal além de parcelas e assinaturas
              {mediaAlvo != null ? ` (média atual ≈ ${formatarBRL(mediaAlvo)})` : ""}.
            </p>
            <Button type="button" variant="outline" size="sm" disabled={salvando} onClick={() => void onAdicionarAjuste()}>
              <Plus className="size-4" />Projeção / ajuste
            </Button>
            <BotaoExcluir rotulo="Excluir fatura" onConfirmar={onExcluir} />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-2">Incluir</th>
                  <th className="py-2">Data</th>
                  <th className="py-2">Descrição</th>
                  <th className="py-2">Tipo</th>
                  <th className="py-2">Parcela</th>
                  <th className="py-2">Categoria</th>
                  <th className="py-2">Área</th>
                  <th className="py-2 text-right">Valor</th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map((i) => (
                  <tr key={i.id} className={`border-b border-border/60 ${i.incluir ? "" : "opacity-45"}`}>
                    <td className="py-1.5 pr-2">
                      <Checkbox
                        checked={i.incluir}
                        disabled={salvando}
                        onCheckedChange={(v) => onSalvar(i, { incluir: !!v })}
                      />
                    </td>
                    <td className="num py-1.5 whitespace-nowrap">{i.data || "—"}</td>
                    <td className="max-w-xs py-1.5 truncate" title={i.descricao}>
                      {i.descricao}
                      {ehAjusteProjecao(i) ? <span className="ml-1 text-[10px] uppercase text-muted-foreground">projeção</span> : null}
                    </td>
                    <td className="py-1.5">
                      <select
                        className={seletor}
                        value={i.tipo}
                        disabled={salvando}
                        onChange={(e) => {
                          const tipo = e.target.value as TipoFatura;
                          onSalvar(i, {
                            tipo,
                            parcelaAtual: tipo === "PARCELA" ? i.parcela_atual ?? 1 : null,
                            parcelasTotal: tipo === "PARCELA" ? i.parcelas_total ?? 2 : null,
                          });
                        }}
                      >
                        {tipos.map((t) => <option key={t.id} value={t.id}>{t.rotulo}</option>)}
                      </select>
                    </td>
                    <td className="py-1.5 whitespace-nowrap">
                      {i.tipo === "PARCELA" ? (
                        <div className="flex items-center gap-1">
                          <Input
                            type="number" min={1} max={360} className="num h-8 w-14"
                            disabled={salvando}
                            value={i.parcela_atual ?? ""}
                            onBlur={(e) => {
                              const n = Number(e.target.value) || null;
                              if (n !== i.parcela_atual) onSalvar(i, { parcelaAtual: n });
                            }}
                            onChange={() => undefined}
                            defaultValue={i.parcela_atual ?? ""}
                            key={`pa-${i.id}-${i.parcela_atual}`}
                          />
                          <span>/</span>
                          <Input
                            type="number" min={2} max={360} className="num h-8 w-14"
                            disabled={salvando}
                            defaultValue={i.parcelas_total ?? ""}
                            key={`pt-${i.id}-${i.parcelas_total}`}
                            onBlur={(e) => {
                              const n = Number(e.target.value) || null;
                              if (n !== i.parcelas_total) onSalvar(i, { parcelasTotal: n });
                            }}
                          />
                        </div>
                      ) : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="py-1.5">
                      <SelLista
                        lista="cad_categorias"
                        value={i.categoria}
                        onChange={(v) => {
                          if (salvando) return;
                          onSalvar(i, { categoria: v ?? "OUTROS" });
                        }}
                      />
                    </td>
                    <td className="py-1.5">
                      <select
                        className={seletor}
                        value={i.destino === "ESCRITORIO" ? "ESCRITORIO" : "PESSOAL"}
                        disabled={salvando}
                        onChange={(e) => onSalvar(i, { destino: e.target.value as DestinoFatura })}
                      >
                        <option value="PESSOAL">Pessoal</option>
                        <option value="ESCRITORIO">Escritório</option>
                      </select>
                    </td>
                    <td className="py-1.5 text-right">
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        className="num ml-auto h-8 w-28 text-right"
                        disabled={salvando}
                        defaultValue={Number(i.valor)}
                        key={`vl-${i.id}-${i.valor}`}
                        onBlur={(e) => {
                          const n = Number(e.target.value);
                          if (!Number.isFinite(n) || n < 0 || n === Number(i.valor)) return;
                          onSalvar(i, { valor: n });
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!visiveis.length ? <p className="py-4 text-center text-sm text-muted-foreground">Nenhum lançamento neste filtro.</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function MiniStat({ rotulo, valor }: { rotulo: string; valor: number }) {
  return (
    <div className="rounded-md border border-border/80 px-3 py-2 text-xs">
      <p className="text-muted-foreground">{rotulo}</p>
      <p className="num mt-1 font-semibold">{formatarBRL(valor)}</p>
    </div>
  );
}
