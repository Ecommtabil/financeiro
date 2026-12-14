import { describe, expect, it } from "vitest";
import { calcularHorizonte } from "./horizonte";
import type { Config } from "./config";
import type { Saida } from "./dados";
import { linhasProvisao, movimentosProvisao, type Provisao } from "./provisoes";
import { FILTROS_RELATORIO_VAZIOS, filtrarMovimentos, tabelaRelatorio, totaisRelatorio, type ColunaRelatorio } from "./relatorio-provisoes";

const h = calcularHorizonte("2026-09-30", 6, true);
const cfg = { reajuste_mes: 1, indice_padrao_entradas: 0, indice_padrao_saidas: 0, regras_item: {}, regras_categoria: {}, premissas: {}, dre_map: {} } as Config;
const saidas = [{ id: "a", descricao: "Arthur", categoria: "Funcionário", destino: "ESCRITORIO", valor_fixo: 3600, ri: null, rf: null, valores_mes: {}, origem: "manual" } as unknown as Saida];
const prov = (v: Partial<Provisao>) => ({ id: Math.random().toString(), tipo: "outra", descricao: "", inicio: null, fim: null, valor: 0, valor_terceiro: 0, comissionado: null, percentual: null, ferias: true, decimo: true, fgts: true, valor_ferias: null, valor_decimo: null, valor_fgts: null, ...v }) as Provisao;
const provs = [
  prov({ tipo: "equipe", descricao: "Arthur", percentual: 30 }),
  prov({ tipo: "irpf", descricao: "Cliente A", inicio: "2027-03", valor: 500, comissionado: "Arthur" }),
  prov({ tipo: "irpf", descricao: "Cliente B", inicio: "2027-04", valor: 1000, comissionado: "arthur", percentual: 10 }),
  prov({ tipo: "societario", descricao: "Empresa X", inicio: "2027-03", valor: 1500, valor_terceiro: 600, comissionado: "Paulo Externo" }),
];
const movs = movimentosProvisao(provs, saidas, cfg, h);
const mes = (k: string): ColunaRelatorio => ({ chave: k, rotulo: k, meses: [k] });
const ano: ColunaRelatorio = { chave: "2027", rotulo: "2027", meses: Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, "0")}`) };

describe("relatório de provisões", () => {
  it("soma os mesmos valores que vão para a DRE", () => {
    const linhas = linhasProvisao(provs, saidas, cfg, h);
    const dre = linhas.filter((l) => l.lado === "S").reduce((t, l) => t + (l.valores["2027-03"] ?? 0), 0);
    expect(totaisRelatorio(movs, [mes("2027-03")]).custo).toBeCloseTo(dre);
  });
  it("mostra a comissão de um comissionado por mês e por ano", () => {
    const doArthur = filtrarMovimentos(movs, { ...FILTROS_RELATORIO_VAZIOS, pessoa: "ARTHUR", provisao: "Declarações De IRPF" });
    const [porMes] = tabelaRelatorio(doArthur, [mes("2027-03"), mes("2027-04")], "pessoa", "item", "custo");
    expect(porMes?.valores).toEqual([150, 100]); // 30% de 500 e 10% de 1000
    expect(porMes?.filhos.map((f) => f.rotulo).sort()).toEqual(["Cliente A", "Cliente B"]);
    expect(tabelaRelatorio(doArthur, [ano], "pessoa", null, "custo")[0]?.total).toBe(250);
    expect(tabelaRelatorio(doArthur, [ano], "pessoa", null, "liquido")[0]?.total).toBe(1250);
  });
  it("filtra por serviço e separa receita, custo e líquido", () => {
    const atos = filtrarMovimentos(movs, { ...FILTROS_RELATORIO_VAZIOS, provisao: "Atos Societários" });
    const t = totaisRelatorio(atos, [ano]);
    expect([t.receita, t.custo, t.liquido]).toEqual([1500, 600, 900]);
    expect(tabelaRelatorio(atos, [ano], "pessoa", null, "custo")[0]?.rotulo).toBe("Paulo Externo");
  });
  it("agrupa as provisões de pessoal por tipo e deixa fora o que não tem valor na medida", () => {
    const linhas = tabelaRelatorio(filtrarMovimentos(movs, { ...FILTROS_RELATORIO_VAZIOS, grupo: "Pessoal" }), [mes("2027-03")], "provisao", null, "custo");
    expect(Object.fromEntries(linhas.map((l) => [l.rotulo, Math.round(l.total * 100) / 100]))).toEqual({ "Férias + 1/3": 400, "13º Salário": 300, "Multa FGTS 40%": 115.2 });
    expect(tabelaRelatorio(filtrarMovimentos(movs, { ...FILTROS_RELATORIO_VAZIOS, grupo: "Pessoal" }), [mes("2027-03")], "provisao", null, "receita")).toEqual([]);
  });
});
