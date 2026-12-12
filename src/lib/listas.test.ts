import { describe, expect, it } from "vitest";
import { tituloCaso, normalizarBanco } from "./format";
import { LISTAS, comItens, contarUso, excluirDasListas, itensSalvos, lerSubs, renomearNasListas, renomearRegras } from "./listas";

describe("padrão de escrita das listas", () => {
  it("deixa a primeira letra de cada palavra maiúscula e o restante minúsculo", () => {
    expect(tituloCaso("  DESPESAS   operacionais ")).toBe("Despesas Operacionais");
    expect(tituloCaso("cartão FÍSICO (2016)")).toBe("Cartão Físico (2016)");
    expect(tituloCaso("PResumido")).toBe("Presumido");
    expect(normalizarBanco("banco inter")).toBe("Inter");
    expect(normalizarBanco("BRASIL")).toBe("Banco Do Brasil");
  });
  it("junta itens que só diferem na escrita", () => {
    expect(itensSalvos({ cad_categorias: ["ASSINATURAS", "Assinaturas", "sócio"] }, "cad_categorias")).toEqual(["Assinaturas", "Sócio"]);
    expect(lerSubs({ subs: { "Renda fixa": ["CDB"], "RENDA FIXA": ["lci"] } })).toEqual({ "Renda Fixa": ["Cdb", "Lci"] });
  });
});

describe("edição das listas", () => {
  const cat = LISTAS.find((l) => l.id === "cad_categorias")!;
  it("renomeia, junta com item existente e exclui sem tocar nas outras listas", () => {
    const json = { cad_categorias: ["Casa", "Viagens"], cad_pgtos: ["Pix"] };
    expect(renomearNasListas(json, "cad_categorias", "Casa", "Moradia")).toEqual({ cad_categorias: ["Moradia", "Viagens"], cad_pgtos: ["Pix"] });
    expect(renomearNasListas(json, "cad_categorias", "Casa", "Viagens")["cad_categorias"]).toEqual(["Viagens"]);
    expect(excluirDasListas(json, "cad_categorias", "Casa")).toEqual({ cad_categorias: ["Viagens"], cad_pgtos: ["Pix"] });
    expect(comItens(json, "cad_pgtos", ["Pix", "BOLETO"])["cad_pgtos"]).toEqual(["Boleto", "Pix"]);
  });
  it("leva as subcategorias junto ao renomear a classe", () => {
    const r = renomearNasListas({ classes: ["Renda Fixa"], subs: { "Renda Fixa": ["Cdb"] } }, "classes", "Renda Fixa", "Fixa");
    expect(r["classes"]).toEqual(["Fixa"]);
    expect(r["subs"]).toEqual({ Fixa: ["Cdb"] });
  });
  it("leva reajuste por categoria e linha da DRE para o novo nome", () => {
    const r = renomearRegras({ regras_categoria: { "S|ESCRITORIO|SÓCIO": { sobe: true } }, dre_map: { SOCIO: "SOC" } }, "cad_categorias", "Sócio", "Retirada");
    expect(r.regras_categoria).toEqual({ "S|ESCRITORIO|RETIRADA": { sobe: true } });
    expect(r.dre_map).toEqual({ RETIRADA: "SOC" });
  });
  it("conta o uso juntando grafias diferentes", () => {
    const uso = contarUso(cat, { saidas: [{ categoria: "CASA" }, { categoria: "Casa" }, { categoria: null }] });
    expect(uso.get("Casa")?.n).toBe(2);
    expect([...(uso.get("Casa")?.brutos.get("0") ?? [])]).toEqual(["CASA", "Casa"]);
  });
});
