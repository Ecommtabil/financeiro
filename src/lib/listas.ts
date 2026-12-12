import { chaveCatDRE } from "./calc";
import { normalizarBanco, tituloCaso } from "./format";

/** Todas as listas das caixas de seleção, salvas em config.carteira_listas. */
export type IdLista =
  | "cad_categorias" | "cad_pgtos" | "cad_bancos" | "cad_carteiras" | "cad_grupos" | "cad_setores" | "cad_regimes"
  | "inv_tipos" | "classes" | "subs" | "instituicoes";
export type TabelaUso = "saidas" | "entradas" | "entradas_pessoais" | "baixas" | "saldos" | "carteira" | "investimentos";
export type DefLista = { id: IdLista; rotulo: string; grupo: string; usos: { tabela: TabelaUso; coluna: string }[]; padrao?: string[] };
export type LinhaUso = Record<string, string | null>;
export type UsoListas = Partial<Record<TabelaUso, LinhaUso[]>>;
type Json = Record<string, unknown>;

/** Colunas lidas de cada tabela para contar onde cada item é usado. */
export const COLUNAS_USO: Record<TabelaUso, string> = {
  saldos: "banco", saidas: "categoria,pgto,banco", entradas: "carteira,grupo,setor,regime,banco",
  entradas_pessoais: "banco", baixas: "banco", carteira: "classe,subcategoria,instituicao", investimentos: "tipo",
};

const SUBS_PADRAO: Record<string, string[]> = {
  "Renda Fixa": ["Cdb", "Lci", "Lca", "Tesouro Direto", "Poupança", "Debênture", "Cri/Cra"],
  "Renda Variável": ["Ações", "Stocks", "Etf", "Fii", "Reits", "Cripto"],
};

export const LISTAS: DefLista[] = [
  { id: "cad_categorias", rotulo: "Categorias", grupo: "Saídas", usos: [{ tabela: "saidas", coluna: "categoria" }] },
  { id: "cad_pgtos", rotulo: "Pagamentos", grupo: "Saídas", usos: [{ tabela: "saidas", coluna: "pgto" }] },
  { id: "cad_carteiras", rotulo: "Carteiras", grupo: "Entradas do escritório", usos: [{ tabela: "entradas", coluna: "carteira" }] },
  { id: "cad_grupos", rotulo: "Grupos", grupo: "Entradas do escritório", usos: [{ tabela: "entradas", coluna: "grupo" }] },
  { id: "cad_setores", rotulo: "Setores", grupo: "Entradas do escritório", usos: [{ tabela: "entradas", coluna: "setor" }] },
  { id: "cad_regimes", rotulo: "Regimes", grupo: "Entradas do escritório", usos: [{ tabela: "entradas", coluna: "regime" }] },
  // saldos vem primeiro: se dois bancos com saldo forem juntados, a troca para antes de mexer no resto.
  { id: "cad_bancos", rotulo: "Bancos", grupo: "Bancos", usos: [{ tabela: "saldos", coluna: "banco" }, { tabela: "saidas", coluna: "banco" }, { tabela: "entradas", coluna: "banco" }, { tabela: "entradas_pessoais", coluna: "banco" }, { tabela: "baixas", coluna: "banco" }] },
  { id: "inv_tipos", rotulo: "Tipos de investimento", grupo: "Investimentos e carteira pessoal", usos: [{ tabela: "investimentos", coluna: "tipo" }], padrao: ["Aplicação", "Consórcio", "Previdência", "Imóvel", "Ações", "Outro"] },
  { id: "classes", rotulo: "Classes da carteira", grupo: "Investimentos e carteira pessoal", usos: [{ tabela: "carteira", coluna: "classe" }], padrao: Object.keys(SUBS_PADRAO) },
  { id: "subs", rotulo: "Subcategorias", grupo: "Investimentos e carteira pessoal", usos: [{ tabela: "carteira", coluna: "subcategoria" }] },
  { id: "instituicoes", rotulo: "Instituições", grupo: "Investimentos e carteira pessoal", usos: [{ tabela: "carteira", coluna: "instituicao" }] },
];
const def = (id: IdLista) => LISTAS.find((d) => d.id === id)!;

