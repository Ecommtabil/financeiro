/** Comissões = saídas do escritório cadastradas na categoria "Comissões", com o mesmo valor que entra na DRE. */
import { contasDoMes, destinoSaida, type Dados } from "./calc";
import type { Config } from "./config";
import type { Saida } from "./dados";
import type { Horizonte, MesRef } from "./horizonte";

const semAcento = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase();

export const ehComissao = (s: Pick<Saida, "categoria" | "destino">) =>
  destinoSaida(s as Saida) === "ESCRITORIO" && semAcento(s.categoria ?? "").includes("COMISS");

export type LinhaComissao = { id: string; nome: string; valor: number };

/** Comissões de um mês: valor projetado (reajustado) de cada saída de comissão. */
export function comissoesDoMes(m: MesRef, d: Dados, cfg: Config, h: Horizonte): LinhaComissao[] {
  const ids = new Set(d.saidas.filter(ehComissao).map((s) => s.id));
  if (!ids.size) return [];
  return contasDoMes(m, d, cfg, h).pagar.filter((c) => ids.has(c.id)).map((c) => ({ id: c.id, nome: c.nome, valor: c.valor }));
}
