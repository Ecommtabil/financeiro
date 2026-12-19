import type { ReactNode } from "react";
import { Filter } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type OpcaoFiltroConta = { valor: string; rotulo: string };

function Coluna({ titulo, ativo, numerico = false, children }: { titulo: string; ativo: boolean; numerico?: boolean; children: ReactNode }) {
  return (
    <th className="bg-secondary/50 px-2 py-3">
      <Popover>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" size="sm" aria-label={`Filtrar coluna ${titulo}`}
            className={cn("h-auto min-h-11 flex-col gap-1 whitespace-nowrap border-border bg-card px-2 py-2 text-xs font-semibold text-foreground", numerico ? "ml-auto flex" : "", ativo && "border-primary bg-secondary text-primary")}>
            <span>{titulo}</span>
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-primary"><Filter className={cn("size-3.5 shrink-0", ativo && "fill-current")} />{ativo ? "Filtro ativo" : "Filtrar"}</span>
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

export function FiltroTextoConta({ titulo, valor, onChange, grupos, grupo = "", onGrupo, onLimpar }: { titulo: string; valor: string; onChange: (v: string) => void; grupos?: string[]; grupo?: string; onGrupo?: (v: string) => void; onLimpar?: () => void }) {
  return (
    <Coluna titulo={titulo} ativo={Boolean(valor || grupo)}>
      {grupos && onGrupo && <select aria-label={`Grupo ou categoria do filtro ${titulo}`} value={grupo} onChange={(e) => onGrupo(e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 text-sm text-foreground">
        <option value="">Todos os grupos / categorias</option>
        {grupos.map((g) => <option key={g} value={g}>{g}</option>)}
      </select>}
      <Input autoFocus aria-label={`Texto do filtro ${titulo}`} placeholder="Digite para filtrar…" value={valor} onChange={(e) => onChange(e.target.value)} />
      <Button type="button" size="sm" variant="ghost" disabled={!valor && !grupo} onClick={onLimpar ?? (() => onChange(""))}>Limpar</Button>
    </Coluna>
  );
}

export function FiltroOpcaoConta({ titulo, valor, onChange, todos, opcoes, numerico = false }: { titulo: string; valor: string; onChange: (v: string) => void; todos: string; opcoes: OpcaoFiltroConta[]; numerico?: boolean }) {
  const opcoesCompletas = valor && !opcoes.some((o) => o.valor === valor) ? [{ valor, rotulo: valor }, ...opcoes] : opcoes;
  return (
    <Coluna titulo={titulo} ativo={Boolean(valor)} numerico={numerico}>
      <select autoFocus aria-label={`Opção do filtro ${titulo}`} value={valor} onChange={(e) => onChange(e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 text-sm text-foreground">
        <option value="">{todos}</option>
        {opcoesCompletas.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
      </select>
    </Coluna>
  );
}

export function FiltroValorConta({ min, max, onMin, onMax, onLimpar, titulo = "Valor" }: { min: string; max: string; onMin: (v: string) => void; onMax: (v: string) => void; onLimpar: () => void; titulo?: string }) {
  return (
    <Coluna titulo={titulo} ativo={Boolean(min || max)} numerico>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-xs text-muted-foreground">Mínimo
          <Input aria-label={`Valor mínimo de ${titulo}`} inputMode="decimal" placeholder="0,00" value={min} onChange={(e) => onMin(e.target.value)} className="num text-right" />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">Máximo
          <Input aria-label={`Valor máximo de ${titulo}`} inputMode="decimal" placeholder="Sem limite" value={max} onChange={(e) => onMax(e.target.value)} className="num text-right" />
        </label>
      </div>
      <Button type="button" size="sm" variant="ghost" disabled={!min && !max} onClick={onLimpar}>Limpar intervalo</Button>
    </Coluna>
  );
}
