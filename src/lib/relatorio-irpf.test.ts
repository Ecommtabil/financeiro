import { describe, expect, it } from "vitest";
import { FILTROS_IRPF_VAZIOS, SEM_RESPONSAVEL, SEM_SITUACAO, descricaoFiltrosIrpf, filtrarClientesIrpf } from "./relatorio-irpf";
import type { Provisao } from "./provisoes";

const cliente = (id: string, descricao: string, valor: number, comissionado: string | null, inicio: string, processo: string | null) =>
  ({ id, tipo: "irpf", descricao, valor, comissionado, inicio, fim: inicio, processo }) as Provisao;

const clientes = [
  cliente("1", "Cliente Alfa", 500, "Elaine", "2027-04", "Concluído"),
  cliente("2", "Cliente Beta", 0, "João", "2027-04", "Bonificado"),
  cliente("3", "Cliente Gama", 800, null, "2027-05", null),
];

describe("lista de IRPF", () => {
  it("filtra por responsável, inclusive os clientes sem responsável", () => {
    expect(filtrarClientesIrpf(clientes, { ...FILTROS_IRPF_VAZIOS, responsavel: "elaine" }).map((p) => p.id)).toEqual(["1"]);
    expect(filtrarClientesIrpf(clientes, { ...FILTROS_IRPF_VAZIOS, responsavel: SEM_RESPONSAVEL }).map((p) => p.id)).toEqual(["3"]);
  });

  it("combina mês, situação e honorário sem confundir texto com valor", () => {
    expect(filtrarClientesIrpf(clientes, { ...FILTROS_IRPF_VAZIOS, mes: "2027-04", situacao: "bonificado", honorario: "sem" }).map((p) => p.id)).toEqual(["2"]);
    expect(filtrarClientesIrpf(clientes, { ...FILTROS_IRPF_VAZIOS, situacao: SEM_SITUACAO }).map((p) => p.id)).toEqual(["3"]);
    expect(filtrarClientesIrpf(clientes, { ...FILTROS_IRPF_VAZIOS, honorario: "com" }).map((p) => p.id)).toEqual(["1", "3"]);
  });

  it("busca sem diferenciar acentos e descreve os filtros no PDF", () => {
    const filtros = { ...FILTROS_IRPF_VAZIOS, busca: "joao", mes: "2027-04" };
    expect(filtrarClientesIrpf(clientes, filtros).map((p) => p.id)).toEqual(["2"]);
    expect(descricaoFiltrosIrpf(filtros)).toBe("Busca: joao · Mês: Abr/27");
    expect(descricaoFiltrosIrpf(FILTROS_IRPF_VAZIOS)).toBe("Todos os clientes, sem filtros");
  });
});
