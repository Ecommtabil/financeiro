import { describe, expect, it } from "vitest";
import { calcularHorizonte } from "./horizonte";
import { alcance, comissoesDoMes, lerMesAno, type RegraComissao } from "./comissoes";
import type { Config } from "./config";
import type { Entrada } from "./dados";

const h = calcularHorizonte("2026-09-30", 6, true);
const cfg = { reajuste_mes: 1, indice_padrao_entradas: 0, indice_padrao_saidas: 0, regras_item: {}, regras_categoria: {}, premissas: {} } as Config;
const entrada = (id: string, empresa: string, carteira: string, valor: number): Entrada => ({
  id, empresa, ativo: true, valor, inicio: null, fim: null, valores_base: {}, banco: null, carteira, codigo: null,
  created_at: "2026-10-01", dia: null, grupo: null, origem: "manual", regime: null, setor: null, user_id: "u",
});
const dados = { entradas: [entrada("a", "Alfa Ltda", "Mensal", 1000), entrada("b", "Beta", "Mensal", 500), entrada("c", "Gama", "Anual", 2000)], saidas: [], pessoais: [] };
const regra = (v: Partial<RegraComissao>): RegraComissao => ({ id: "r", comissionado: "João", cliente: null, carteira: null, percentual: 10, inicio: null, fim: null, ...v });
const mar = { ano: 2027, mes: 3 };
const soma = (r: RegraComissao[], m = mar) => comissoesDoMes(m, r, dados, cfg, h).reduce((s, l) => s + l.valor, 0);

describe("comissões", () => {
  it("aplica o percentual sobre a receita do cliente, sem diferenciar acento ou maiúsculas", () => {
    expect(soma([regra({ cliente: "alfa ltda" })])).toBeCloseTo(100);
  });
  it("aplica sobre a carteira ou sobre toda a receita", () => {
    expect(soma([regra({ carteira: "Mensal" })])).toBeCloseTo(150);
    expect(soma([regra({})])).toBeCloseTo(350);
    expect(alcance(regra({}))).toBe("Toda a receita");
  });
  it("respeita a vigência e não gera comissão no ano da base zero", () => {
    expect(soma([regra({ inicio: "2027-04" })])).toBe(0);
    expect(soma([regra({ fim: "2027-02" })])).toBe(0);
    expect(soma([regra({ inicio: "2027-03", fim: "2027-03" })])).toBeCloseTo(350);
    expect(soma([regra({})], { ano: 2026, mes: 12 })).toBe(0);
  });
  it("usa a receita já reajustada, a mesma da DRE", () => {
    const c5 = { ...cfg, indice_padrao_entradas: 5 } as Config;
    expect(comissoesDoMes(mar, [regra({ cliente: "Beta" })], dados, c5, h)[0]?.valor).toBeCloseTo(52.5);
  });
  it("lê mês/ano digitado", () => {
    expect(lerMesAno("3/27")).toBe("2027-03");
    expect(lerMesAno("")).toBeNull();
    expect(lerMesAno("13/2027")).toBeUndefined();
  });
});
