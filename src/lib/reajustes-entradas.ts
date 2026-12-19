import { chaveCatEntrada, CHAVE_CAT_PESSOAL, chaveMes, fator, regraDo, valorEntrada, valorEntradaPessoal, type Regra } from './calc';
import type { Config } from './config';
import type { Entrada, EntradaPessoal } from './dados';
import type { Horizonte } from './horizonte';
import type { Rascunho } from './reajustes-lote';
import type { Json } from '@/integrations/supabase/types';

export type LinhaReajuste = {
  id: string; nome: string; area: string; categoria: string; banco: string;
  grupo: string; setor: string; indice: number; sobe: boolean;
  excecao: boolean; alterada: boolean; base: number; projetado: number;
};

export function linhasReajustes(entradas: Entrada[], pessoais: EntradaPessoal[], h: Horizonte, cfg: Config, regras: Record<string, Regra>, rascunho: Rascunho): LinhaReajuste[] {
  const efetiva = { ...cfg, regras_item: regras as NonNullable<Json> };
  const mes = { ano: h.y0, mes: cfg.reajuste_mes };
  const chave = chaveMes(mes);
  const comuns = (id: string, cat: string, base: number) => {
    const regra = regraDo(efetiva, id, cat, 'E');
    return { id, indice: regra.indice, sobe: regra.sobe, excecao: id in regras, alterada: id in rascunho, base, projetado: base * fator(mes, h, cfg.reajuste_mes, regra) };
  };
  return [
    ...entradas.filter(e => e.origem !== "lancamento").map(e => ({ ...comuns(e.id, chaveCatEntrada(e), valorEntrada(e, chave)), nome: e.empresa, area: 'Escritório', categoria: e.carteira?.trim() || 'Sem carteira', banco: e.banco?.trim() || 'Sem banco', grupo: e.grupo?.trim() || 'Sem grupo', setor: e.setor?.trim() || 'Sem setor' })),
    ...pessoais.filter(p => p.origem !== "lancamento").map(p => ({ ...comuns(p.id, CHAVE_CAT_PESSOAL, valorEntradaPessoal(p, chave)), nome: p.descricao, area: 'Pessoal', categoria: 'Entradas pessoais', banco: p.banco?.trim() || 'Sem banco', grupo: 'Sem grupo', setor: 'Sem setor' })),
  ].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** Empty selections mean all values; selections across columns intersect. */
export function atendeFiltros(valores: Record<string, string>, filtros: Record<string, string[]>): boolean {
  return Object.entries(filtros).every(([campo, selecionados]) => !selecionados.length || selecionados.includes(valores[campo] ?? ''));
}