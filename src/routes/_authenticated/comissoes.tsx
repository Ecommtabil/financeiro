import { createFileRoute, Link } from "@tanstack/react-router";
import { Fragment, useMemo, useState } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, FileText, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BotaoExcluir } from "@/components/botao-excluir";
import { LinkImportar } from "@/components/link-importar";
import { usePeriodo } from "@/components/app-shell";
import { useConfig } from "@/lib/config";
import { useLista } from "@/lib/dados";
import { chaveMes, totaisHorizonte } from "@/lib/calc";
import { alcance, comissoesDoMes, lerMesAno, mostrarMesAno, type Comissao } from "@/lib/comissoes";
import { useComissoes, useExcluirComissao, useSalvarComissao } from "@/lib/comissoes-dados";
import { gerarPdfTabela, type LinhaPdf } from "@/lib/relatorio-pdf";
import { formatarBRL, formatarMes, formatarNumero } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/comissoes")({
  head: () => ({
    meta: [
      { title: "Comissões · Fluxo Escritório & Casa" },
      { name: "description", content: "Controle de comissões sobre a receita da DRE, por mês, mês a mês ou por ano." },
      { property: "og:title", content: "Comissões · Fluxo Escritório & Casa" },
      { property: "og:description", content: "Controle de comissões sobre a receita da DRE, por mês, mês a mês ou por ano." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Comissoes,
});

type Vista = "ano" | "mes" | "unico";
const campo = "h-9 rounded-md border bg-background px-2 text-sm";
const semAcento = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase();

function Comissoes() {
  const { horizonte: h, periodo, anosPeriodo } = usePeriodo();
  const { data: cfg } = useConfig();
  const ent = useLista("entradas"), sai = useLista("saidas"), pes = useLista("entradas_pessoais");
  const regrasQ = useComissoes();
  const [vista, setVista] = useState<Vista>("mes");
  const [anoMes, setAnoMes] = useState<number | null>(null);
  const [mesSel, setMesSel] = useState("");
  const [abertos, setAbertos] = useState<Set<string>>(new Set());

  const dados = useMemo(() => (ent.data && sai.data && pes.data ? { entradas: ent.data, saidas: sai.data, pessoais: pes.data } : null), [ent.data, sai.data, pes.data]);
  const porMes = useMemo(() => (h && cfg && dados ? totaisHorizonte(dados, cfg, h) : null), [h, cfg, dados]);

  if (!h || !cfg || !dados || !porMes || !regrasQ.data) return <div className="px-6 py-8 text-muted-foreground lg:px-10">Carregando…</div>;
  const regras = regrasQ.data;

  const anoEfetivo = anoMes ?? (typeof periodo === "number" ? periodo : anosPeriodo[0]?.ano);
  const anoObj = anosPeriodo.find((a) => a.ano === anoEfetivo) ?? anosPeriodo[0];
  const mesesAno = anoObj?.meses ?? [];
  const mesUnico = mesesAno.find((x) => `${x.ano}-${x.mes}` === mesSel) ?? mesesAno[0];
  const base = vista === "ano"
    ? anosPeriodo.map((a) => ({ chave: `A${a.ano}`, rotulo: a.rotulo, meses: a.meses }))
    : vista === "unico"
      ? (mesUnico ? [{ chave: `${mesUnico.ano}-${mesUnico.mes}`, rotulo: formatarMes(mesUnico.ano, mesUnico.mes), meses: [mesUnico] }] : [])
      : mesesAno.map((m) => ({ chave: `${m.ano}-${m.mes}`, rotulo: formatarMes(m.ano, m.mes), meses: [m] }));

  // por coluna: receita da DRE, comissão lançada na DRE (categoria Comissões) e comissões calculadas
  const cols = base.map((c) => {
    let receita = 0, lancado = 0;
    const porPessoa = new Map<string, number>(), porCliente = new Map<string, number>();
    for (const m of c.meses) {
      const t = porMes.get(chaveMes(m));
      receita += t?.E ?? 0;
      for (const [cat, v] of Object.entries(t?.porCatEscritorio ?? {})) if (semAcento(cat).includes("COMISS")) lancado += v;
      for (const l of comissoesDoMes(m, regras, dados, cfg, h)) {
        porPessoa.set(l.comissionado, (porPessoa.get(l.comissionado) ?? 0) + l.valor);
        const k = `${l.comissionado}|${l.cliente}`;
        porCliente.set(k, (porCliente.get(k) ?? 0) + l.valor);
      }
    }
    return { ...c, receita, lancado, porPessoa, porCliente, total: [...porPessoa.values()].reduce((s, v) => s + v, 0) };
  });
  const somaCols = (f: (c: (typeof cols)[number]) => number) => cols.reduce((s, c) => s + f(c), 0);
  const receitaT = somaCols((c) => c.receita), lancadoT = somaCols((c) => c.lancado), totalT = somaCols((c) => c.total);
  const pessoas = [...new Set(regras.map((r) => r.comissionado.trim()))].sort((a, b) => somaCols((c) => c.porPessoa.get(b) ?? 0) - somaCols((c) => c.porPessoa.get(a) ?? 0) || a.localeCompare(b));
  const clientesDe = (p: string) => [...new Set(cols.flatMap((c) => [...c.porCliente.keys()].filter((k) => k.startsWith(`${p}|`))))]
    .sort((a, b) => somaCols((c) => c.porCliente.get(b) ?? 0) - somaCols((c) => c.porCliente.get(a) ?? 0));
  const pct = (v: number, b: number) => (b ? `${formatarNumero((v / b) * 100, 2)}%` : "—");
  const rotPeriodo = vista === "ano" ? anosPeriodo.map((a) => a.rotulo).join(", ") : vista === "unico" ? cols[0]?.rotulo ?? "" : anoObj?.rotulo ?? "";
  const alterna = (id: string) => setAbertos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const pdf = async () => {
    const linhas: LinhaPdf[] = [{ rotulo: "Receita bruta (DRE)", nivel: 0, valores: [...cols.map((c) => c.receita), receitaT] }];
    for (const p of pessoas) {
      linhas.push({ rotulo: p, nivel: 0, forte: true, valores: [...cols.map((c) => c.porPessoa.get(p) ?? 0), somaCols((c) => c.porPessoa.get(p) ?? 0)] });
      for (const k of clientesDe(p)) linhas.push({ rotulo: k.slice(p.length + 1), nivel: 1, valores: [...cols.map((c) => c.porCliente.get(k) ?? 0), somaCols((c) => c.porCliente.get(k) ?? 0)] });
    }
    linhas.push({ rotulo: "Total de comissões", nivel: 0, forte: true, valores: [...cols.map((c) => c.total), totalT] });
    linhas.push({ rotulo: "Lançado na DRE (categoria Comissões)", nivel: 0, valores: [...cols.map((c) => c.lancado), lancadoT] });
    linhas.push({ rotulo: "Diferença (calculado - lançado)", nivel: 0, valores: [...cols.map((c) => c.total - c.lancado), totalT - lancadoT] });
    await gerarPdfTabela({
      titulo: "Relatório de comissões · Escritório", subtitulo: `Período: ${rotPeriodo}`,
      colunas: [...cols.map((c) => c.rotulo), "Total"], linhas,
      arquivo: `comissoes-${rotPeriodo.replace(/[^\w]+/g, "-")}.pdf`,
      extra: { titulo: "Regras de comissão", cabecalho: ["Comissionado", "Aplica-se a", "%", "Vigência"], linhas: regras.map((r) => [r.comissionado, alcance(r), formatarNumero(Number(r.percentual)), [mostrarMesAno(r.inicio) || "início", mostrarMesAno(r.fim) || "sem fim"].join(" a ")]) },
    });
  };

  return (
    <div className="space-y-5 px-6 py-6 lg:px-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Comissões</h1>
          <p className="text-sm text-muted-foreground">Percentual sobre a receita da <Link to="/dre" className="underline">DRE</Link> · {rotPeriodo}</p>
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
          <LinkImportar tipo="comissoes" rotulo="Importar planilha" />
        </div>
      </div>

      <div className="grid gap-4 rounded-lg border bg-card px-5 py-4 sm:grid-cols-2 lg:grid-cols-4">
        <Ind rotulo="Receita bruta (DRE)" v={receitaT} />
        <Ind rotulo="Comissões calculadas" v={totalT} extra={`${pct(totalT, receitaT)} da receita`} />
        <Ind rotulo="Lançado na DRE" v={lancadoT} extra="saídas da categoria Comissões" />
        <Ind rotulo="Diferença" v={totalT - lancadoT} extra="calculado − lançado na DRE" />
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
            {pessoas.length === 0 ? <tr><td colSpan={cols.length + 3} className="px-3 py-6 text-center text-muted-foreground">Nenhuma comissão cadastrada. Adicione a primeira regra abaixo.</td></tr> : null}
            {pessoas.map((p) => {
              const tp = somaCols((c) => c.porPessoa.get(p) ?? 0), aberto = abertos.has(p), filhos = clientesDe(p);
              return (
                <Fragment key={p}>
                  <tr className="border-t font-semibold">
                    <td className="sticky left-0 bg-card px-3 py-2">
                      <button type="button" aria-expanded={aberto} disabled={!filhos.length} onClick={() => alterna(p)} className="inline-flex items-center gap-1 text-left">
                        {aberto ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}{p}
                      </button>
                    </td>
                    {cols.map((c) => <td key={c.chave} className="num px-3 py-2 text-right">{formatarNumero(c.porPessoa.get(p) ?? 0)}</td>)}
                    <td className="num px-3 py-2 text-right">{formatarNumero(tp)}</td>
                    <td className="num px-3 py-2 text-right text-muted-foreground">{pct(tp, receitaT)}</td>
                  </tr>
                  {aberto ? filhos.map((k) => {
                    const tc = somaCols((c) => c.porCliente.get(k) ?? 0);
                    return (
                      <tr key={k} className="text-muted-foreground">
                        <td className="sticky left-0 bg-card py-1.5 pl-9 pr-3">{k.slice(p.length + 1)}</td>
                        {cols.map((c) => <td key={c.chave} className="num px-3 py-1.5 text-right">{formatarNumero(c.porCliente.get(k) ?? 0)}</td>)}
                        <td className="num px-3 py-1.5 text-right">{formatarNumero(tc)}</td>
                        <td className="num px-3 py-1.5 text-right">{pct(tc, receitaT)}</td>
                      </tr>
                    );
                  }) : null}
                </Fragment>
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
              <td className="sticky left-0 bg-card px-3 py-2">Lançado na DRE (categoria Comissões)</td>
              {cols.map((c) => <td key={c.chave} className="num px-3 py-2 text-right">{formatarNumero(c.lancado)}</td>)}
              <td className="num px-3 py-2 text-right">{formatarNumero(lancadoT)}</td><td />
            </tr>
          </tfoot>
        </table>
      </div>

      <Regras regras={regras} clientes={[...new Set(dados.entradas.map((e) => e.empresa.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b))}
        carteiras={[...new Set(dados.entradas.map((e) => e.carteira?.trim() ?? "").filter(Boolean))].sort((a, b) => a.localeCompare(b))} />
    </div>
  );
}

function Ind({ rotulo, v, extra }: { rotulo: string; v: number; extra?: string }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{rotulo}</div>
      <div className={`num text-2xl font-semibold ${v < 0 ? "text-negative" : ""}`}>{formatarBRL(v)}</div>
      {extra ? <div className="text-xs text-muted-foreground">{extra}</div> : null}
    </div>
  );
}

type Alvo = "tudo" | "carteira" | "cliente";
function Regras({ regras, clientes, carteiras }: { regras: Comissao[]; clientes: string[]; carteiras: string[] }) {
  const salvar = useSalvarComissao(), excluir = useExcluirComissao();
  const [nome, setNome] = useState(""), [alvo, setAlvo] = useState<Alvo>("cliente"), [valorAlvo, setValorAlvo] = useState("");
  const [pct, setPct] = useState(""), [ini, setIni] = useState(""), [fim, setFim] = useState("");
  const erro = (e: Error) => toast.error(e.message);
  const numero = (t: string) => Number(t.replace(/\./g, "").replace(",", "."));

  function adicionar(ev: React.FormEvent) {
    ev.preventDefault();
    const p = numero(pct), i = lerMesAno(ini), f = lerMesAno(fim);
    if (!nome.trim()) return void toast.error("Informe o comissionado.");
    if (!pct.trim() || isNaN(p) || p <= 0) return void toast.error("Informe o percentual da comissão.");
    if (alvo !== "tudo" && !valorAlvo.trim()) return void toast.error(alvo === "cliente" ? "Escolha o cliente." : "Escolha a carteira.");
    if (alvo === "cliente" && !clientes.includes(valorAlvo.trim())) return void toast.error("Cliente não encontrado nas Entradas do escritório.");
    if (i === undefined || f === undefined) return void toast.error("Use mês/ano no formato mm/aaaa.");
    salvar.mutate({ v: { comissionado: nome.trim(), cliente: alvo === "cliente" ? valorAlvo.trim() : null, carteira: alvo === "carteira" ? valorAlvo.trim() : null, percentual: p, inicio: i, fim: f } }, {
      onSuccess: () => { toast.success("Comissão adicionada."); setValorAlvo(""); },
      onError: erro,
    });
  }
  const mudar = (r: Comissao, v: Partial<Comissao>) => salvar.mutate({ id: r.id, v }, { onError: erro });

  return (
    <section className="space-y-3 rounded-lg border bg-card p-5">
      <div>
        <h2 className="text-lg font-semibold">Regras de comissão</h2>
        <p className="text-sm text-muted-foreground">Cada regra dá a um comissionado um percentual da mensalidade de um cliente, de uma carteira ou de toda a receita.</p>
      </div>
      <form onSubmit={adicionar} className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-xs text-muted-foreground">Comissionado
          <Input list="lista-comissionados" value={nome} onChange={(e) => setNome(e.target.value)} className="h-9 w-44" />
        </label>
        <datalist id="lista-comissionados">{[...new Set(regras.map((r) => r.comissionado))].map((n) => <option key={n} value={n} />)}</datalist>
        <label className="grid gap-1 text-xs text-muted-foreground">Aplica-se a
          <select value={alvo} onChange={(e) => { setAlvo(e.target.value as Alvo); setValorAlvo(""); }} className={campo}>
            <option value="cliente">Um cliente</option><option value="carteira">Uma carteira</option><option value="tudo">Toda a receita</option>
          </select>
        </label>
        {alvo === "cliente" ? (
          <label className="grid gap-1 text-xs text-muted-foreground">Cliente
            <Input list="lista-clientes" value={valorAlvo} onChange={(e) => setValorAlvo(e.target.value)} placeholder="Digite para buscar" className="h-9 w-64" />
            <datalist id="lista-clientes">{clientes.map((c) => <option key={c} value={c} />)}</datalist>
          </label>
        ) : alvo === "carteira" ? (
          <label className="grid gap-1 text-xs text-muted-foreground">Carteira
            <select value={valorAlvo} onChange={(e) => setValorAlvo(e.target.value)} className={`${campo} w-48`}>
              <option value="">Escolha…</option>{carteiras.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        ) : null}
        <label className="grid gap-1 text-xs text-muted-foreground">% da receita
          <Input inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} placeholder="10" className="num h-9 w-24 text-right" />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">Início (mm/aaaa)
          <Input inputMode="numeric" value={ini} onChange={(e) => setIni(e.target.value)} placeholder="opcional" className="num h-9 w-28" />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">Fim (mm/aaaa)
          <Input inputMode="numeric" value={fim} onChange={(e) => setFim(e.target.value)} placeholder="opcional" className="num h-9 w-28" />
        </label>
        <Button type="submit" size="sm" className="h-9" disabled={salvar.isPending}><Plus className="size-4" />Adicionar</Button>
      </form>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="px-2 py-2 font-medium">Comissionado</th><th className="px-2 py-2 font-medium">Aplica-se a</th>
              <th className="px-2 py-2 text-right font-medium">%</th><th className="px-2 py-2 font-medium">Início</th><th className="px-2 py-2 font-medium">Fim</th><th />
            </tr>
          </thead>
          <tbody>
            {regras.length === 0 ? <tr><td colSpan={6} className="px-2 py-4 text-muted-foreground">Nenhuma regra cadastrada.</td></tr> : null}
            {regras.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="px-2 py-1.5">
                  <Input aria-label="Comissionado" defaultValue={r.comissionado} className="h-8 w-44" onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== r.comissionado) mudar(r, { comissionado: v }); else e.target.value = r.comissionado; }} />
                </td>
                <td className="px-2 py-1.5">{alcance(r)}{r.cliente && !clientes.includes(r.cliente.trim()) ? <span className="ml-2 text-xs text-negative">cliente não encontrado</span> : null}</td>
                <td className="px-2 py-1.5 text-right">
                  <Input aria-label={`Percentual de ${r.comissionado}`} inputMode="decimal" defaultValue={formatarNumero(Number(r.percentual))} className="num ml-auto h-8 w-24 text-right"
                    onBlur={(e) => { const v = numero(e.target.value); if (!isNaN(v) && v >= 0 && v !== Number(r.percentual)) mudar(r, { percentual: v }); else e.target.value = formatarNumero(Number(r.percentual)); }} />
                </td>
                {(["inicio", "fim"] as const).map((k) => (
                  <td key={k} className="px-2 py-1.5">
                    <Input aria-label={k === "inicio" ? "Início" : "Fim"} inputMode="numeric" defaultValue={mostrarMesAno(r[k])} placeholder="—" className="num h-8 w-24"
                      onBlur={(e) => { const v = lerMesAno(e.target.value); if (v === undefined) { toast.error("Use mês/ano no formato mm/aaaa."); e.target.value = mostrarMesAno(r[k]); } else if (v !== r[k]) mudar(r, { [k]: v }); }} />
                  </td>
                ))}
                <td className="px-2 py-1.5 text-right"><BotaoExcluir onConfirmar={() => excluir.mutate(r.id, { onError: erro })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
