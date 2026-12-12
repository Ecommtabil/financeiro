/** Comissões = saídas do escritório cadastradas na categoria "Comissões", com o mesmo valor que entra na DRE. */
import { contasDoMes, destinoSaida, type Dados } from "./calc";
import type { Config } from "./config";
import type { Saida } from "./dados";
import type { Horizonte, MesRef } from "./horizonte";

const semAcento = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase();

export const ehComissao = (s: Pick<Saida, "categoria" | "destino">) =>
  destinoSaida(s as Saida) === "ESCRITORIO" && semAcento(s.categoria ?? "").includes("COMISS");

/** Categoria gravada nas comissões novas: a já usada nos cadastros, ou "Comissões". */
export function categoriaComissao(saidas: Pick<Saida, "categoria" | "destino">[]): string {
  const cont = new Map<string, number>();
  for (const s of saidas) if (ehComissao(s) && s.categoria) cont.set(s.categoria, (cont.get(s.categoria) ?? 0) + 1);
  return [...cont.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "Comissões";
}

export type LinhaComissao = { id: string; nome: string; valor: number };

/** Comissões de um mês: valor projetado (reajustado) de cada saída de comissão. */
export function comissoesDoMes(m: MesRef, d: Dados, cfg: Config, h: Horizonte): LinhaComissao[] {
  const ids = new Set(d.saidas.filter(ehComissao).map((s) => s.id));
  if (!ids.size) return [];
  return contasDoMes(m, d, cfg, h).pagar.filter((c) => ids.has(c.id)).map((c) => ({ id: c.id, nome: c.nome, valor: c.valor }));
}
