import { describe, expect, it } from "vitest";
import { calcularHorizonte, mesesOperacionais } from "./horizonte";
import { caixaProjetado, contasDoMes, totaisDoMes, totaisHorizonte, valorEntrada } from "./calc";
import type { Config } from "./config";
import type { Entrada } from "./dados";
import type { Saldo } from "./calc";

const h = calcularHorizonte("2026-10-01", 6, true);
const cfg = { reajuste_mes: 1, indice_padrao_entradas: 5, indice_padrao_saidas: 5, regras_item: {}, regras_categoria: {}, premissas: {} } as Config;
const entrada: Entrada = {
  id: "e1", empresa: "Cliente", ativo: true, valor: 100, inicio: null, fim: null,
  valores_base: { "2026-12": 200 }, banco: null, carteira: null, codigo: null,
  created_at: "2026-10-01", dia: null, grupo: null, origem: "manual",
  regime: null, setor: null, user_id: "usuario-teste",
};
const dados = { entradas: [entrada], saidas: [], pessoais: [] };

describe("base zero somente cadastral", () => {
  it("não gera resultados de DRE nem contas na base zero", () => {
    const base = { ano: 2026, mes: 12 };
    expect(totaisDoMes(base, dados, cfg, h).E).toBe(0);
    expect(totaisDoMes(base, dados, cfg, h).R).toBe(0);
    expect(contasDoMes(base, dados, cfg, h)).toEqual({ receber: [], pagar: [] });
  });

  it("preserva dezembro cadastrado para reajustar o primeiro ano", () => {
    expect(valorEntrada(entrada, "2026-12")).toBe(200);
    expect(totaisDoMes({ ano: 2027, mes: 1 }, dados, cfg, h).E).toBe(210);
  });

  it("acumula reservas somente a partir de 2027", () => {
    const totais = totaisHorizonte(dados, cfg, h);
    expect(totais.has("2026-12")).toBe(false);
    expect(mesesOperacionais(h)[0]).toEqual({ ano: 2027, mes: 1 });
    expect([...totais].filter(([k]) => k <= "2027-01").reduce((s, [, t]) => s + t.R, 0)).toBe(210);
  });

  it("não transporta saldo bancário ou movimentos da base para o caixa", () => {
    const saldo = { banco: "INTER", saldo: 9000, atualizado_em: "2026-10-01" } as Saldo;
    const caixa = caixaProjetado(dados, cfg, h, [saldo], []);
    expect(caixa.has("2026-12")).toBe(false);
    expect(caixa.get("2027-01")).toBe(210);
    expect(caixa.get("2027-12")).toBe(2520);
  });
});