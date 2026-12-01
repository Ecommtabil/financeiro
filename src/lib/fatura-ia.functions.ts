/** Stub visual Lovable — não chama OpenRouter. */
import type { ResultadoLeituraFatura } from "./fatura-cartao";

export async function lerFaturaIa(_op: {
  data: { texto: string; permitirIa: true };
}): Promise<ResultadoLeituraFatura> {
  throw new Error("Leitura por IA desligada neste espelho visual. Use o parser local ou o app de produção.");
}
