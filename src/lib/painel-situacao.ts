import { chaveBaixa, situacaoConta, type Baixa, type Conta } from "./calc";
import { normalizarBanco } from "./format";
import { norm } from "./importacao";

export type ContaPainel = Conta & { categoria: string };
export type FiltrosPosicao = { banco: string; categoria: string; lado: string; situacao: string; busca: string };
export const FILTROS_POSICAO_VAZIOS: FiltrosPosicao = { banco: "", categoria: "", lado: "", situacao: "", busca: "" };
export const bancoPosicao = (b: string | null) => b?.trim() ? normalizarBanco(b) : "Sem banco";

/** Pendências até o mês de corte: baixas nunca entram duas vezes na posição. */
export function contasPendentes(contas: ContaPainel[], baixas: Map<string, Baixa>, mes: string) {
  return contas.filter((c) => c.mes <= mes && !baixas.has(chaveBaixa(c.tipo, c.id, c.mes)));
}

/** Só baixa a seleção visível e ainda pendente, sem repetir a mesma competência. */
export function selecaoParaBaixa(contas: ContaPainel[], selecionadas: Set<string>, baixas: Map<string, Baixa>) {
  const unicas = new Map<string, ContaPainel>();
  for (const c of contas) {
    const chave = chaveBaixa(c.tipo, c.id, c.mes);
    if (selecionadas.has(chave) && !baixas.has(chave)) unicas.set(chave, c);
  }
  return [...unicas.values()];
}

export function filtrarPosicao(contas: ContaPainel[], f: FiltrosPosicao, baixas: Map<string, Baixa>, hoje = new Date()) {
  return contas.filter((c) => (!f.banco || bancoPosicao(c.banco) === f.banco)
    && (!f.categoria || c.categoria === f.categoria)
    && (!f.lado || (c.tipo === "saida" ? "pagar" : "receber") === f.lado)
    && (!f.situacao || situacaoConta(c, baixas, hoje) === f.situacao)
    && (!f.busca || norm(`${c.nome} ${c.categoria} ${c.grupo ?? ""}`).includes(norm(f.busca))));
}

export function resumoPosicao(contas: ContaPainel[], saldos: Map<string, { atual: number }>, banco: string) {
  const saldo = [...saldos].filter(([b]) => !banco || bancoPosicao(b) === banco).reduce((t, [, s]) => t + s.atual, 0);
  const receber = contas.filter((c) => c.tipo !== "saida").reduce((t, c) => t + c.valor, 0);
  const pagar = contas.filter((c) => c.tipo === "saida").reduce((t, c) => t + c.valor, 0);
  return { saldo, receber, pagar, posicao: saldo + receber - pagar };
}

export function categoriasPosicao(contas: ContaPainel[]) {
  const grupos = new Map<string, { chave: string; categoria: string; lado: "pagar" | "receber"; total: number; contas: ContaPainel[] }>();
  for (const c of contas) {
    const lado = c.tipo === "saida" ? "pagar" : "receber";
    const chave = `${lado}|${c.categoria}`;
    const g = grupos.get(chave) ?? { chave, categoria: c.categoria, lado, total: 0, contas: [] };
    g.total += c.valor; g.contas.push(c); grupos.set(chave, g);
  }
  return [...grupos.values()].sort((a, b) => a.lado.localeCompare(b.lado) || b.total - a.total)
    .map((g) => ({ ...g, contas: g.contas.sort((a, b) => a.mes.localeCompare(b.mes) || (a.dia ?? 99) - (b.dia ?? 99) || a.nome.localeCompare(b.nome, "pt-BR")) }));
}

export function descricaoPosicao(f: FiltrosPosicao) {
  return [f.banco && `Banco: ${f.banco}`, f.categoria && `Categoria: ${f.categoria}`, f.lado && `Contas a ${f.lado}`,
    f.situacao && `Situação: ${f.situacao === "Vencido" ? "Vencidas" : "Em aberto"}`, f.busca && `Busca: ${f.busca}`].filter(Boolean).join(" · ") || "Todos os bancos e categorias · todas as pendências";
}