import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { formatarBRL, formatarNumero } from "@/lib/format";
import type { TotaisMes } from "@/lib/calc";

type AnoProjetado = { ano: number; com: TotaisMes; sem: TotaisMes };
type Metrica = "entradas" | "saidas" | "resultado";
const eixoValor = (v: number) => Math.abs(v) >= 1000000 ? `${formatarNumero(v / 1000000, 1)} mi` : Math.abs(v) >= 1000 ? `${formatarNumero(v / 1000, 0)} mil` : formatarNumero(v, 0);

function DicaProjecao() {
  return <ChartTooltipContent className="min-w-52 bg-popover p-3" labelFormatter={(label) => `Ano ${label}`}
    formatter={(valor, nome) => <div className="flex w-full justify-between gap-5"><span className="text-muted-foreground">{String(nome)}</span><span className="num font-semibold">{formatarBRL(Number(valor))}</span></div>} />;
}

export function GraficosProjecao({ anos, pessoal, anoSelecionado }: { anos: AnoProjetado[]; pessoal: boolean; anoSelecionado: number }) {
  const [metrica, setMetrica] = useState<Metrica>("resultado");
  const rotulos = { entradas: pessoal ? "Entradas + lucro" : "Entradas", saidas: "Saídas", resultado: pessoal ? "Reserva" : "Lucro" };
  const valores = (t: TotaisMes) => ({ entradas: pessoal ? t.L + t.EP : t.E, saidas: pessoal ? t.SP : t.SE, resultado: pessoal ? t.R : t.L });
  const dados = anos.map((a) => ({ ano: String(a.ano), ...valores(a.com), projetado: valores(a.com)[metrica], semReajuste: valores(a.sem)[metrica] }));
  const config = { entradas: { label: rotulos.entradas, color: "var(--color-chart-1)" }, saidas: { label: rotulos.saidas, color: "var(--color-chart-2)" }, resultado: { label: rotulos.resultado, color: "var(--color-positive)" }, projetado: { label: "Com reajustes", color: "var(--color-chart-1)" }, semReajuste: { label: "Sem reajustes", color: "var(--color-chart-4)" } };
  const selecionado = dados.find((a) => a.ano === String(anoSelecionado));

  return <div className="grid min-w-0 gap-8 2xl:grid-cols-2">
    <section className="min-w-0 border-y border-border py-5" aria-label="Crescimento anual">
      <h2 className="text-lg font-semibold">Crescimento anual</h2>
      <p className="mt-1 text-xs text-muted-foreground">Valores anuais · {anos[0]?.ano}–{anos.at(-1)?.ano}</p>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-xs text-muted-foreground">{rotulos.resultado} · {anoSelecionado}</p><p className="num mt-1 text-2xl font-semibold">{formatarBRL(selecionado?.resultado ?? 0)}</p></div>
        <div className="flex flex-wrap gap-4 text-xs">
          <span className="flex items-center gap-2"><span className="h-0.5 w-4 bg-chart-1" />{rotulos.entradas}</span>
          <span className="flex items-center gap-2"><span className="h-0.5 w-4 bg-chart-2" />Saídas</span>
          <span className="flex items-center gap-2"><span className="h-0.5 w-4 bg-positive" />{rotulos.resultado}</span>
        </div>
      </div>
      <ChartContainer config={config} className="mt-6 h-80 w-full aspect-auto" aria-label="Evolução anual de entradas, saídas e resultado">
        <LineChart data={dados} margin={{ top: 12, right: 16, left: 0, bottom: 8 }} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 5" />
          <XAxis dataKey="ano" axisLine={false} tickLine={false} tickMargin={12} minTickGap={15} />
          <YAxis tickFormatter={eixoValor} axisLine={false} tickLine={false} width={64} />
          <ReferenceLine y={0} stroke="var(--color-border)" />
          <ReferenceLine x={String(anoSelecionado)} stroke="var(--color-muted-foreground)" strokeDasharray="3 5" />
          <ChartTooltip content={<DicaProjecao />} />
          <Line type="linear" dataKey="entradas" name={rotulos.entradas} stroke="var(--color-chart-1)" strokeWidth={3} dot={{ r: 3 }} activeDot={{ r: 6 }} isAnimationActive={false} />
          <Line type="linear" dataKey="saidas" name={rotulos.saidas} stroke="var(--color-chart-2)" strokeWidth={2} strokeDasharray="5 4" dot={{ r: 3 }} activeDot={{ r: 6 }} isAnimationActive={false} />
          <Line type="linear" dataKey="resultado" name={rotulos.resultado} stroke="var(--color-positive)" strokeWidth={3} dot={{ r: 3 }} activeDot={{ r: 6 }} isAnimationActive={false} />
        </LineChart>
      </ChartContainer>
    </section>
    <section className="min-w-0 border-y border-border py-5" aria-label="Comparativo entre anos">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-lg font-semibold">Comparativo entre anos</h2><p className="mt-1 text-xs text-muted-foreground">Com reajustes × sem reajustes</p></div>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Indicador do comparativo">
          {(["entradas", "saidas", "resultado"] as const).map((m) => <Button key={m} variant={metrica === m ? "secondary" : "ghost"} size="sm" aria-pressed={metrica === m} onClick={() => setMetrica(m)}>{rotulos[m]}</Button>)}
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-xs text-muted-foreground">{rotulos[metrica]} com reajustes · {anoSelecionado}</p><p className="num mt-1 text-2xl font-semibold">{formatarBRL(selecionado?.projetado ?? 0)}</p></div>
        <div className="flex gap-4 text-xs"><span className="flex items-center gap-2"><span className="size-2.5 rounded-sm bg-chart-1" />Com reajustes</span><span className="flex items-center gap-2"><span className="size-2.5 rounded-sm bg-chart-4" />Sem reajustes</span></div>
      </div>
      <ChartContainer config={config} className="mt-6 h-80 w-full aspect-auto" aria-label={`Comparativo anual de ${rotulos[metrica]}`}>
        <BarChart data={dados} maxBarSize={32} barGap={4} margin={{ top: 12, right: 16, left: 0, bottom: 8 }} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 5" />
          <XAxis dataKey="ano" axisLine={false} tickLine={false} tickMargin={12} minTickGap={15} />
          <YAxis tickFormatter={eixoValor} axisLine={false} tickLine={false} width={64} />
          <ReferenceLine y={0} stroke="var(--color-border)" />
          <ChartTooltip content={<DicaProjecao />} cursor={{ fill: "var(--color-muted)", opacity: 0.5 }} />
          <Bar dataKey="projetado" name="Com reajustes" fill="var(--color-chart-1)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="semReajuste" name="Sem reajustes" fill="var(--color-chart-4)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
    </section>
  </div>;
}