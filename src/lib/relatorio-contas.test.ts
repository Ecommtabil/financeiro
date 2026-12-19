import { describe, expect, it } from "vitest";
import {
  FILTROS_CONTAS_VAZIOS, SEM_BANCO, agruparContasPagar, filtrarContas, filtrarContasPorGrupo, opcoesFiltroContas, resumoContas,
  type FiltrosContas, type LinhaConta,
} from "./relatorio-contas";

function conta(parcial: Partial<LinhaConta> & Pick<LinhaConta, "id" | "nome" | "mes" | "exibido">): LinhaConta {
  return {
    tipo: "saida", dia: 10, banco: "Inter", grupo: null, valor: parcial.exibido,
    situacao: "Em aberto", destino: "ESCRITORIO", detalhe: "Administrativas · Pix", grupoNome: "Administrativas", baixaId: null,
    ...parcial,
  };
}

const linhas = [
  conta({ id: "1", nome: "Aluguel", mes: "2027-01", dia: 5, exibido: 1000, detalhe: "Ocupação · Boleto", grupoNome: "Ocupação" }),
  conta({ id: "2", nome: "Energia", mes: "2027-01", dia: 10, exibido: 250, situacao: "Vencido" }),
  conta({ id: "3", nome: "Internet", mes: "2027-02", dia: 10, exibido: 150, banco: null, situacao: "Baixado" }),
  conta({ id: "4", nome: "Contador", mes: "2027-02", dia: 15, exibido: 500, detalhe: "Serviços · Transferência", grupoNome: "Serviços" }),
];

describe("filtros das colunas de contas", () => {
  it("combina vencimento, nome, categoria, situação e intervalo de valores", () => {
    const filtros: FiltrosContas = { ...FILTROS_CONTAS_VAZIOS, vencimento: "2027-01|10", nome: "energia", detalhe: "administrativas", situacao: "Vencido", valorMin: "200", valorMax: "300" };
    expect(filtrarContas(linhas, filtros).map((l) => l.id)).toEqual(["2"]);
  });

  it("filtra contas sem banco e mantém a soma igual às linhas exibidas", () => {
    const filtradas = filtrarContas(linhas, { ...FILTROS_CONTAS_VAZIOS, banco: SEM_BANCO });
    expect(filtradas.map((l) => l.id)).toEqual(["3"]);
    expect(resumoContas(filtradas)).toMatchObject({ quantidade: 1, total: 150, baixado: 150, aberto: 0, vencido: 0 });
  });

  it("filtra o mês inteiro quando a seleção vem de um relatório agrupado", () => {
    expect(filtrarContas(linhas, { ...FILTROS_CONTAS_VAZIOS, vencimento: "2027-02" }).map((l) => l.id)).toEqual(["3", "4"]);
  });

  it("filtra o total do grupo em vez do valor de cada conta", () => {
    const filtradas = filtrarContasPorGrupo(linhas, { ...FILTROS_CONTAS_VAZIOS, valorMin: "400", valorMax: "400" });
    expect(filtradas.map((l) => l.id)).toEqual(["2", "3"]);
    expect(resumoContas(filtradas).total).toBe(400);
  });

  it("filtra pela situação exibida do grupo sem remover suas parcelas", () => {
    expect(filtrarContasPorGrupo(linhas, { ...FILTROS_CONTAS_VAZIOS, situacao: "Vencido" }).map((l) => l.id)).toEqual(["2", "3"]);
  });

  it("aceita valores em reais e retorna vazio quando não há correspondência", () => {
    expect(filtrarContas(linhas, { ...FILTROS_CONTAS_VAZIOS, valorMin: "R$ 1.000,00", valorMax: "1.000,00" }).map((l) => l.id)).toEqual(["1"]);
    expect(filtrarContas(linhas, { ...FILTROS_CONTAS_VAZIOS, nome: "inexistente" })).toEqual([]);
  });
});

describe("relatório de contas a pagar", () => {
  it("usa os mesmos agrupamentos e totais para contas a receber", () => {
    const receber = linhas.map((l) => ({ ...l, tipo: "entrada" as const }));
    expect(agruparContasPagar(receber, "categoria").reduce((s, g) => s + g.total, 0)).toBe(1900);
    expect(agruparContasPagar(receber, "data")).toHaveLength(4);
  });
  it("organiza por data com subtotais por situação", () => {
    const grupos = agruparContasPagar(linhas, "data");
    expect(grupos.map((g) => g.rotulo)).toEqual(["05/01/2027", "10/01/2027", "10/02/2027", "15/02/2027"]);
    expect(opcoesFiltroContas(linhas).vencimentos.map((o) => o.rotulo)).toEqual(["Mês inteiro · Jan/27", "Mês inteiro · Fev/27", "05/01/2027", "10/01/2027", "10/02/2027", "15/02/2027"]);
    expect(grupos[1]).toMatchObject({ quantidade: 1, vencido: 250, total: 250 });
  });

  it("organiza por categoria e soma contas diferentes da mesma categoria", () => {
    const repetida = conta({ id: "5", nome: "Material", mes: "2027-02", exibido: 100 });
    const grupos = agruparContasPagar([...linhas, repetida], "categoria");
    expect(grupos.find((g) => g.rotulo === "Administrativas")).toMatchObject({ quantidade: 3, total: 500, aberto: 100, vencido: 250, baixado: 150 });
    expect(resumoContas([...linhas, repetida]).total).toBe(2000);
  });
});
