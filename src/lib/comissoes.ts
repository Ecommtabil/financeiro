/** Regras e cálculo das comissões: % sobre a receita projetada (a mesma da DRE). */
import type { Tables } from "@/integrations/supabase/types";
import { chaveMes, contasDoMes, type Dados } from "./calc";
import type { Config } from "./config";
import type { Horizonte, MesRef } from "./horizonte";

export type Comissao = Tables<"comissoes">;
export type RegraComissao = Pick<Comissao, "id" | "comissionado" | "cliente" | "carteira" | "percentual" | "inicio" | "fim">;
export type LinhaComissao = { regraId: string; comissionado: string; entradaId: string; cliente: string; base: number; percentual: number; valor: number };

const n = (s?: string | null) => (s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().replace(/\s+/g, " ").toUpperCase();

/** A que a regra se aplica: um cliente, uma carteira ou toda a receita. */
export function alcance(r: Pick<RegraComissao, "cliente" | "carteira">): string {
  return r.cliente?.trim() ? `Cliente: ${r.cliente.trim()}` : r.carteira?.trim() ? `Carteira: ${r.carteira.trim()}` : "Toda a receita";
}

/** Comissões de um mês: percentual da regra × receita reajustada de cada cliente alcançado, dentro da vigência. */
export function comissoesDoMes(m: MesRef, regras: RegraComissao[], d: Dados, cfg: Config, h: Horizonte): LinhaComissao[] {
  const k = chaveMes(m);
  const ativas = regras.filter((r) => Number(r.percentual) && (!r.inicio || k >= r.inicio) && (!r.fim || k <= r.fim));
  if (!ativas.length) return [];
  const carteiraDe = new Map(d.entradas.map((e) => [e.id, n(e.carteira)]));
  const contas = contasDoMes(m, d, cfg, h).receber.filter((c) => c.tipo === "entrada");
  const r: LinhaComissao[] = [];
  for (const regra of ativas) {
    const cli = n(regra.cliente), cart = n(regra.carteira);
    for (const c of contas) {
      if (cli ? n(c.nome) !== cli : cart ? carteiraDe.get(c.id) !== cart : false) continue;
      r.push({ regraId: regra.id, comissionado: regra.comissionado.trim(), entradaId: c.id, cliente: c.nome, base: c.valor, percentual: Number(regra.percentual), valor: c.valor * Number(regra.percentual) / 100 });
    }
  }
  return r;
}

/** "03/2027" ou "3/27" -> "2027-03"; vazio -> null; inválido -> undefined. */
export function lerMesAno(v: string): string | null | undefined {
  const t = v.trim();
  if (!t) return null;
  const m = /^(\d{1,2})\s*[/-]\s*(\d{2}|\d{4})$/.exec(t);
  if (!m) return undefined;
  const mes = Number(m[1]), ano = Number(m[2]!.length === 2 ? `20${m[2]}` : m[2]);
  return mes >= 1 && mes <= 12 ? `${ano}-${String(mes).padStart(2, "0")}` : undefined;
}
export const mostrarMesAno = (k?: string | null) => (k ? `${k.slice(5, 7)}/${k.slice(0, 4)}` : "");
