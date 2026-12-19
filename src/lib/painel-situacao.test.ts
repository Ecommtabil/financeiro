import { describe, expect, it } from "vitest";
import { categoriasPosicao, contasPendentes, filtrarPosicao, resumoPosicao, selecaoParaBaixa, FILTROS_POSICAO_VAZIOS, type ContaPainel } from "./painel-situacao";
import type { Baixa } from "./calc";
const conta = (id: string, tipo: ContaPainel["tipo"], valor: number, mes = "2027-01"): ContaPainel => ({ id, tipo, valor, mes, nome: id, dia: 10, banco: "Inter", grupo: null, categoria: tipo === "saida" ? "Serviços" : "Contabilidade" });
const contas = [conta("cliente", "entrada", 800), conta("aluguel", "saida", 300), conta("energia", "saida", 100, "2027-02")];
describe("painel de Situação atual", () => {
  it("baixa somente os itens selecionados dentro dos filtros visíveis", () => {
    const selecionadas = new Set(["entrada|cliente|2027-01", "saida|aluguel|2027-01"]);
    const filtradas = filtrarPosicao(contas, { ...FILTROS_POSICAO_VAZIOS, lado: "pagar" }, new Map());
    const lote = selecaoParaBaixa(filtradas, selecionadas, new Map());
    expect(lote.map((c) => c.id)).toEqual(["aluguel"]);
    expect(lote.reduce((t, c) => t + c.valor, 0)).toBe(300);
  });
  it("exclui contas já baixadas e não repete a mesma conta no mesmo mês", () => {
    const selecionadas = new Set(["entrada|cliente|2027-01", "saida|aluguel|2027-01"]);
    const baixas = new Map<string, Baixa>([["saida|aluguel|2027-01", {} as Baixa]]);
    expect(selecaoParaBaixa([...contas, contas[0]!], selecionadas, baixas).map((c) => c.id)).toEqual(["cliente"]);
  });
  it("preserva competências diferentes da mesma conta na confirmação", () => {
    const meses = [conta("aluguel", "saida", 300), conta("aluguel", "saida", 350, "2027-02")];
    const lote = selecaoParaBaixa(meses, new Set(["saida|aluguel|2027-01", "saida|aluguel|2027-02"]), new Map());
    expect(lote.map((c) => c.mes)).toEqual(["2027-01", "2027-02"]);
    expect(lote.reduce((t, c) => t + c.valor, 0)).toBe(650);
  });
  it("posição é saldo mais a receber menos a pagar", () => {
    expect(resumoPosicao(contas, new Map([["Inter", { atual: 1000 }]]), "")).toEqual({ saldo: 1000, receber: 800, pagar: 400, posicao: 1400 });
  });
  it("inclui pendências anteriores até o corte e exclui baixadas e futuras", () => {
    const mb = new Map<string, Baixa>([["saida|aluguel|2027-01", {} as Baixa]]);
    expect(contasPendentes(contas, mb, "2027-01").map((c) => c.id)).toEqual(["cliente"]);
  });
  it("filtra categoria, banco, tipo, situação e busca mantendo total do grupo", () => {
    const filtradas = filtrarPosicao(contas, { ...FILTROS_POSICAO_VAZIOS, banco: "Inter", categoria: "Serviços", lado: "pagar", situacao: "Vencido", busca: "aluguel" }, new Map(), new Date(2027, 1, 1));
    expect(filtradas.map((c) => c.id)).toEqual(["aluguel"]);
    expect(categoriasPosicao(filtradas)[0]?.total).toBe(300);
  });
  it("banco recorta saldos; filtro de categoria recorta somente pendências", () => {
    const saldos = new Map([["Inter", { atual: 1000 }], ["Sicredi", { atual: 500 }]]);
    const filtradas = filtrarPosicao(contas, { ...FILTROS_POSICAO_VAZIOS, categoria: "Serviços" }, new Map());
    expect(resumoPosicao(filtradas, saldos, "Inter")).toEqual({ saldo: 1000, receber: 0, pagar: 400, posicao: 600 });
    expect(resumoPosicao(filtradas, saldos, "").saldo).toBe(1500);
  });
  it("expansão separa os lados e soma os mesmos lançamentos", () => {
    const grupos = categoriasPosicao(contas);
    expect(grupos).toHaveLength(2);
    expect(grupos.find((g) => g.lado === "pagar")?.total).toBe(400);
    expect(grupos.reduce((t, g) => t + g.total, 0)).toBe(1200);
  });
});