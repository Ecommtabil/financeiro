import type { Regra } from "./calc";

/** Alterações ainda não salvas: regra nova por entrada, ou null para voltar ao padrão da carteira. */
export type Rascunho = Record<string, Regra | null>;

/** "5,92" | "5.92" | "5,92%" -> 5.92; texto inválido ou fora de -100..1000 -> undefined. */
export function lerPercentual(texto: string): number | undefined {
  const limpo = texto.replace(/%/g, "").trim().replace(/\./g, (_, i: number, s: string) => (s.includes(",") ? "" : ".")).replace(",", ".");
  if (!limpo) return undefined;
  const n = Number(limpo);
  return Number.isFinite(n) && n >= -100 && n <= 1000 ? n : undefined;
}

/** Mesmo percentual para todas as entradas marcadas, que passam a reajustar. */
export function rascunhoComPercentual(rascunho: Rascunho, ids: Iterable<string>, indice: number): Rascunho {
  const novo = { ...rascunho };
  for (const id of ids) novo[id] = { indice, sobe: true };
  return novo;
}

/** Liga ou desliga o reajuste das entradas marcadas, preservando o percentual de cada uma. */
export function rascunhoComSobe(rascunho: Rascunho, itens: Iterable<{ id: string; indice: number }>, sobe: boolean): Rascunho {
  const novo = { ...rascunho };
  for (const it of itens) novo[it.id] = { indice: it.indice, sobe };
  return novo;
}

/** Entradas marcadas voltam a seguir o padrão (carteira ou índice geral). */
export function rascunhoSemRegra(rascunho: Rascunho, ids: Iterable<string>): Rascunho {
  const novo = { ...rascunho };
  for (const id of ids) novo[id] = null;
  return novo;
}

/** Regras por item resultantes: só as entradas do rascunho mudam; as demais ficam intactas. */
export function aplicarRascunho(regras: Record<string, Regra>, rascunho: Rascunho): Record<string, Regra> {
  const novo = { ...regras };
  for (const [id, regra] of Object.entries(rascunho)) {
    if (regra === null) delete novo[id];
    else novo[id] = regra;
  }
  return novo;
}