/** Padrão único de escrita: primeira letra de cada palavra maiúscula; bancos também perdem acento e apelidos. */
export const padronizar = (id: IdLista, v: string | null | undefined): string => {
  const t = (v ?? "").trim();
  return !t ? "" : id === "cad_bancos" ? normalizarBanco(t) : tituloCaso(t);
};
const unicos = (id: IdLista, l: unknown): string[] =>
  Array.isArray(l) ? [...new Set(l.map((v) => padronizar(id, String(v ?? ""))).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")) : [];

export function lerSubs(json: Json | null | undefined): Record<string, string[]> {
  const b = json?.["subs"];
  const bruto = b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : SUBS_PADRAO;
  const r: Record<string, string[]> = {};
  for (const [c, l] of Object.entries(bruto)) {
    const k = padronizar("classes", c);
    if (k) r[k] = unicos("subs", [...(r[k] ?? []), ...(Array.isArray(l) ? l : [])]);
  }
  return r;
}

/** Itens salvos de uma lista, já padronizados e sem repetição. Subcategorias dependem da classe. */
export function itensSalvos(json: Json | null | undefined, id: IdLista, classe?: string): string[] {
  if (id === "subs") return lerSubs(json)[padronizar("classes", classe)] ?? [];
  const v = json?.[id];
  return unicos(id, v === undefined ? (def(id).padrao ?? []) : v);
}

export function comItens(json: Json | null | undefined, id: IdLista, itens: string[], classe?: string): Json {
  const base = { ...(json ?? {}) };
  if (id === "subs") return { ...base, subs: { ...lerSubs(json), [padronizar("classes", classe)]: unicos("subs", itens) } };
  return { ...base, [id]: unicos(id, itens) };
}

export function excluirDasListas(json: Json | null | undefined, id: IdLista, nome: string, classe?: string): Json {
  const novo = comItens(json, id, itensSalvos(json, id, classe).filter((i) => i !== nome), classe);
  if (id !== "classes") return novo;
  const subs = lerSubs(json);
  delete subs[nome];
  return { ...novo, subs };
}

/** Troca o nome na lista; se o novo nome já existir, os dois viram um só. */
export function renomearNasListas(json: Json | null | undefined, id: IdLista, antigo: string, novo: string, classe?: string): Json {
  const r = comItens(json, id, [...itensSalvos(json, id, classe).filter((i) => i !== antigo), novo], classe);
  if (id !== "classes") return r;
  const subs = lerSubs(json);
  const movidas = unicos("subs", [...(subs[novo] ?? []), ...(subs[antigo] ?? [])]);
  delete subs[antigo];
  return { ...r, subs: { ...subs, [novo]: movidas } };
}

/** Regras de reajuste por categoria e classificação da DRE acompanham o novo nome. */
export function renomearRegras(cfg: { regras_categoria?: unknown; dre_map?: unknown }, id: IdLista, antigo: string, novo: string): { regras_categoria?: Json; dre_map?: Json } {
  const mover = (obj: unknown, pares: [string, string][]): Json | undefined => {
    const o = { ...((obj ?? {}) as Json) };
    let mudou = false;
    for (const [de, para] of pares) {
      if (de === para || !(de in o)) continue;
      if (!(para in o)) o[para] = o[de];
      delete o[de];
      mudou = true;
    }
    return mudou ? o : undefined;
  };
  const A = antigo.toUpperCase(), N = novo.toUpperCase();
  const saida: { regras_categoria?: Json; dre_map?: Json } = {};
  if (id === "cad_categorias") {
    const rc = mover(cfg.regras_categoria, [[`S|ESCRITORIO|${A}`, `S|ESCRITORIO|${N}`], [`S|PESSOAL|${A}`, `S|PESSOAL|${N}`]]);
    const dm = mover(cfg.dre_map, [[chaveCatDRE(antigo), chaveCatDRE(novo)]]);
    if (rc) saida.regras_categoria = rc;
    if (dm) saida.dre_map = dm;
  }
  if (id === "cad_carteiras") {
    const rc = mover(cfg.regras_categoria, [[`E|${A}`, `E|${N}`]]);
    if (rc) saida.regras_categoria = rc;
  }
  return saida;
}

/** Quantos cadastros usam cada item e como ele está gravado (para trocar todas as grafias). */
export function contarUso(d: DefLista, uso: UsoListas | undefined, classe?: string): Map<string, { n: number; brutos: Map<string, Set<string>> }> {
  const r = new Map<string, { n: number; brutos: Map<string, Set<string>> }>();
  const cl = padronizar("classes", classe);
  d.usos.forEach((u, i) => {
    for (const linha of uso?.[u.tabela] ?? []) {
      const bruto = linha[u.coluna];
      const nome = padronizar(d.id, bruto);
      if (!bruto || !nome) continue;
      if (d.id === "subs" && padronizar("classes", linha["classe"]) !== cl) continue;
      const x = r.get(nome) ?? { n: 0, brutos: new Map<string, Set<string>>() };
      x.n += 1;
      const chave = String(i);
      x.brutos.set(chave, (x.brutos.get(chave) ?? new Set<string>()).add(bruto));
      r.set(nome, x);
    }
  });
  return r;
}
