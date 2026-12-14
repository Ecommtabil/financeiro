import type { ReactNode } from "react";
import { Filter } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

function Coluna({ titulo, ativo, numerico = false, children }: { titulo: string; ativo: boolean; numerico?: boolean; children: ReactNode }) {
  return (
    <th className="px-2 py-2">
      <Popover>
        <PopoverTrigger asChild>
          <Button type="button" variant="ghost" size="sm" aria-label={`Filtrar coluna ${titulo}`}
            className={cn("h-auto whitespace-nowrap px-1.5 py-1 text-xs font-medium uppercase tracking-wide", numerico ? "ml-auto flex" : "", ativo && "bg-secondary text-primary")}>
            {titulo}<Filter className={cn("size-3.5", ativo && "fill-current")} />
          </Button>
        </PopoverTrigger>
        <PopoverContent align={numerico ? "end" : "start"} className="w-64 space-y-3">
          <div className="text-sm font-semibold">Filtrar {titulo}</div>
          {children}
        </PopoverContent>
      </Popover>
    </th>
  );
}

export function FiltroTextoIrpf({ titulo, valor, onChange }: { titulo: string; valor: string; onChange: (v: string) => void }) {
  return (
    <Coluna titulo={titulo} ativo={Boolean(valor)}>
      <Input autoFocus aria-label={`Texto do filtro ${titulo}`} placeholder="Digite para filtrar…" value={valor} onChange={(e) => onChange(e.target.value)} />
      <Button type="button" size="sm" variant="ghost" disabled={!valor} onClick={() => onChange("")}>Limpar</Button>
    </Coluna>
  );
}

export function FiltroOpcaoIrpf({ titulo, valor, onChange, todos, opcoes }: { titulo: string; valor: string; onChange: (v: string) => void; todos: string; opcoes: { valor: string; rotulo: string }[] }) {
  return (
    <Coluna titulo={titulo} ativo={Boolean(valor)}>
      <select autoFocus aria-label={`Opção do filtro ${titulo}`} value={valor} onChange={(e) => onChange(e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
        <option value="">{todos}</option>
        {opcoes.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
      </select>
    </Coluna>
  );
}

export function FiltroNumeroIrpf({ titulo, min, max, onMin, onMax, ativoExtra = false, children }: { titulo: string; min: string; max: string; onMin: (v: string) => void; onMax: (v: string) => void; ativoExtra?: boolean; children?: ReactNode }) {
  return (
    <Coluna titulo={titulo} ativo={Boolean(min || max) || ativoExtra} numerico>
      {children}
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-xs text-muted-foreground">Mínimo
          <Input aria-label={`Valor mínimo de ${titulo}`} inputMode="decimal" placeholder="0,00" value={min} onChange={(e) => onMin(e.target.value)} className="num text-right" />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">Máximo
          <Input aria-label={`Valor máximo de ${titulo}`} inputMode="decimal" placeholder="Sem limite" value={max} onChange={(e) => onMax(e.target.value)} className="num text-right" />
        </label>
      </div>
      <Button type="button" size="sm" variant="ghost" disabled={!min && !max} onClick={() => { onMin(""); onMax(""); }}>Limpar intervalo</Button>
    </Coluna>
  );
}
