import { describe, expect, it } from "vitest";
import { calcularHorizonte } from "./horizonte";
import { totaisDoMes } from "./calc";
import type { Config } from "./config";
import type { Entrada, Saida } from "./dados";
import { ajustarMes, ajustesMensais, CAT_OUTRAS, CAT_PESSOAL, ehFuncionarioEscritorio, funcionarioPeloNome, funcionariosEscritorio, lancamentosDRE, linhasProvisao, liquidoServico, type Provisao } from "./provisoes";
import { defDe, type Ctx } from "./importador";

const h = calcularHorizonte("2026-09-30", 6, true);
const cfg = { reajuste_mes: 1, indice_padrao_entradas: 0, indice_padrao_saidas: 0, regras_item: {}, regras_categoria: {}, premissas: {}, dre_map: {} } as Config;
const saida = (id: string, descricao: string, categoria: string, valor: number) =>
  ({ id, descricao, categoria, destino: "ESCRITORIO", valor_fixo: valor, ri: null, rf: null, valores_mes: {}, origem: "manual" }) as unknown as Saida;
const prov = (v: Partial<Provisao>) => ({ id: Math.random().toString(), tipo: "outra", descricao: "", inicio: null, fim: null, valor: 0, valor_terceiro: 0, comissionado: null, percentual: null, ferias: true, decimo: true, fgts: true, valor_ferias: null, valor_decimo: null, valor_fgts: null, ...v }) as Provisao;
const saidas = [saida("a", "Arthur", "Funcionário", 3600), saida("b", "Leo", "Tercerista", 2000), saida("c", "Aluguel", "Despesas Operacionais", 3000)];
const K = "2027-03";
const valor = (ls: ReturnType<typeof linhasProvisao>, nome: string, k = K) => ls.find((l) => l.nome === nome)?.valores[k];

