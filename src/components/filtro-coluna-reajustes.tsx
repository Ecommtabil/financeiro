import { useState } from 'react';
import { Filter } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { norm } from '@/lib/importacao';
import { cn } from '@/lib/utils';

export function FiltroColunaReajustes({ titulo, valores, selecionados, onChange }: { titulo: string; valores: string[]; selecionados: string[]; onChange: (v: string[]) => void }) {
  const [busca, setBusca] = useState('');
  const opcoes = [...new Set(valores)].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })).filter(v => norm(v).includes(norm(busca)));
  return <th className="px-3 py-3 text-left">
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className={cn('h-auto whitespace-nowrap px-1 py-1 text-xs', selecionados.length > 0 && 'bg-secondary text-primary')} aria-label={`Filtrar ${titulo}`}>
          {titulo}<Filter className="size-3.5" />{selecionados.length > 0 && <span className="num">{selecionados.length}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="space-y-3">
        <div className="font-semibold text-sm">{titulo}</div>
        <Input aria-label={`Buscar em ${titulo}`} placeholder="Buscar…" value={busca} onChange={e => setBusca(e.target.value)} />
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange([])}>Todos</Button>
          <Button type="button" size="sm" variant="ghost" disabled={!opcoes.length} onClick={() => onChange([...new Set([...selecionados, ...opcoes])])}>Marcar visíveis</Button>
        </div>
        <div className="max-h-60 space-y-2 overflow-y-auto">
          {opcoes.map(v => <label key={v} className="flex items-center gap-2 text-sm break-words">
            <Checkbox aria-label={`Filtrar ${titulo}: ${v}`} checked={selecionados.includes(v)} onCheckedChange={checked => onChange(checked === true ? [...selecionados, v] : selecionados.filter(x => x !== v))} />{v}
          </label>)}
          {!opcoes.length && <p className="text-sm text-muted-foreground">Nenhum valor encontrado.</p>}
        </div>
      </PopoverContent>
    </Popover>
  </th>;
}