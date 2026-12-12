import { describe, expect, it } from "vitest";
import { calcularHorizonte } from "./horizonte";
import { categoriaComissao, comissoesDoMes, ehComissao } from "./comissoes";
import { totaisDoMes } from "./calc";
import type { Config } from "./config";
import type { Saida } from "./dados";

const h = calcularHorizonte("2026-09-30", 6, true);
const cfg = { reajuste_mes: 1, indice_padrao_entradas: 0, indice_padrao_saidas: 0, regras_item: {}, regras_categoria: {}, premissas: {}, dre_map: {} } as Config;
const saida = (id: string, descricao: string, categoria: string | null, destino: string | null, valor: number, v: Partial<Saida> = {}) =>
  ({ id, descricao, categoria, destino, valor_fixo: valor, ri: null, rf: null, valores_mes: {}, dia: null, banco: null, ...v }) as unknown as Saida;
const dados = {
  entradas: [], pessoais: [],
  saidas: [saida("a", "João Motta", "Comissões", "ESCRITORIO", 1000), saida("b", "Maria", "COMISSOES", null, 500), saida("c", "Aluguel", "Despesas Operacionais", "ESCRITORIO", 3000), saida("d", "Comissão casa", "Comissões", "PESSOAL", 200)],
};
const mar = { ano: 2027, mes: 3 };
const soma = (m = mar, d = dados, c = cfg) => comissoesDoMes(m, d, c, h).reduce((s, l) => s + l.valor, 0);

describe("comissões", () => {
  it("usa somente as saídas do escritório da categoria Comissões, sem diferenciar acento ou maiúsculas", () => {
    expect(comissoesDoMes(mar, dados, cfg, h).map((l) => l.nome)).toEqual(["João Motta", "Maria"]);
    expect(ehComissao({ categoria: "Comissões", destino: "PESSOAL" })).toBe(false);
  });
  it("bate com o valor da categoria na DRE, inclusive reajustado", () => {
    const c5 = { ...cfg, indice_padrao_saidas: 5 } as Config;
    expect(soma(mar, dados, c5)).toBeCloseTo(1575);
    const t = totaisDoMes(mar, dados, c5, h).porCatEscritorio;
    expect(soma(mar, dados, c5)).toBeCloseTo((t["Comissões"] ?? 0) + (t["COMISSOES"] ?? 0));
  });
  it("comissão nova usa a categoria já cadastrada, ou Comissões, e entra na DRE sem outro passo", () => {
    expect(categoriaComissao([])).toBe("Comissões");
    expect(categoriaComissao([{ categoria: "Comissões Internas", destino: "ESCRITORIO" }, { categoria: "Comissões", destino: "PESSOAL" }])).toBe("Comissões Internas");
    const d = { ...dados, saidas: [saida("n", "Novo", categoriaComissao([]), "ESCRITORIO", 700)] };
    expect(soma(mar, d)).toBe(700);
    expect(totaisDoMes(mar, d, cfg, h).porCatEscritorio["Comissões"]).toBe(700);
  });
  it("respeita a vigência da saída e não gera comissão no ano da base zero", () => {
    const d = { ...dados, saidas: [saida("a", "João", "Comissões", "ESCRITORIO", 1000, { ri: "2027-04", rf: "2027-06" })] };
    expect(soma(mar, d)).toBe(0);
    expect(soma({ ano: 2027, mes: 5 }, d)).toBe(1000);
    expect(soma({ ano: 2026, mes: 12 })).toBe(0);
  });
});
