import { describe, expect, it } from "vitest";
import { aplicarRascunho, lerPercentual, rascunhoComPercentual, rascunhoComSobe, rascunhoSemRegra } from "./reajustes-lote";

describe("reajustes em lote das entradas", () => {
  it("lê percentuais no formato brasileiro", () => {
    expect(lerPercentual("5,92")).toBe(5.92);
    expect(lerPercentual("2.5%")).toBe(2.5);
    expect(lerPercentual("abc")).toBeUndefined();
    expect(lerPercentual("")).toBeUndefined();
  });

  it("aplica o mesmo percentual só às entradas marcadas", () => {
    const regras = { a: { indice: 5, sobe: true }, s1: { indice: 3, sobe: true } };
    const r = aplicarRascunho(regras, rascunhoComPercentual({}, ["a", "b"], 5.92));
    expect(r).toEqual({ a: { indice: 5.92, sobe: true }, b: { indice: 5.92, sobe: true }, s1: { indice: 3, sobe: true } });
  });

  it("aceita percentuais diferentes por entrada no mesmo salvamento", () => {
    const rascunho = rascunhoComPercentual(rascunhoComPercentual({}, ["a"], 2.5), ["b"], 10);
    expect(aplicarRascunho({}, rascunho)).toEqual({ a: { indice: 2.5, sobe: true }, b: { indice: 10, sobe: true } });
  });

  it("desliga o reajuste preservando o percentual de cada entrada", () => {
    const r = aplicarRascunho({}, rascunhoComSobe({}, [{ id: "a", indice: 5.92 }, { id: "b", indice: 2.5 }], false));
    expect(r).toEqual({ a: { indice: 5.92, sobe: false }, b: { indice: 2.5, sobe: false } });
  });

  it("voltar ao padrão remove só a regra das entradas marcadas", () => {
    const regras = { a: { indice: 9, sobe: true }, b: { indice: 7, sobe: false } };
    expect(aplicarRascunho(regras, rascunhoSemRegra({}, ["a"]))).toEqual({ b: { indice: 7, sobe: false } });
  });
});
