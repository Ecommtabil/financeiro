import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts";
import { BarChart3, ChartPie, Layers, ListOrdered } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { formatarBRL, formatarNumero } from "@/lib/format";
import type { AgregadoCategoria } from "@/lib/categorias-cartao";

type Evolucao = { competencia: string; Escritório: number; Pessoal: number; Total: number };
const cores = ["var(--color-chart-1)", "var(--color-chart-2)", "var(--color-chart-3)", "var(--color-chart-4)", "var(--color-chart-5)", "var(--color-office)", "var(--color-personal)", "var(--color-warning)", "var(--color-muted-foreground)"] as const;
const eixoValor = (valor: number) => valor >= 1000 ? `${formatarNumero(valor / 1000, 1)} mil` : formatarNumero(valor, 0);

function Dica() {
  return <ChartTooltipContent className="min-w-48 bg-popover p-3" labelFormatter={(label) => label}
    formatter={(valor, nome) => <div className="flex w-full items-center justify-between gap-5"><span className="text-muted-foreground">{String(nome)}</span><span className="num font-semibold">{formatarBRL(Number(valor))}</span></div>} />;
}

export function GraficosCartoes({ evolucao, categorias }: { evolucao: Evolucao[]; categorias: AgregadoCategoria }) {
  const [comparar, setComparar] = useState(false);
  const [modoCategoria, setModoCategoria] = useState<"ranking" | "mensal" | "pizza">("pizza");
  const total = evolucao.reduce((soma, item) => soma + item.Total, 0);
  const configAreas = { Escritório: { label: "Escritório", color: "var(--color-office)" }, Pessoal: { label: "Pessoal", color: "var(--color-personal)" } };
  const configCategorias = Object.fromEntries(categorias.categoriasTop.map((categoria, i) => [categoria, { label: categoria, color: cores[i % cores.length] ?? cores[0] }]));

  return <div className="grid min-w-0 gap-6 2xl:grid-cols-2">
    <section className="min-w-0 border-b border-border pb-6" aria-label="Evolução das faturas">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-lg font-semibold">Evolução das faturas</h2><p className="mt-1 text-xs text-muted-foreground">Escritório e Pessoal · por competência</p></div>
        <div className="flex gap-1" role="group" aria-label="Visualização das faturas">
          <Button size="sm" variant={comparar ? "ghost" : "secondary"} aria-pressed={!comparar} onClick={() => setComparar(false)}><Layers className="size-4" />Composição</Button>
          <Button size="sm" variant={comparar ? "secondary" : "ghost"} aria-pressed={comparar} onClick={() => setComparar(true)}><BarChart3 className="size-4" />Comparar</Button>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-xs text-muted-foreground">Total das faturas confirmadas</p><p className="num mt-1 text-2xl font-semibold">{formatarBRL(total)}</p></div>
        <div className="flex gap-4 text-xs"><span className="flex items-center gap-2"><span className="size-2.5 rounded-sm bg-office" />Escritório</span><span className="flex items-center gap-2"><span className="size-2.5 rounded-sm bg-personal" />Pessoal</span></div>
      </div>
      {evolucao.length ? <ChartContainer config={configAreas} className="mt-6 h-72 w-full aspect-auto" aria-label="Valores das faturas por área">
        <BarChart data={evolucao} barSize={comparar ? 22 : 44} barGap={5} margin={{ top: 12, right: 12, left: 0, bottom: 8 }} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 5" />
          <XAxis dataKey="competencia" tickLine={false} axisLine={false} tickMargin={12} minTickGap={18} />
          <YAxis tickFormatter={eixoValor} tickLine={false} axisLine={false} width={62} tickMargin={8} />
          <ChartTooltip content={<Dica />} cursor={{ fill: "var(--color-muted)", opacity: 0.5 }} />
          <Bar dataKey="Escritório" stackId={comparar ? "escritorio" : "areas"} fill="var(--color-office)" radius={comparar ? [4, 4, 0, 0] : [0, 0, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="Pessoal" stackId={comparar ? "pessoal" : "areas"} fill="var(--color-personal)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ChartContainer> : <p className="flex h-72 items-center justify-center text-sm text-muted-foreground">Nenhuma fatura confirmada.</p>}
    </section>

    <section className="min-w-0 border-b border-border pb-6" aria-label="Gastos por categoria">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-lg font-semibold">Gastos por categoria</h2><p className="mt-1 text-xs text-muted-foreground">Lançamentos incluídos · faturas confirmadas</p></div>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Visualização das categorias">
          <Button size="sm" variant={modoCategoria === "pizza" ? "secondary" : "ghost"} aria-pressed={modoCategoria === "pizza"} onClick={() => setModoCategoria("pizza")}><ChartPie className="size-4" />Pizza</Button>
          <Button size="sm" variant={modoCategoria === "ranking" ? "secondary" : "ghost"} aria-pressed={modoCategoria === "ranking"} onClick={() => setModoCategoria("ranking")}><ListOrdered className="size-4" />Ranking</Button>
          <Button size="sm" variant={modoCategoria === "mensal" ? "secondary" : "ghost"} aria-pressed={modoCategoria === "mensal"} onClick={() => setModoCategoria("mensal")}><BarChart3 className="size-4" />Mensal</Button>
        </div>
      </div>
      <div className="mt-5"><p className="text-xs text-muted-foreground">Total por categorias</p><p className="num mt-1 text-2xl font-semibold">{formatarBRL(categorias.total)}</p></div>
      {categorias.porCategoria.length ? <>
        {modoCategoria === "pizza" ? <ChartContainer config={{ total: { label: "Total", color: cores[0] } }} className="mt-6 h-72 w-full aspect-auto" aria-label="Participação dos gastos por categoria em pizza">
          <PieChart accessibilityLayer>
            <ChartTooltip content={<ChartTooltipContent className="min-w-48 bg-popover p-3" hideLabel formatter={(valor, nome, item) => <div className="grid gap-2"><span className="font-medium">{String(nome)}</span><span className="num">{formatarBRL(Number(valor))} · {formatarNumero(Number(item.payload.pct), 1)}%</span></div>} />} />
            <Pie data={categorias.porCategoria} dataKey="total" nameKey="categoria" cx="50%" cy="50%" outerRadius="88%" paddingAngle={2} stroke="var(--color-background)" strokeWidth={2} isAnimationActive={false}>
              {categorias.porCategoria.map((categoria, i) => <Cell key={categoria.categoria} fill={cores[i % cores.length]} />)}
            </Pie>
          </PieChart>
        </ChartContainer> : modoCategoria === "mensal" ? <ChartContainer config={configCategorias} className="mt-6 h-72 w-full aspect-auto" aria-label="Categorias por competência">
          <BarChart data={categorias.porCompetencia} barSize={44} margin={{ top: 12, right: 12, left: 0, bottom: 8 }} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 5" />
            <XAxis dataKey="competencia" axisLine={false} tickLine={false} tickMargin={12} />
            <YAxis tickFormatter={eixoValor} axisLine={false} tickLine={false} width={62} />
            <ChartTooltip content={<Dica />} cursor={{ fill: "var(--color-muted)", opacity: 0.5 }} />
            {categorias.categoriasTop.map((categoria, i) => <Bar key={categoria} dataKey={categoria} stackId="categorias" fill={cores[i % cores.length]} radius={i === categorias.categoriasTop.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]} isAnimationActive={false} />)}
          </BarChart>
        </ChartContainer> : <ChartContainer config={{ total: { label: "Total", color: cores[0] } }} className="mt-6 h-72 w-full aspect-auto" aria-label="Ranking das oito maiores categorias">
          <BarChart data={categorias.porCategoria.slice(0, 8)} layout="vertical" barSize={18} margin={{ top: 0, right: 12, left: 0, bottom: 8 }} accessibilityLayer>
            <CartesianGrid horizontal={false} stroke="var(--color-border)" strokeDasharray="3 5" />
            <XAxis type="number" tickFormatter={eixoValor} axisLine={false} tickLine={false} />
            <YAxis dataKey="categoria" type="category" width={110} axisLine={false} tickLine={false} tick={{ fontSize: 10 }} tickFormatter={(v: string) => v.length > 17 ? `${v.slice(0, 16)}…` : v} />
            <ChartTooltip content={<Dica />} cursor={{ fill: "var(--color-muted)", opacity: 0.5 }} />
            <Bar dataKey="total" name="Total" radius={[0, 4, 4, 0]} isAnimationActive={false}>{categorias.porCategoria.slice(0, 8).map((categoria, i) => <Cell key={categoria.categoria} fill={cores[i % cores.length]} />)}</Bar>
          </BarChart>
        </ChartContainer>}
        <div className="mt-4 max-h-52 overflow-y-auto">
          <table className="w-full text-xs"><thead className="sticky top-0 bg-background"><tr className="border-b border-border text-muted-foreground"><th className="py-2 text-left font-medium">Categoria</th><th className="py-2 text-right font-medium">Total</th><th className="py-2 pl-3 text-right font-medium">Participação</th></tr></thead>
            <tbody>{categorias.porCategoria.map((categoria, i) => <tr key={categoria.categoria} className="border-b border-border/50"><td className="py-2 pr-2"><span className="flex items-center gap-2"><svg className="size-2.5 shrink-0" aria-hidden="true" viewBox="0 0 10 10"><rect width="10" height="10" rx="2" fill={cores[i % cores.length]} /></svg>{categoria.categoria}</span></td><td className="num py-2 text-right whitespace-nowrap">{formatarBRL(categoria.total)}</td><td className="num py-2 pl-3 text-right">{formatarNumero(categoria.pct, 1)}%</td></tr>)}</tbody>
          </table>
        </div>
      </> : <p className="flex h-72 items-center justify-center text-sm text-muted-foreground">Nenhum gasto por categoria.</p>}
    </section>
  </div>;
}