describe("provisões", () => {
  it("provisiona férias + 1/3, 13º e multa de 40% do FGTS sobre o custo do funcionário", () => {
    const ls = linhasProvisao([], saidas, cfg, h);
    expect(valor(ls, "Férias + 1/3 · Arthur")).toBeCloseTo(400); // 3600 ÷ 12 × 4/3
    expect(valor(ls, "13º Salário · Arthur")).toBeCloseTo(300); // 3600 ÷ 12
    expect(valor(ls, "Multa FGTS 40% · Arthur")).toBeCloseTo(115.2); // 3600 × 8% × 40%
    expect(ls.some((l) => l.nome.includes("Aluguel"))).toBe(false);
    expect(ls.some((l) => l.nome.includes("Leo"))).toBe(false);
    expect(valor(ls, "13º Salário · Arthur", "2026-12")).toBeUndefined();
  });
  it("respeita a seleção do colaborador e o valor editado", () => {
    const ls = linhasProvisao([prov({ tipo: "pessoal", descricao: "arthur", decimo: false, valor_ferias: 500 }), prov({ tipo: "pessoal", descricao: "Leo", ferias: false, fgts: false })], saidas, cfg, h);
    expect(valor(ls, "Férias + 1/3 · Arthur")).toBe(500);
    expect(valor(ls, "13º Salário · Arthur")).toBeUndefined();
    expect(valor(ls, "13º Salário · Leo")).toBeCloseTo(2000 / 12);
  });
  it("trata outras provisões positivas como entrada e negativas como saída dentro da vigência", () => {
    const ls = linhasProvisao([
      prov({ descricao: "Rescisões", valor: -250, inicio: "2027-02", fim: "2027-04" }),
      prov({ descricao: "Reembolso", valor: 600, inicio: "2027-02", fim: "2027-04" }),
    ], [], cfg, h);
    const neg = ls.find((l) => l.nome === "Rescisões");
    const pos = ls.find((l) => l.nome === "Reembolso");
    expect(neg?.lado).toBe("S");
    expect(neg?.valores[K]).toBe(250);
    expect(neg?.valores["2027-05"]).toBeUndefined();
    expect(pos?.lado).toBe("E");
    expect(pos?.valores[K]).toBe(600);
    const l = lancamentosDRE(ls, cfg, h, { saidas: [], entradas: [] });
    const novasS = l.saidas.map((s, i) => ({ ...s.v, id: `s${i}` }) as unknown as Saida);
    const novasE = l.entradas.map((e, i) => ({ ...e.v, id: `e${i}` }) as unknown as Entrada);
    const tot = totaisDoMes({ ano: 2027, mes: 3 }, { entradas: novasE, saidas: novasS, pessoais: [] }, cfg, h);
    expect(tot.porCarteira[CAT_OUTRAS]).toBe(600);
    expect(tot.porCatEscritorio[CAT_OUTRAS]).toBe(250);
    expect(tot.L).toBe(350);
  });
  it("calcula comissão do IRPF e líquido dos atos societários", () => {
    const equipe = prov({ tipo: "equipe", descricao: "Elaine", percentual: 30 });
    const ir = prov({ tipo: "irpf", descricao: "Cliente A", inicio: K, valor: 500, comissionado: "Elaine" });
    const ir2 = prov({ tipo: "irpf", descricao: "Cliente B", inicio: K, valor: 1000, comissionado: "Elaine", percentual: 10 });
    const ato = prov({ tipo: "societario", descricao: "Empresa X", processo: "Abertura", inicio: K, valor: 1500, valor_terceiro: 600 });
    const provs = [equipe, ir, ir2, ato];
    expect(liquidoServico(ir, provs)).toBe(350);
    expect(liquidoServico(ato, provs)).toBe(900);
    const ls = linhasProvisao(provs, [], cfg, h);
    expect(valor(ls, "Declarações De IRPF")).toBe(1500);
    expect(valor(ls, "Comissão IRPF · Elaine")).toBe(250); // 500 × 30% + 1000 × 10%
    expect(valor(ls, "Atos Societários")).toBe(1500);
    expect(valor(ls, "Terceiristas · Atos Societários")).toBe(600);
  });
  it("leva à DRE exatamente o valor provisionado, mesmo com reajuste, e reconhece quando já está em dia", () => {
    const c = { ...cfg, indice_padrao_saidas: 10, indice_padrao_entradas: 7, premissas: { "2028": { e: 4, s: 6 } } } as Config;
    const provs = [prov({ tipo: "societario", descricao: "Empresa X", inicio: "2028-05", valor: 1500, valor_terceiro: 600 })];
    const ls = linhasProvisao(provs, saidas, c, h);
    const l = lancamentosDRE(ls, c, h, { saidas, entradas: [] });
    expect(l.status).toBe("fora");
    const novasS = l.saidas.map((s, i) => ({ ...s.v, id: `p${i}` }) as unknown as Saida), novasE = l.entradas.map((e, i) => ({ ...e.v, id: `e${i}` }) as unknown as Entrada);
    const sem = totaisDoMes({ ano: 2028, mes: 5 }, { entradas: [], saidas, pessoais: [] }, c, h);
    const com = totaisDoMes({ ano: 2028, mes: 5 }, { entradas: novasE, saidas: [...saidas, ...novasS], pessoais: [] }, c, h);
    const custo = 3600 * 1.1 * 1.06;
    expect(com.porCatEscritorio[CAT_PESSOAL]).toBeCloseTo(custo * (4 / 36 + 1 / 12 + 0.032), 2);
    expect(com.E - sem.E).toBeCloseTo(1500, 2);
    expect(com.SE - sem.SE).toBeCloseTo(custo * (4 / 36 + 1 / 12 + 0.032) + 600, 2);
    expect(totaisDoMes({ ano: 2028, mes: 6 }, { entradas: novasE, saidas: [], pessoais: [] }, c, h).E).toBe(0);
    expect(lancamentosDRE(ls, c, h, { saidas: [...saidas, ...novasS], entradas: novasE }).status).toBe("emdia");
    expect(lancamentosDRE(linhasProvisao([], saidas, c, h), c, h, { saidas: [...saidas, ...novasS], entradas: novasE }).status).toBe("desatualizado");
  });
  it("ajusta férias, 13º e FGTS somente no mês escolhido, incluindo zero", () => {
    const p = prov({ tipo: "pessoal", descricao: "Arthur", valores_mensais: { "2027-03": { ferias: 550, decimo: 0, fgts: 80 }, "2028-04": { ferias: 700 } } });
    const ls = linhasProvisao([p], saidas, cfg, h);
    expect(valor(ls, "Férias + 1/3 · Arthur")).toBe(550);
    expect(valor(ls, "13º Salário · Arthur")).toBeUndefined();
    expect(valor(ls, "Multa FGTS 40% · Arthur")).toBe(80);
    expect(valor(ls, "Férias + 1/3 · Arthur", "2027-02")).toBeCloseTo(400);
    expect(valor(ls, "Férias + 1/3 · Arthur", "2028-04")).toBe(700);
    const removido = { ...p, valores_mensais: ajustarMes(p, K, "ferias", null) };
    expect(valor(linhasProvisao([removido], saidas, cfg, h), "Férias + 1/3 · Arthur")).toBeCloseTo(400);
    expect(ajustesMensais(removido)[K]?.fgts).toBe(80);
  });
  it("soma os custos do mesmo colaborador antes de aplicar um valor mensal único", () => {
    const custos = [saida("1", "Arthur", "Funcionário", 3000), saida("2", "Arthur", "Funcionário", 600)];
    const p = prov({ tipo: "pessoal", descricao: "Arthur", valores_mensais: { "2027-03": { ferias: 550 } } });
    expect(valor(linhasProvisao([p], custos, cfg, h), "Férias + 1/3 · Arthur")).toBe(550);
    expect(valor(linhasProvisao([p], custos, cfg, h), "Férias + 1/3 · Arthur", "2027-02")).toBeCloseTo(400);
  });
  it("varia outras provisões por mês, respeitando sinal, zero e vigência, e leva à DRE", () => {
    const p = prov({ descricao: "Mensal", valor: -100, inicio: "2027-01", fim: "2027-04", valores_mensais: { "2027-02": { valor: 250 }, "2027-03": { valor: -300 }, "2027-04": { valor: 0 }, "2027-05": { valor: 900 } } });
    const ls = linhasProvisao([p], [], cfg, h);
    expect(ls.find((l) => l.lado === "S")?.valores["2027-01"]).toBe(100);
    expect(ls.find((l) => l.lado === "E")?.valores["2027-02"]).toBe(250);
    expect(ls.find((l) => l.lado === "S")?.valores[K]).toBe(300);
    expect(ls.some((l) => l.valores["2027-04"] || l.valores["2027-05"])).toBe(false);
    const l = lancamentosDRE(ls, cfg, h, { saidas: [], entradas: [] });
    const ns = l.saidas.map((s, i) => ({ ...s.v, id: `s${i}` }) as unknown as Saida);
    const ne = l.entradas.map((e, i) => ({ ...e.v, id: `e${i}` }) as unknown as Entrada);
    expect(totaisDoMes({ ano: 2027, mes: 2 }, { entradas: ne, saidas: ns, pessoais: [] }, cfg, h).L).toBe(250);
    expect(totaisDoMes({ ano: 2027, mes: 3 }, { entradas: ne, saidas: ns, pessoais: [] }, cfg, h).L).toBe(-300);
  });
  it("exporta e lê ajustes mensais na planilha, com campos vazios para automático", () => {
    const p = prov({ tipo: "pessoal", descricao: "Arthur", valores_mensais: { "2027-03": { ferias: 550, decimo: 0 } } });
    const c = { cfg, h, saidas, provisoes: [p] } as Ctx;
    const d = defDe("provisoes_mensais"), rows = d.exportar(c);
    const marco = rows.find((r) => r[1] === "Arthur" && r[2] === "03/2027");
    expect(marco?.slice(3, 6)).toEqual([550, 0, ""]);
    expect(rows.some((r) => r[2] === "12/2026")).toBe(false);
    const previa = d.ler([rows[0] ?? [], ["PESSOAL", "Arthur", "03/2027", 600, 0, "", ""], ["PESSOAL", "Arthur", "04/2027", -1, "", "", ""]], c);
    expect(previa.linhas).toHaveLength(1);
    expect(previa.avisos).toHaveLength(1);
  });
  it("oferece no IRPF somente funcionários do escritório", () => {
    const lista = [
      saida("f1", "Arthur", "Funcionário", 3600),
      saida("f2", "arthur", "Funcionários", 3600),
      saida("e", "Elaine", "Estagiário", 1200),
      saida("s", "Sócio", "Sócio", 5000),
      saida("t", "Terceiro", "Terceirista", 800),
      { ...saida("p", "Funcionário da casa", "Funcionário", 1000), destino: "PESSOAL" },
      { ...saida("g", "Provisão de Arthur", "Funcionário", 100), origem: "provisao" },
    ] as Saida[];
    expect(funcionariosEscritorio(lista)).toEqual(["Arthur"]);
    expect(ehFuncionarioEscritorio(lista[0]!)).toBe(true);
    expect(ehFuncionarioEscritorio(lista[2]!)).toBe(false);
    expect(funcionarioPeloNome("ARTHUR", ["Arthur"])).toBe("Arthur");
    expect(funcionarioPeloNome("Elaine", ["Arthur"])).toBeNull();
  });
  it("valida o responsável do IRPF na planilha, mas mantém nome livre nos demais serviços", () => {
    const c = { cfg, h, saidas: [saidas[0]!], entradas: [], pessoais: [], saldos: [], baixas: [], investimentos: [], bens: [], dividas: [], carteira: [], provisoes: [] } as Ctx;
    const irpf = defDe("irpf").ler([
      ["NOME", "VALOR", "RESPONSAVEL"],
      ["Cliente A", 500, "arthur"],
      ["Cliente B", 600, "Pessoa Externa"],
    ], c);
    expect(irpf.linhas[0]?.[3]).toBe("Arthur");
    expect(irpf.linhas[1]?.[3]).toBe("");
    expect(irpf.avisos.some((a) => a.includes("Pessoa Externa"))).toBe(true);
    const societario = defDe("provisoes").ler([
      ["TIPO", "DESCRICAO", "PROCESSO", "MES", "VALOR", "VALOR TERCEIRISTA", "COMISSIONADO"],
      ["SOCIETARIO", "Empresa X", "Abertura", "04/2027", 1500, 600, "Pessoa Externa"],
    ], c);
    expect(societario.linhas[0]?.[6]).toBe("Pessoa Externa");
    const backup = defDe("irpf").ler([["NOME", "VALOR", "RESPONSAVEL"], ["Cliente antigo", 500, "Pessoa Externa"]], { ...c, restaurandoBackup: true });
    expect(backup.linhas[0]?.[3]).toBe("Pessoa Externa");
  });
});
