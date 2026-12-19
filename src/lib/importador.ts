/** Sistema único de importação/exportação por planilha: 10 tipos, modelo preenchido com os dados atuais e backup completo. */
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables, TablesInsert } from "@/integrations/supabase/types";
import type { Config } from "./config";
import type { Entrada, EntradaPessoal, Saida } from "./dados";
import { calcularHorizonte, mesesOperacionais, type Horizonte } from "./horizonte";
import { formatarBRL, normalizarBanco, tituloCaso } from "./format";
import { ajustarMes, ajustesMensais, ehColaborador, mesmoNome, regraColaborador, custoServico, funcionarioPeloNome, funcionariosEscritorio } from "./provisoes";
import { acharCabecalho, chaveMes, lerMes, lerPlanilha, norm, paraNumero } from "./importacao";
import {
  CHAVE_CAT_PESSOAL, GRUPOS_DRE, chaveCatDRE, chaveCatEntrada, chaveCatSaida, destinoSaida, fator, grupoDRE, grupoPadraoDRE,
  regraDo, premissaDoAno, type Premissas, tipoInvestimentoSugerido, valorBase, valorEntrada, valorEntradaPessoal, valorSaida,
  type Baixa, type Bem, type Divida, type GrupoDRE, type Investimento, type Regra, type Saldo,
} from "./calc";

export type TipoImp = "entradas" | "saidas" | "pessoais" | "saldos" | "baixas" | "reajustes" | "dre" | "investimentos" | "bens" | "dividas" | "carteira" | "provisoes" | "provisoes_mensais" | "irpf";

export type Ctx = {
  /** Na restauração, preserva inclusive responsáveis antigos que hoje não podem ser escolhidos. */
  restaurandoBackup?: boolean;
  cfg: Config; h: Horizonte;
  entradas: Entrada[]; saidas: Saida[]; pessoais: EntradaPessoal[];
  saldos: Saldo[]; baixas: Baixa[]; investimentos: Investimento[]; bens: Bem[]; dividas: Divida[]; carteira: Tables<"carteira">[]; provisoes: Tables<"provisoes">[];
};

export type Previa = {
  resumo: string;
  cab: string[];
  linhas: string[][];
  avisos: string[];
  aplicar: () => Promise<string>;
};

type Def = {
  id: TipoImp; titulo: string; aba: string; aliases?: string[]; chaves: string[]; contagem: string;
  colunas: [string, string][];
  exportar: (c: Ctx) => unknown[][];
  ler: (rows: unknown[][], c: Ctx) => Previa;
  /** O backup completo preserva todos os dados, mesmo quando o modelo avulso é mais restrito. */
  exportarBackup?: (c: Ctx) => unknown[][];
  lerBackup?: (rows: unknown[][], c: Ctx) => Previa;
};

/** Metadados exclusivos do backup: conserva valores e vigências dos lançamentos únicos. */
export function exportarDadosBackup(d: Def, c: Ctx): unknown[][] {
  const aoa = (d.exportarBackup ?? d.exportar)(c);
  const registros = d.id === "entradas" ? c.entradas : d.id === "saidas" ? c.saidas : d.id === "pessoais" ? c.pessoais : null;
  if (!registros) return aoa;
  return aoa.map((linha, i) => {
    if (i === 0) return [...linha, "DADOS DO LANCAMENTO"];
    const registro = registros[i - 1];
    if (!registro) return [...linha, ""];
    const meta = registro.origem === "lancamento" ? {
      origem: "lancamento", ...(d.id === "saidas" ? { ri: (registro as Saida).ri, rf: (registro as Saida).rf, valor_fixo: (registro as Saida).valor_fixo, valores_mes: (registro as Saida).valores_mes } : { inicio: (registro as Entrada).inicio, fim: (registro as Entrada).fim, valor: (registro as Entrada).valor, valores_base: (registro as Entrada).valores_base }),
      ...(d.id === "pessoais" ? { categoria: (registro as EntradaPessoal).categoria } : {}),
    } : {};
    return [...linha, JSON.stringify(meta)];
  });
}
function dadosLancamentoBackup(r: unknown[], cab: string[], c: Ctx): Record<string, unknown> {
  if (!c.restaurandoBackup) return {};
  const raw = txt(r, col(cab, "DADOS DO LANCAMENTO"));
  if (!raw) return {};
  const meta = JSON.parse(raw) as Record<string, unknown>;
  if (meta['origem'] !== 'lancamento') return {};
  const campos = ['origem', 'inicio', 'fim', 'valor', 'valores_base', 'ri', 'rf', 'valor_fixo', 'valores_mes', 'categoria'];
  return Object.fromEntries(Object.entries(meta).filter(([k]) => campos.includes(k)));
}

// ---------- utilidades ----------
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
const r2 = (n: number) => Math.round(n * 100) / 100;
const txt = (r: unknown[], i: number) => (i >= 0 && r[i] != null ? String(r[i]).trim() : "");
const num = (r: unknown[], i: number) => (i >= 0 ? paraNumero(r[i]) : null);
const col = (cab: string[], ...ks: string[]) => cab.findIndex((c) => ks.some((k) => c.includes(k)));
const banco = (s: string) => (s ? normalizarBanco(s) : null);
const destinoDe = (v: string) => { const n = norm(v); return n.includes("ESCRIT") ? "ESCRITORIO" : n.includes("PESSOA") || n.includes("CASA") ? "PESSOAL" : null; };
const destinoTxt = (d: string | null) => (d === "ESCRITORIO" ? "ESCRITÓRIO" : d === "PESSOAL" ? "PESSOAL" : "");
const mmaaaa = (k: string | null | undefined) => (k ? `${k.slice(5, 7)}/${k.slice(0, 4)}` : "");
const dataBR = (iso: string) => { const d = new Date(iso); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`; };
function dataISO(v: unknown): string | null {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "number" && v > 20000 && v < 80000) { const d = XLSX.SSF.parse_date_code(v); return new Date(d.y, d.m - 1, d.d, 12).toISOString(); }
  const m = String(v ?? "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 12).toISOString() : null;
}
function dia(v: unknown): number | null {
  if (v instanceof Date) return v.getDate();
  const n = paraNumero(v);
  return n && n >= 1 && n <= 31 ? Math.round(n) : null;
}
const mesDe = (v: unknown, anoBase: number) => { const m = lerMes(v); return m ? chaveMes(m.ano ?? anoBase, m.mes) : null; };
const cel = (v: unknown) => (v == null ? "" : typeof v === "number" ? v.toLocaleString("pt-BR", { maximumFractionDigits: 6 }) : v instanceof Date ? dataBR(v.toISOString()) : String(v));
const chavesBase = (c: Ctx) => c.h.mesesBase.map((x) => chaveMes(x.ano, x.mes));
/** Colunas de mês (12 meses-base) fora das colunas fixas. */
function colunasMes(bruto: unknown[], fixas: number[], anoBase: number): { idx: number; chave: string }[] {
  const f = new Set(fixas), out: { idx: number; chave: string }[] = [];
  let ano = anoBase, ant = 0;
  bruto.forEach((v, idx) => {
    if (f.has(idx)) return;
    const m = lerMes(v); if (!m) return;
    if (m.ano != null) ano = m.ano; else if (ant && m.mes < ant) ano++;
    ant = m.mes; out.push({ idx, chave: chaveMes(ano, m.mes) });
  });
  return out;
}
function lerBase(r: unknown[], meses: { idx: number; chave: string }[], valor: number, c: Ctx): Record<string, number> {
  if (!meses.length || !c.h.mesesBase.length) return {};
  const lidos = new Map<string, number>();
  for (const m of meses) { const n = paraNumero(r[m.idx]); if (n != null) lidos.set(m.chave, r6(n)); }
  return Object.fromEntries(chavesBase(c).map((k) => [k, lidos.get(k) ?? r6(valor)]));
}
const amostra = (cab: string[], linhas: unknown[][]) => ({ cab, linhas: linhas.map((l) => l.map(cel)) });
const sim = (v: unknown) => !["NAO", "N", "0", "FALSE", "FALSO"].includes(norm(v));

async function substituirImportados<T extends "entradas" | "saidas" | "entradas_pessoais">(t: T, novos: TablesInsert<T>[], manuais: { id: string; chave: string }[], chave: (i: TablesInsert<T>) => string) {
  const porChave = new Map(manuais.map((m) => [m.chave, m.id]));
  const inserir: TablesInsert<T>[] = [];
  for (const n of novos) {
    const id = porChave.get(chave(n));
    if (id) {
      const { origem: _o, ...resto } = n as Record<string, unknown>;
      const { error } = await supabase.from(t as "saidas").update(resto as never).eq("id", id);
      if (error) throw error;
    } else inserir.push(n);
  }
  const del = await supabase.from(t as "saidas").delete().eq("origem", "import");
  if (del.error) throw del.error;
  for (let i = 0; i < inserir.length; i += 500) {
    const { error } = await supabase.from(t).insert(inserir.slice(i, i + 500) as never);
    if (error) throw error;
  }
}
async function substituirLista(t: "investimentos" | "bens" | "dividas" | "carteira", itens: Record<string, unknown>[]) {
  const ids = (await supabase.from(t).select("id")).data?.map((x) => x.id) ?? [];
  if (ids.length) { const d = await supabase.from(t).delete().in("id", ids); if (d.error) throw d.error; }
  if (itens.length) { const { error } = await supabase.from(t).insert(itens as never); if (error) throw error; }
}
async function salvarConfig(v: Partial<TablesInsert<"config">>) {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("Sessão expirada");
  const { error } = await supabase.from("config").upsert({ ...v, user_id: u.user.id, updated_at: new Date().toISOString() });
  if (error) throw error;
}

// ---------- itens para reajustes ----------
const GRUPOS_REAJ = [
  { g: "E", nome: "ENTRADAS" }, { g: "SE", nome: "SAIDAS ESCRITORIO" }, { g: "SP", nome: "SAIDAS PESSOAIS" }, { g: "EP", nome: "ENTRADAS PESSOAIS" },
] as const;
type ItemR = { id: string; nome: string; g: string; tipo: "E" | "S"; cat: string; catKey: string };
function itensReaj(c: Ctx): ItemR[] {
  return [
    ...c.entradas.map((e) => ({ id: e.id, nome: e.empresa, g: "E", tipo: "E" as const, cat: e.carteira ?? "", catKey: chaveCatEntrada(e) })),
    ...c.saidas.map((s) => ({ id: s.id, nome: s.descricao, g: destinoSaida(s) === "PESSOAL" ? "SP" : "SE", tipo: "S" as const, cat: s.categoria ?? "", catKey: chaveCatSaida(s) })),
    ...c.pessoais.map((p) => ({ id: p.id, nome: p.descricao, g: "EP", tipo: "E" as const, cat: "ENTRADAS PESSOAIS", catKey: CHAVE_CAT_PESSOAL })),
  ];
}
function catDaChave(k: string): { g: string; nome: string } | null {
  if (k === CHAVE_CAT_PESSOAL) return { g: "EP", nome: "ENTRADAS PESSOAIS" };
  const p = k.split("|");
  if (p[0] === "E") return { g: "E", nome: p.slice(1).join("|") };
  if (p[0] === "S") return { g: p[1] === "PESSOAL" ? "SP" : "SE", nome: p.slice(2).join("|") };
  return null;
}
const chaveCatDe = (g: string, nome: string) =>
  g === "EP" ? CHAVE_CAT_PESSOAL : g === "E" ? `E|${nome.toUpperCase()}` : `S|${g === "SP" ? "PESSOAL" : "ESCRITORIO"}|${nome.toUpperCase()}`;
const grupoReajDe = (v: unknown) => {
  const n = norm(v);
  if (n.includes("PESSOA")) return n.includes("SAIDA") ? "SP" : "EP";
  if (n.includes("SAIDA")) return "SE";
  if (n.includes("ENTRADA")) return "E";
  return null;
};

function acharLinhaDRE(v: unknown): GrupoDRE | null {
  const t = norm(v);
  if (!t) return null;
  if (t.includes("IMPOST")) return "IMP";
  if (t.includes("PESSOAL")) return "PES";
  if (t.includes("SOCIO") || t.includes("RETIRADA")) return "SOC";
  if (t.includes("FINANC") || t.includes("INVEST")) return "FIN";
  if (t.includes("DESPESA") || t.includes("OPERAC") || t.includes("ADMIN")) return "DESP";
  return null;
}

// ---------- reajustes: modelo avulso só com entradas; backup completo com todos os grupos ----------
function exportarReajustes(c: Ctx, somenteEntradas: boolean): unknown[][] {
  const nomeG = (g: string) => GRUPOS_REAJ.find((x) => x.g === g)?.nome ?? g;
  const linhas = itensReaj(c)
    .filter((it) => !somenteEntradas || it.tipo === "E")
    .sort((a, b) => nomeG(a.g).localeCompare(nomeG(b.g), "pt-BR") || a.cat.localeCompare(b.cat, "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR"))
    .map((it) => {
      const r = regraDo(c.cfg, it.id, it.catKey, it.tipo);
      return [nomeG(it.g), it.cat, it.nome, r.sobe === false ? "NÃO" : "SIM", Number(r.indice)];
    });
  const prem = ((c.cfg as { premissas?: unknown }).premissas ?? {}) as Premissas;
  const anosPrem: number[] = [];
  for (let a = c.h.fimBase.ano + 2; a <= c.h.ultimo.ano; a++) anosPrem.push(a);
  const topo: unknown[][] = [
    ["CONFIGURAÇÃO", "VALOR"],
    ["MÊS DO REAJUSTE", c.cfg.reajuste_mes],
    ["ÍNDICE PADRÃO ENTRADAS %", Number(c.cfg.indice_padrao_entradas)],
  ];
  if (!somenteEntradas) topo.push(["ÍNDICE PADRÃO SAÍDAS %", Number(c.cfg.indice_padrao_saidas)]);
  for (const a of anosPrem) {
    topo.push([`PREMISSA ${a} ENTRADAS %`, premissaDoAno(prem, a, "E", Number(c.cfg.indice_padrao_entradas))]);
    if (!somenteEntradas) topo.push([`PREMISSA ${a} SAÍDAS %`, premissaDoAno(prem, a, "S", Number(c.cfg.indice_padrao_saidas))]);
  }
  return [...topo, [], ["GRUPO", "CATEGORIA", "NOME", "REAJUSTAR", "ÍNDICE ANUAL %"], ...linhas];
}

function lerReajustes(rows: unknown[][], c: Ctx, somenteEntradas: boolean): Previa {
  const h = acharCabecalho(rows, ["GRUPO", "NOME"]);
  const cab = (rows[h] ?? []).map(norm);
  const ci = { niv: col(cab, "NIVEL"), g: col(cab, "GRUPO"), nome: col(cab, "NOME"), sobe: col(cab, "SOBE", "REAJUST"), ind: col(cab, "INDICE") };
  const its = itensReaj(c).filter((it) => !somenteEntradas || it.tipo === "E");
  const rc = { ...((c.cfg.regras_categoria ?? {}) as Record<string, Regra>) }, ri = { ...((c.cfg.regras_item ?? {}) as Record<string, Regra>) };
  const padrao: Partial<Config> = {};
  const nao: string[] = [], ignorados: string[] = [], vis: unknown[][] = [];
  let n = 0;
  const avisos = () => [
    ...(nao.length ? [`Não reconhecidos: ${nao.slice(0, 20).join(", ")}`] : []),
    ...(ignorados.length ? [`Somente entradas são alteradas; demais itens ignorados: ${ignorados.slice(0, 20).join(", ")}`] : []),
  ];
  if (ci.niv < 0) {
    const prem: Premissas = { ...(((c.cfg as { premissas?: unknown }).premissas ?? {}) as Premissas) };
    let temPrem = false;
    for (const r of rows.slice(0, h)) {
      const nome = norm(r[0]), valor = paraNumero(r[1]);
      if (valor == null) continue;
      const ano = nome.match(/(20\d\d)/)?.[1];
      if (nome.includes("PREMISSA") && ano) {
        if (somenteEntradas && nome.includes("SAIDA")) continue;
        const p = { ...(prem[ano] ?? {}) };
        if (nome.includes("ENTRADA")) p.e = valor; else if (nome.includes("SAIDA")) p.s = valor; else continue;
        prem[ano] = p; temPrem = true;
      } else if (nome.includes("MES") && valor >= 1 && valor <= 12) padrao.reajuste_mes = Math.round(valor);
      else if (nome.includes("PADRAO") && nome.includes("ENTRADA")) padrao.indice_padrao_entradas = valor;
      else if (!somenteEntradas && nome.includes("PADRAO") && nome.includes("SAIDA")) padrao.indice_padrao_saidas = valor;
    }
    if (temPrem) (padrao as { premissas?: Json }).premissas = prem as Json;
    const cfgBase = { ...c.cfg, ...padrao };
    const regrasCat = (cfgBase.regras_categoria ?? {}) as Record<string, Regra>;
    const regraSemItem = (it: ItemR): Regra => regrasCat[it.catKey] ?? {
      sobe: true,
      indice: it.tipo === "E" ? Number(cfgBase.indice_padrao_entradas) : Number(cfgBase.indice_padrao_saidas),
    };
    for (const r of rows.slice(h + 1)) {
      const g = grupoReajDe(r[ci.g]), nome = txt(r, ci.nome), nn = norm(nome), ind = num(r, ci.ind);
      if (!g || !nome || ind == null) continue;
      if (somenteEntradas && g !== "E" && g !== "EP") { ignorados.push(nome); continue; }
      const it = its.find((i) => i.g === g && norm(i.nome) === nn);
      if (!it) { nao.push(nome); continue; }
      const regra: Regra = { sobe: ci.sobe < 0 || !txt(r, ci.sobe) ? true : sim(r[ci.sobe]), indice: ind };
      const herdada = regraSemItem(it);
      if (regra.sobe === herdada.sobe && Number(regra.indice) === Number(herdada.indice)) delete ri[it.id];
      else ri[it.id] = regra;
      vis.push([GRUPOS_REAJ.find((x) => x.g === g)?.nome ?? g, it.cat, it.nome, regra.sobe ? "SIM" : "NÃO", ind]);
      n++;
    }
    return {
      resumo: `${n} ${n === 1 ? "item de reajuste" : "itens de reajuste"}`, avisos: avisos(),
      ...amostra(["Grupo", "Categoria", "Nome", "Reajustar", "Índice anual %"], vis),
      aplicar: async () => { await salvarConfig({ ...padrao, regras_categoria: rc as NonNullable<Json>, regras_item: ri as NonNullable<Json> }); return `${n} reajustes`; },
    };
  }
  for (const r of rows.slice(h + 1)) {
    const niv = norm(r[ci.niv]), nome = txt(r, ci.nome), nn = norm(nome), ind = num(r, ci.ind);
    if (!niv || !nome) continue;
    const sobe = ci.sobe < 0 || !txt(r, ci.sobe) ? true : sim(r[ci.sobe]);
    if (niv.startsWith("PADR")) {
      if (nn.includes("MES")) { if (ind && ind >= 1 && ind <= 12) padrao.reajuste_mes = Math.round(ind); else { nao.push(nome); continue; } }
      else if (nn.includes("ENTRADA") && ind != null) padrao.indice_padrao_entradas = ind;
      else if (nn.includes("SAIDA") && ind != null && !somenteEntradas) padrao.indice_padrao_saidas = ind;
      else if (somenteEntradas && nn.includes("SAIDA")) continue;
      else { nao.push(nome); continue; }
      vis.push(["Padrão", "", nome, "", ind]); n++; continue;
    }
    const g = grupoReajDe(r[ci.g]);
    if (!g) { nao.push(nome); continue; }
    if (somenteEntradas && g !== "E" && g !== "EP") { ignorados.push(nome); continue; }
    const regra: Regra = { sobe, ...(ind != null ? { indice: ind } : {}) };
    if (niv.startsWith("CAT")) {
      const doCat = its.filter((i) => i.g === g && (g === "EP" || norm(i.cat) === nn));
      const ck = doCat[0]?.catKey ?? chaveCatDe(g, nome);
      rc[ck] = regra;
      for (const i of doCat) delete ri[i.id];
      vis.push(["Categoria", GRUPOS_REAJ.find((x) => x.g === g)!.nome, nome, sobe ? "SIM" : "NÃO", ind]); n++;
    } else {
      const it = its.find((i) => i.g === g && norm(i.nome) === nn);
      if (!it) { nao.push(nome); continue; }
      ri[it.id] = regra;
      vis.push(["Item", GRUPOS_REAJ.find((x) => x.g === g)!.nome, nome, sobe ? "SIM" : "NÃO", ind]); n++;
    }
  }
  return {
    resumo: `${n} ${n === 1 ? "regra de reajuste" : "regras de reajuste"}`, avisos: avisos(),
    ...amostra(["Nível", "Grupo", "Nome", "Sobe", "Índice %"], vis),
    aplicar: async () => { await salvarConfig({ ...padrao, regras_categoria: rc as NonNullable<Json>, regras_item: ri as NonNullable<Json> }); return `${n} reajustes`; },
  };
}

const TIPOS_PROV = ["outra", "pericial", "societario"];

// ---------- definições ----------
export const TIPOS: Def[] = [
  {
    id: "entradas", titulo: "Entradas", aba: "ENTRADAS", aliases: ["RECEITAS"], chaves: ["EMPRESA", "VALOR"], contagem: "entradas",
    colunas: [["CODIGOS", "Código do cliente"], ["EMPRESAS", "Nome da empresa (obrigatório)"], ["CARTEIRA", "Carteira"], ["Dia do vencimento", "Dia 1 a 31"], ["Recebimento", "Banco onde recebe"], ["Situação", "Ativo ou Inativo"], ["Regime Tributário", "Regime"], ["Grupo", "Grupo (boleto único)"], ["Setor", "Setor"], ["Valor", "Valor mensal (obrigatório; pode ser fórmula)"], ["INICIO", "Primeiro mês mm/aaaa (opcional)"], ["FIM", "Último mês mm/aaaa (opcional)"], ["Meses-base", "Uma coluna por mês do ano da base zero (ex.: 10/2026); vazio = Valor. Os anos seguintes partem de dezembro com o índice"]],
    exportar: (c) => [
      ["CODIGOS", "EMPRESAS", "CARTEIRA", "Dia do vencimento", "Recebimento", "Situação", "Regime Tributário", "Grupo", "Setor", "Valor", "INICIO", "FIM", ...chavesBase(c).map(mmaaaa)],
      ...c.entradas.map((e) => [e.codigo ?? "", e.empresa, e.carteira ?? "", e.dia ?? "", e.banco ?? "", e.ativo ? "Ativo" : "Inativo", e.regime ?? "", e.grupo ?? "", e.setor ?? "", Number(e.valor), mmaaaa(e.inicio), mmaaaa(e.fim), ...chavesBase(c).map((k) => valorBase(e.valores_base, Number(e.valor), k))]),
    ],
    ler: (rows, c) => {
      const h = acharCabecalho(rows, ["EMPRESA", "VALOR"]);
      const bruto = rows[h] ?? [], cab = bruto.map(norm);
      const ci = { cod: col(cab, "CODIGO"), emp: col(cab, "EMPRESA"), cart: col(cab, "CARTEIRA"), dia: col(cab, "VENCIMENTO", "DIA"), banco: col(cab, "RECEBIMENTO", "BANCO"), sit: col(cab, "SITUA"), reg: col(cab, "REGIME"), grupo: col(cab, "GRUPO"), setor: col(cab, "SETOR"), valor: col(cab, "VALOR"), ini: col(cab, "INICIO"), fim: col(cab, "FIM") };
      const mesesE = colunasMes(bruto, Object.values(ci), c.h.base.ano);
      const itens: TablesInsert<"entradas">[] = [];
      for (const r of rows.slice(h + 1)) {
        const empresa = txt(r, ci.emp), valor = num(r, ci.valor);
        if (!empresa || !valor) continue;
        itens.push({ codigo: txt(r, ci.cod) || null, empresa, carteira: txt(r, ci.cart) || null, dia: dia(r[ci.dia]), banco: banco(txt(r, ci.banco)), ativo: !norm(r[ci.sit]).startsWith("INATIV"), regime: txt(r, ci.reg) || null, grupo: txt(r, ci.grupo) || null, setor: txt(r, ci.setor) || null, valor: r6(valor), inicio: ci.ini >= 0 ? mesDe(r[ci.ini], c.h.base.ano) : null, fim: ci.fim >= 0 ? mesDe(r[ci.fim], c.h.base.ano) : null, valores_base: lerBase(r, mesesE, valor, c), origem: "import", ...dadosLancamentoBackup(r, cab, c) });
      }
      const k = (i: { codigo?: string | null; empresa: string }) => `${norm(i.codigo)}|${norm(i.empresa)}`;
      const total = itens.reduce((s, i) => s + Number(i.valor ?? 0), 0);
      return {
        resumo: `${itens.length} contratos · ${formatarBRL(total)}/mês`, avisos: [],
        ...amostra(["Código", "Empresa", "Carteira", "Dia", "Banco", "Ativo", "Valor"], itens.map((i) => [i.codigo, i.empresa, i.carteira, i.dia, i.banco, i.ativo ? "Sim" : "Não", i.valor])),
        aplicar: async () => { await substituirImportados("entradas", itens, c.entradas.filter((e) => e.origem !== "import").map((e) => ({ id: e.id, chave: k(e) })), k); return `${itens.length} entradas`; },
      };
    },
  },
  {
    id: "saidas", titulo: "Saídas", aba: "SAIDAS", aliases: ["DESPESAS"], chaves: ["DESCRI"], contagem: "saídas",
    colunas: [["DESCRIÇÃO", "Nome da despesa (obrigatório)"], ["CATEGORIA", "Categoria (\"Físico (2016)\"/\"Virtual (2024)\" vira ASSINATURAS)"], ["PGTO", "Forma de pagamento"], ["BANCO", "Banco"], ["VCTO", "Dia do vencimento"], ["DESTINO", "ESCRITÓRIO, PESSOAL/CASA ou vazio"], ["Um mês por coluna", "10/2026, OUT/26, OUTUBRO ou OUTUBRO 2026 — valor do mês"]],
    exportar: (c) => {
      const ks = new Set<string>();
      for (const s of c.saidas) { Object.keys((s.valores_mes ?? {}) as object).forEach((k) => ks.add(k)); if (s.ri) ks.add(s.ri); if (s.rf) ks.add(s.rf); }
      let meses = [...ks].sort();
      if (meses.length) {
        const todos: string[] = []; let [a, m] = meses[0]!.split("-").map(Number) as [number, number];
        const fim = meses[meses.length - 1]!;
        while (chaveMes(a, m) <= fim) { todos.push(chaveMes(a, m)); m++; if (m > 12) { m = 1; a++; } }
        meses = todos;
      } else meses = c.h.meses.slice(0, 12).map((x) => chaveMes(x.ano, x.mes));
      return [
        ["DESCRIÇÃO", "CATEGORIA", "PGTO", "BANCO", "VCTO", "DESTINO", ...meses.map(mmaaaa)],
        ...c.saidas.map((s) => [s.descricao, s.categoria ?? "", s.pgto ?? "", s.banco ?? "", s.dia ?? "", destinoTxt(s.destino), ...meses.map((k) => valorSaida(s, k) || "")]),
      ];
    },
    ler: (rows, c) => {
      const h = acharCabecalho(rows, ["DESCRI"]);
      const bruto = rows[h] ?? [], cab = bruto.map(norm);
      const ci = { desc: col(cab, "DESCRI"), cat: col(cab, "CATEGORIA"), pgto: col(cab, "PGTO", "PAGAMENTO"), banco: col(cab, "BANCO"), vcto: col(cab, "VCTO", "VENC"), dest: col(cab, "DESTINO") };
      const fixas = new Set(Object.values(ci));
      const meses: { idx: number; chave: string }[] = [];
      let ano = c.h.base.ano, ant = 0;
      bruto.forEach((v, idx) => {
        if (fixas.has(idx)) return;
        const m = lerMes(v); if (!m) return;
        if (m.ano != null) ano = m.ano; else if (ant && m.mes < ant) ano++;
        ant = m.mes; meses.push({ idx, chave: chaveMes(ano, m.mes) });
      });
      if (!meses.length) throw new Error("Não achei as colunas de mês (ex.: OUTUBRO, OUT/26, 10/2026).");
      const ri = meses[0]!.chave, rf = meses[meses.length - 1]!.chave;
      const antigos = new Map(c.saidas.filter((s) => s.destino).map((s) => [norm(s.descricao), s.destino]));
      const itens: TablesInsert<"saidas">[] = [];
      for (const r of rows.slice(h + 1)) {
        const descricao = txt(r, ci.desc); if (!descricao) continue;
        const valores_mes: Record<string, number> = {};
        for (const m of meses) { const n = paraNumero(r[m.idx]); if (n) valores_mes[m.chave] = r6(n); }
        let categoria = txt(r, ci.cat) || null, pgto = txt(r, ci.pgto) || null;
        if (categoria && /^(FISICO|VIRTUAL) ?\(\d{4}\)$/.test(norm(categoria))) { pgto = `CARTÃO ${categoria}`; categoria = "Assinaturas"; }
        const destino = destinoDe(txt(r, ci.dest)) ?? antigos.get(norm(descricao)) ?? null;
        itens.push({ descricao, categoria, pgto, banco: banco(txt(r, ci.banco)), dia: dia(r[ci.vcto]), destino, valores_mes, valor_fixo: null, ri, rf, origem: "import", ...dadosLancamentoBackup(r, cab, c) });
      }
      const k = (i: { descricao: string }) => norm(i.descricao);
      const sem = itens.filter((i) => !i.destino).length;
      return {
        resumo: `${itens.length} despesas · ${mmaaaa(ri)} a ${mmaaaa(rf)}`, avisos: sem ? [`${sem} saídas sem destino — contam como escritório até você revisar.`] : [],
        ...amostra(["Descrição", "Categoria", "Pgto", "Banco", "Dia", "Destino", `Valor ${mmaaaa(ri)}`], itens.map((i) => [i.descricao, i.categoria, i.pgto, i.banco, i.dia, destinoTxt(i.destino ?? null), (i.valores_mes as Record<string, number>)[ri] ?? ""])),
        aplicar: async () => { await substituirImportados("saidas", itens, c.saidas.filter((s) => s.origem !== "import").map((s) => ({ id: s.id, chave: k(s) })), k); return `${itens.length} saídas`; },
      };
    },
  },
  {
    id: "pessoais", titulo: "Entradas pessoais", aba: "PESSOAIS", aliases: ["ENTRADAS PESSOAIS"], chaves: ["ORIGEM", "VALOR"], contagem: "entradas pessoais",
    colunas: [["ORIGEM", "De onde vem (obrigatório)"], ["DIA", "Dia do recebimento"], ["BANCO", "Banco"], ["VALOR", "Valor mensal (obrigatório)"], ["INICIO", "Primeiro mês mm/aaaa"], ["FIM", "Último mês mm/aaaa (vazio = contínua)"], ["Meses-base", "Uma coluna por mês do ano da base zero; vazio = VALOR. Os anos seguintes partem de dezembro com o índice"]],
    exportar: (c) => [["ORIGEM", "DIA", "BANCO", "VALOR", "INICIO", "FIM", ...chavesBase(c).map(mmaaaa)], ...c.pessoais.map((p) => [p.descricao, p.dia ?? "", p.banco ?? "", Number(p.valor), mmaaaa(p.inicio), mmaaaa(p.fim), ...chavesBase(c).map((k) => valorBase(p.valores_base, Number(p.valor), k))])],
    ler: (rows, c) => {
      const h = acharCabecalho(rows, ["ORIGEM", "VALOR"]);
      const bruto = rows[h] ?? [], cab = bruto.map(norm);
      const ci = { ori: col(cab, "ORIGEM"), dia: col(cab, "DIA"), banco: col(cab, "BANCO"), ini: col(cab, "INICIO"), fim: col(cab, "FIM"), valor: col(cab, "VALOR") };
      const mesesP = colunasMes(bruto, Object.values(ci), c.h.base.ano);
      const itens: TablesInsert<"entradas_pessoais">[] = [];
      for (const r of rows.slice(h + 1)) {
        const descricao = txt(r, ci.ori), valor = num(r, ci.valor);
        if (!descricao || !valor) continue;
        itens.push({ descricao, dia: dia(r[ci.dia]), banco: banco(txt(r, ci.banco)), inicio: ci.ini >= 0 ? mesDe(r[ci.ini], c.h.base.ano) : null, fim: ci.fim >= 0 ? mesDe(r[ci.fim], c.h.base.ano) : null, valor: r6(valor), valores_base: lerBase(r, mesesP, valor, c), origem: "import", ...dadosLancamentoBackup(r, cab, c) });
      }
      const k = (i: { descricao: string }) => norm(i.descricao);
      const total = itens.reduce((s, i) => s + Number(i.valor ?? 0), 0);
      return {
        resumo: `${itens.length} entradas pessoais · ${formatarBRL(total)}/mês`, avisos: [],
        ...amostra(["Origem", "Dia", "Banco", "Valor", "Início", "Fim"], itens.map((i) => [i.descricao, i.dia, i.banco, i.valor, mmaaaa(i.inicio), mmaaaa(i.fim)])),
        aplicar: async () => { await substituirImportados("entradas_pessoais", itens, c.pessoais.filter((p) => p.origem !== "import").map((p) => ({ id: p.id, chave: k(p) })), k); return `${itens.length} entradas pessoais`; },
      };
    },
  },
  {
    id: "saldos", titulo: "Saldos bancários", aba: "SALDOS", chaves: ["BANCO", "SALDO"], contagem: "saldos",
    colunas: [["BANCO", "Nome do banco (obrigatório)"], ["SALDO", "Saldo conferido (obrigatório)"], ["DATA", "Dia da conferência (só referência; grava como agora)"]],
    exportar: (c) => [["BANCO", "SALDO", "DATA"], ...c.saldos.map((s) => [s.banco, Number(s.saldo), dataBR(s.atualizado_em)])],
    ler: (rows) => {
      const h = acharCabecalho(rows, ["BANCO", "SALDO"]);
      const cab = (rows[h] ?? []).map(norm);
      const ci = { banco: col(cab, "BANCO"), saldo: col(cab, "SALDO") };
      const agora = new Date().toISOString();
      const itens: TablesInsert<"saldos">[] = [];
      for (const r of rows.slice(h + 1)) {
        const b = txt(r, ci.banco), saldo = num(r, ci.saldo);
        if (!b || saldo == null) continue;
        itens.push({ banco: normalizarBanco(b), saldo, atualizado_em: agora, origem: "import" });
      }
      return {
        resumo: `${itens.length} bancos · ${formatarBRL(itens.reduce((s, i) => s + Number(i.saldo), 0))}`, avisos: [],
        ...amostra(["Banco", "Saldo"], itens.map((i) => [i.banco, i.saldo])),
        aplicar: async () => { if (itens.length) { const { error } = await supabase.from("saldos").upsert(itens, { onConflict: "user_id,banco" }); if (error) throw error; } return `${itens.length} saldos`; },
      };
    },
  },
  {
    id: "baixas", titulo: "Baixas", aba: "BAIXAS", chaves: ["TIPO", "MES"], contagem: "baixas",
    colunas: [["TIPO", "RECEBER ou PAGAR"], ["MES", "Mês da conta mm/aaaa"], ["IDENTIFICACAO", "Receber: código, empresa, entrada pessoal ou grupo. Pagar: descrição da saída"], ["VALOR", "Valor baixado (vazio = previsto)"], ["DATA", "Dia do pagamento dd/mm/aaaa (vazio = hoje)"]],
    exportar: (c) => {
      const ent = new Map(c.entradas.map((e) => [e.id, e])), pes = new Map(c.pessoais.map((p) => [p.id, p])), sai = new Map(c.saidas.map((s) => [s.id, s]));
      const linhas: unknown[][] = [];
      for (const b of [...c.baixas].sort((a, z) => a.mes.localeCompare(z.mes))) {
        const id = b.tipo === "entrada" ? (ent.get(b.item_id)?.codigo || ent.get(b.item_id)?.empresa) : b.tipo === "pessoal" ? pes.get(b.item_id)?.descricao : sai.get(b.item_id)?.descricao;
        if (!id) continue;
        linhas.push([b.tipo === "saida" ? "PAGAR" : "RECEBER", mmaaaa(b.mes), id, Number(b.valor), dataBR(b.baixado_em)]);
      }
      return [["TIPO", "MES", "IDENTIFICACAO", "VALOR", "DATA"], ...linhas];
    },
    ler: (rows, c) => {
      const h = acharCabecalho(rows, ["TIPO", "MES"]);
      const cab = (rows[h] ?? []).map(norm);
      const ci = { tipo: col(cab, "TIPO"), mes: col(cab, "MES"), id: col(cab, "IDENTIFICA", "DESCRI", "EMPRESA", "NOME"), valor: col(cab, "VALOR"), data: col(cab, "DATA") };
      const { cfg, h: hz } = c;
      const previstoE = (e: Entrada, k: string) => { const [a, m] = k.split("-").map(Number) as [number, number]; return valorEntrada(e, k) * fator({ ano: a, mes: m }, hz, cfg.reajuste_mes, regraDo(cfg, e.id, chaveCatEntrada(e), "E"), e.origem); };
      const previstoP = (p: EntradaPessoal, k: string) => { const [a, m] = k.split("-").map(Number) as [number, number]; const v = valorEntradaPessoal(p, k); return v * fator({ ano: a, mes: m }, hz, cfg.reajuste_mes, regraDo(cfg, p.id, CHAVE_CAT_PESSOAL, "E"), p.origem); };
      const previstoS = (s: Saida, k: string) => { const [a, m] = k.split("-").map(Number) as [number, number]; return valorSaida(s, k) * fator({ ano: a, mes: m }, hz, cfg.reajuste_mes, regraDo(cfg, s.id, chaveCatSaida(s), "S"), s.origem); };
      const gk = (g: string | null) => norm(g).replace(/\s/g, "");
      const itens = new Map<string, TablesInsert<"baixas">>();
      const nao: string[] = []; const vis: unknown[][] = [];
      const add = (tipo: "entrada" | "pessoal" | "saida", id: string, bco: string | null, mes: string, valor: number, em: string, nome: string, how: string) => {
        itens.set(`${tipo}|${id}|${mes}`, { tipo, item_id: id, mes, valor: r2(valor), banco: bco ? normalizarBanco(bco) : null, baixado_em: em, origem: "import" });
        vis.push([tipo === "saida" ? "PAGAR" : "RECEBER", mmaaaa(mes), nome, r2(valor), how]);
      };
      for (const r of rows.slice(h + 1)) {
        const ident = txt(r, ci.id), n = norm(ident), mes = mesDe(r[ci.mes], hz.base.ano);
        if (!ident || !mes) continue;
        const valor = num(r, ci.valor), em = (ci.data >= 0 && dataISO(r[ci.data])) || new Date().toISOString();
        if (norm(r[ci.tipo]).startsWith("PAG")) {
          const s = c.saidas.find((x) => norm(x.descricao) === n) ?? c.saidas.find((x) => norm(x.descricao).includes(n));
          if (!s) { nao.push(`PAGAR ${ident}`); continue; }
          add("saida", s.id, s.banco, mes, valor ?? previstoS(s, mes), em, s.descricao, norm(s.descricao) === n ? "descrição" : "contém o texto");
          continue;
        }
        const e = c.entradas.find((x) => x.codigo && norm(x.codigo) === n) ?? c.entradas.find((x) => norm(x.empresa) === n);
        if (e) { add("entrada", e.id, e.banco, mes, valor ?? previstoE(e, mes), em, e.empresa, e.codigo && norm(e.codigo) === n ? "código" : "empresa"); continue; }
        const p = c.pessoais.find((x) => norm(x.descricao) === n);
        if (p) { add("pessoal", p.id, p.banco, mes, valor ?? previstoP(p, mes), em, p.descricao, "entrada pessoal"); continue; }
        const grupo = c.entradas.filter((x) => x.grupo && gk(x.grupo) === gk(ident)).map((x) => ({ x, prev: previstoE(x, mes) })).filter((g) => g.prev > 0);
        if (grupo.length) {
          const tot = grupo.reduce((s, g) => s + g.prev, 0);
          for (const g of grupo) add("entrada", g.x.id, g.x.banco, mes, valor == null ? g.prev : valor * g.prev / tot, em, g.x.empresa, `grupo ${ident}`);
          continue;
        }
        const e2 = c.entradas.find((x) => norm(x.empresa).includes(n));
        if (e2) { add("entrada", e2.id, e2.banco, mes, valor ?? previstoE(e2, mes), em, e2.empresa, "contém o texto"); continue; }
        const p2 = c.pessoais.find((x) => norm(x.descricao).includes(n));
        if (p2) { add("pessoal", p2.id, p2.banco, mes, valor ?? previstoP(p2, mes), em, p2.descricao, "contém o texto"); continue; }
        nao.push(`RECEBER ${ident}`);
      }
      const lista = [...itens.values()];
      return {
        resumo: `${lista.length} baixas reconhecidas${nao.length ? ` · ${nao.length} não encontradas` : ""}`,
        avisos: nao.length ? [`Não encontradas (${nao.length}): ${nao.slice(0, 30).join(", ")}${nao.length > 30 ? "…" : ""}`] : [],
        ...amostra(["Tipo", "Mês", "Conta", "Valor", "Achada por"], vis),
        aplicar: async () => {
          for (let i = 0; i < lista.length; i += 500) { const { error } = await supabase.from("baixas").upsert(lista.slice(i, i + 500), { onConflict: "user_id,tipo,item_id,mes" }); if (error) throw error; }
          return `${lista.length} baixas`;
        },
      };
    },
  },
  {
    id: "reajustes", titulo: "Reajustes das entradas", aba: "REAJUSTES", chaves: ["GRUPO", "NOME"], contagem: "reajustes",
    colunas: [["Configuração (no topo)", "Mês do reajuste, índice padrão e premissas das entradas"], ["GRUPO", "ENTRADAS ou ENTRADAS PESSOAIS"], ["CATEGORIA", "Carteira do cadastro ou ENTRADAS PESSOAIS"], ["NOME", "Empresa ou entrada pessoal já cadastrada"], ["REAJUSTAR", "SIM ou NÃO"], ["ÍNDICE ANUAL %", "Percentual ao ano (5 = 5%)"]],
    exportar: (c) => exportarReajustes(c, true),
    ler: (rows, c) => lerReajustes(rows, c, true),
    exportarBackup: (c) => exportarReajustes(c, false),
    lerBackup: (rows, c) => lerReajustes(rows, c, false),
  },
  {
    id: "dre", titulo: "Classificação da DRE", aba: "DRE", aliases: ["CLASSIFICACAO"], chaves: ["CATEGORIA", "LINHA"], contagem: "classificações",
    colunas: [["CATEGORIA", "Categoria das saídas do escritório"], ["LINHA", GRUPOS_DRE.map((g) => g.rotulo).join(" / ")]],
    exportar: (c) => {
      const cats = [...new Set(c.saidas.filter((s) => destinoSaida(s) === "ESCRITORIO").map((s) => s.categoria?.trim() || "Sem categoria"))].sort();
      const rot = (g: GrupoDRE) => GRUPOS_DRE.find((x) => x.id === g)!.rotulo;
      return [["CATEGORIA", "LINHA"], ...cats.map((cat) => [cat, rot(grupoDRE(c.cfg, cat))])];
    },
    ler: (rows, c) => {
      const h = acharCabecalho(rows, ["CATEGORIA", "LINHA"]);
      const cab = (rows[h] ?? []).map(norm);
      const ic = col(cab, "CATEGORIA"), il = col(cab, "LINHA");
      const mapa = { ...((c.cfg.dre_map ?? {}) as Record<string, GrupoDRE>) };
      const nao: string[] = []; const vis: unknown[][] = [];
      for (const r of rows.slice(h + 1)) {
        const cat = txt(r, ic); if (!cat) continue;
        const g = acharLinhaDRE(r[il]);
        if (!g) { nao.push(cat); continue; }
        if (g === grupoPadraoDRE(cat)) delete mapa[chaveCatDRE(cat)]; else mapa[chaveCatDRE(cat)] = g;
        vis.push([cat, GRUPOS_DRE.find((x) => x.id === g)!.rotulo]);
      }
      return {
        resumo: `${vis.length} categorias classificadas`, avisos: nao.length ? [`Linha não reconhecida em: ${nao.join(", ")}`] : [],
        ...amostra(["Categoria", "Linha da DRE"], vis),
        aplicar: async () => { await salvarConfig({ dre_map: mapa as NonNullable<Json> }); return `${vis.length} classificações`; },
      };
    },
  },
  {
    id: "investimentos", titulo: "Investimentos", aba: "INVESTIMENTOS", chaves: ["NOME"], contagem: "investimentos",
    colunas: [["NOME", "Nome (obrigatório)"], ["TIPO", "Aplicação, Consórcio, Previdência, Imóvel…"], ["INSTITUICAO", "Onde está"], ["DESTINO", "ESCRITÓRIO ou PESSOAL"], ["SALDO", "Saldo na base zero"], ["TAXA % A.M.", "Rendimento % ao mês (0,9 = 0,9%)"], ["APORTE", "Aporte fixo por mês"], ["VINCULO SAIDA", "Descrição da saída que é o aporte (substitui o valor fixo)"]],
    exportar: (c) => {
      const sd = new Map(c.saidas.map((s) => [s.id, s.descricao]));
      return [["NOME", "TIPO", "INSTITUICAO", "DESTINO", "SALDO", "TAXA % A.M.", "APORTE", "VINCULO SAIDA"],
        ...c.investimentos.map((i) => [i.nome, i.tipo, i.instituicao ?? "", destinoTxt(i.destino), Number(i.saldo_inicial), Number(i.taxa), i.saida_id ? "" : Number(i.aporte_fixo), i.saida_id ? sd.get(i.saida_id) ?? "" : ""])];
    },
    ler: (rows, c) => {
      const h = acharCabecalho(rows, ["NOME"]);
      const cab = (rows[h] ?? []).map(norm);
      const ci = { nome: col(cab, "NOME"), tipo: col(cab, "TIPO"), inst: col(cab, "INSTITUI"), dest: col(cab, "DESTINO"), saldo: col(cab, "SALDO"), taxa: col(cab, "TAXA"), aporte: col(cab, "APORTE"), vinc: col(cab, "VINCULO") };
      const porNome = new Map(c.saidas.map((s) => [norm(s.descricao), s.id]));
      const itens: TablesInsert<"investimentos">[] = []; const nao: string[] = [];
      for (const r of rows.slice(h + 1)) {
        const nome = txt(r, ci.nome); if (!nome) continue;
        const v = txt(r, ci.vinc); let saida_id: string | null = null;
        if (v) { saida_id = porNome.get(norm(v)) ?? null; if (!saida_id) nao.push(v); }
        itens.push({ nome, tipo: txt(r, ci.tipo) || tipoInvestimentoSugerido(nome), instituicao: txt(r, ci.inst) || null, destino: destinoDe(txt(r, ci.dest)), saldo_inicial: num(r, ci.saldo) ?? 0, taxa: num(r, ci.taxa) ?? 0, aporte_fixo: num(r, ci.aporte) ?? 0, saida_id, origem: "import" });
      }
      return {
        resumo: `${itens.length} investimentos · ${formatarBRL(itens.reduce((s, i) => s + Number(i.saldo_inicial ?? 0), 0))} na base zero`,
        avisos: nao.length ? [`Saída vinculada não encontrada: ${nao.join(", ")}`] : [],
        ...amostra(["Nome", "Tipo", "Instituição", "Destino", "Saldo", "Taxa", "Aporte"], itens.map((i) => [i.nome, i.tipo, i.instituicao, destinoTxt(i.destino ?? null), i.saldo_inicial, i.taxa, i.saida_id ? "saída vinculada" : i.aporte_fixo])),
        aplicar: async () => { await substituirLista("investimentos", itens); return `${itens.length} investimentos`; },
      };
    },
  },
  {
    id: "bens", titulo: "Bens", aba: "BENS", chaves: ["NOME"], contagem: "bens",
    colunas: [["NOME", "Nome (obrigatório)"], ["TIPO", "Imóvel, Veículo…"], ["DESTINO", "ESCRITÓRIO ou PESSOAL"], ["VALOR", "Valor do bem"]],
    exportar: (c) => [["NOME", "TIPO", "DESTINO", "VALOR"], ...c.bens.map((b) => [b.nome, b.tipo ?? "", destinoTxt(b.destino), Number(b.valor)])],
    ler: (rows) => {
      const h = acharCabecalho(rows, ["NOME"]);
      const cab = (rows[h] ?? []).map(norm);
      const ci = { nome: col(cab, "NOME"), tipo: col(cab, "TIPO"), dest: col(cab, "DESTINO"), valor: col(cab, "VALOR") };
      const itens: TablesInsert<"bens">[] = [];
      for (const r of rows.slice(h + 1)) {
        const nome = txt(r, ci.nome); if (!nome) continue;
        itens.push({ nome, tipo: txt(r, ci.tipo) || null, destino: destinoDe(txt(r, ci.dest)), valor: num(r, ci.valor) ?? 0, origem: "import" });
      }
      return {
        resumo: `${itens.length} bens · ${formatarBRL(itens.reduce((s, i) => s + Number(i.valor ?? 0), 0))}`, avisos: [],
        ...amostra(["Nome", "Tipo", "Destino", "Valor"], itens.map((i) => [i.nome, i.tipo, destinoTxt(i.destino ?? null), i.valor])),
        aplicar: async () => { await substituirLista("bens", itens); return `${itens.length} bens`; },
      };
    },
  },
  {
    id: "dividas", titulo: "Dívidas", aba: "DIVIDAS", chaves: ["NOME"], contagem: "dívidas",
    colunas: [["NOME", "Nome (obrigatório)"], ["TIPO", "Empréstimo, Financiamento…"], ["DESTINO", "ESCRITÓRIO ou PESSOAL"], ["SALDO DEVEDOR", "Saldo na base zero"], ["TAXA % A.M.", "Juros % ao mês"], ["PARCELA", "Parcela fixa por mês"], ["VINCULO SAIDA", "Descrição da saída que é a parcela (substitui a parcela fixa)"], ["CREDOR", "Banco/credor (opcional)"]],
    exportar: (c) => {
      const sd = new Map(c.saidas.map((s) => [s.id, s.descricao]));
      return [["NOME", "TIPO", "DESTINO", "SALDO DEVEDOR", "TAXA % A.M.", "PARCELA", "VINCULO SAIDA", "CREDOR"],
        ...c.dividas.map((d) => [d.nome, d.tipo ?? "", destinoTxt(d.destino), Number(d.saldo), Number(d.juros), d.saida_id ? "" : Number(d.parcela_fixa), d.saida_id ? sd.get(d.saida_id) ?? "" : "", d.credor ?? ""])];
    },
    ler: (rows, c) => {
      const h = acharCabecalho(rows, ["NOME"]);
      const cab = (rows[h] ?? []).map(norm);
      const ci = { nome: col(cab, "NOME"), tipo: col(cab, "TIPO"), dest: col(cab, "DESTINO"), saldo: col(cab, "SALDO"), taxa: col(cab, "TAXA", "JUROS"), parc: col(cab, "PARCELA"), vinc: col(cab, "VINCULO"), cred: col(cab, "CREDOR") };
      const porNome = new Map(c.saidas.map((s) => [norm(s.descricao), s.id]));
      const itens: TablesInsert<"dividas">[] = []; const nao: string[] = [];
      for (const r of rows.slice(h + 1)) {
        const nome = txt(r, ci.nome); if (!nome) continue;
        const v = txt(r, ci.vinc); let saida_id: string | null = null;
        if (v) { saida_id = porNome.get(norm(v)) ?? null; if (!saida_id) nao.push(v); }
        itens.push({ nome, tipo: txt(r, ci.tipo) || null, destino: destinoDe(txt(r, ci.dest)), saldo: num(r, ci.saldo) ?? 0, juros: num(r, ci.taxa) ?? 0, parcela_fixa: num(r, ci.parc) ?? 0, saida_id, credor: txt(r, ci.cred) || null, origem: "import" });
      }
      return {
        resumo: `${itens.length} dívidas · ${formatarBRL(itens.reduce((s, i) => s + Number(i.saldo ?? 0), 0))} de saldo devedor`,
        avisos: nao.length ? [`Saída vinculada não encontrada: ${nao.join(", ")}`] : [],
        ...amostra(["Nome", "Tipo", "Destino", "Saldo devedor", "Taxa", "Parcela"], itens.map((i) => [i.nome, i.tipo, destinoTxt(i.destino ?? null), i.saldo, i.juros, i.saida_id ? "saída vinculada" : i.parcela_fixa])),
        aplicar: async () => { await substituirLista("dividas", itens); return `${itens.length} dívidas`; },
      };
    },
  },
  {
    id: "carteira", titulo: "Carteira pessoal", aba: "CARTEIRA", chaves: ["ATIVO"], contagem: "ativos",
    colunas: [["ATIVO", "Nome do ativo (obrigatório)"], ["CLASSE", "RENDA FIXA ou RENDA VARIÁVEL"], ["SUBCATEGORIA", "CDB, LCI, LCA, Tesouro, Ações, FII, Cripto…"], ["INSTITUICAO", "Banco/corretora"], ["QUANTIDADE", "Quantidade"], ["UNIDADE", "cotas, ações, BTC…"], ["VALOR INVESTIDO", "Total aplicado"], ["VALOR ATUAL", "Valor de mercado hoje"], ["DATA APLICACAO", "dd/mm/aaaa (opcional)"]],
    exportar: (c) => [["ATIVO", "CLASSE", "SUBCATEGORIA", "INSTITUICAO", "QUANTIDADE", "UNIDADE", "VALOR INVESTIDO", "VALOR ATUAL", "DATA APLICACAO"],
      ...c.carteira.map((a) => [a.nome, a.classe.toUpperCase(), a.subcategoria, a.instituicao ?? "", Number(a.quantidade), a.unidade ?? "", Number(a.valor_investido), Number(a.valor_atual), a.data_aplicacao ? dataBR(a.data_aplicacao + "T12:00:00") : ""])],
    ler: (rows) => {
      const h = acharCabecalho(rows, ["ATIVO"]);
      const cab = (rows[h] ?? []).map(norm);
      const ci = { nome: col(cab, "ATIVO"), cls: col(cab, "CLASSE"), sub: col(cab, "SUBCAT"), inst: col(cab, "INSTITUI", "CORRETORA"), qtd: col(cab, "QUANT"), un: col(cab, "UNIDADE"), inv: col(cab, "INVESTIDO"), at: col(cab, "ATUAL"), dt: col(cab, "DATA") };
      const itens: TablesInsert<"carteira">[] = [];
      for (const r of rows.slice(h + 1)) {
        const nome = txt(r, ci.nome); if (!nome) continue;
        const dt = ci.dt >= 0 ? dataISO(r[ci.dt]) : null;
        itens.push({ nome, classe: ((c) => norm(c).includes("VARI") ? "Renda variável" : !c || norm(c).includes("FIXA") ? "Renda fixa" : c)(txt(r, ci.cls)), subcategoria: txt(r, ci.sub) || "Outro", instituicao: txt(r, ci.inst) || null, quantidade: num(r, ci.qtd) ?? 0, unidade: txt(r, ci.un) || null, valor_investido: num(r, ci.inv) ?? 0, valor_atual: num(r, ci.at) ?? 0, data_aplicacao: dt ? dt.slice(0, 10) : null, origem: "import" });
      }
      return {
        resumo: `${itens.length} ativos · ${formatarBRL(itens.reduce((s, i) => s + Number(i.valor_atual ?? 0), 0))} atual`, avisos: [],
        ...amostra(["Ativo", "Classe", "Subcategoria", "Qtd", "Investido", "Atual"], itens.map((i) => [i.nome, i.classe, i.subcategoria, i.quantidade, i.valor_investido, i.valor_atual])),
        aplicar: async () => { await substituirLista("carteira", itens); return `${itens.length} ativos`; },
      };
    },
  },
  {
    id: "provisoes", titulo: "Provisões e serviços variáveis", aba: "PROVISOES", chaves: ["PROCESSO", "VALOR"], contagem: "provisões",
    colunas: [["TIPO", "OUTRA, PERICIAL ou SOCIETARIO (obrigatório; o imposto de renda tem planilha própria)"], ["DESCRICAO", "Descrição da provisão, cliente ou empresa (obrigatório)"], ["PROCESSO", "Tipo de processo dos atos societários: Abertura, Alteração Contratual, Baixa…"], ["MES", "Mês do serviço ou primeiro mês da provisão (mm/aaaa)"], ["FIM", "Último mês, só para OUTRA (vazio = sem fim)"], ["VALOR", "Valor do serviço, ou valor por mês da provisão (em OUTRA: positivo = entrada, negativo = saída)"], ["VALOR TERCEIRISTA", "Valor pago ao terceirista (PERICIAL e SOCIETARIO)"], ["COMISSIONADO", "Nome livre da pessoa, inclusive de fora da equipe"]],
    exportar: (c) => [["TIPO", "DESCRICAO", "PROCESSO", "MES", "FIM", "VALOR", "VALOR TERCEIRISTA", "COMISSIONADO"],
      ...c.provisoes.filter((p) => TIPOS_PROV.includes(p.tipo)).map((p) => [p.tipo === "outra" ? "OUTRA" : p.tipo.toUpperCase(), p.descricao, p.tipo === "outra" ? "" : p.processo ?? "", mmaaaa(p.inicio), p.tipo === "outra" ? mmaaaa(p.fim) : "", Number(p.valor), Number(p.valor_terceiro) || "", p.comissionado ?? ""])],
    ler: (rows, c) => {
      const h = acharCabecalho(rows, ["PROCESSO", "VALOR"]);
      const cab = (rows[h] ?? []).map(norm);
      const ci = { tipo: col(cab, "TIPO"), desc: col(cab, "DESCRI", "CLIENTE", "EMPRESA"), proc: col(cab, "PROCESSO"), mes: cab.indexOf("MES"), fim: col(cab, "FIM"), valor: cab.indexOf("VALOR"), terc: col(cab, "TERCEIR"), com: col(cab, "COMISSIONADO", "RESPONS"), pct: col(cab, "COMISSAO") };
      const itens: TablesInsert<"provisoes">[] = [], avisos: string[] = [];
      for (const r of rows.slice(h + 1)) {
        const descricao = txt(r, ci.desc); if (!descricao) continue;
        const t = norm(txt(r, ci.tipo));
        const tipo = t.includes("PERIC") ? "pericial" : t.includes("SOCIET") ? "societario" : t.includes("OUTR") ? "outra" : null;
        if (!tipo) { avisos.push(`"${descricao}": TIPO não reconhecido (use OUTRA, PERICIAL ou SOCIETARIO).`); continue; }
        const inicio = mesDe(r[ci.mes], c.h.y0);
        if (tipo !== "outra" && !inicio) { avisos.push(`"${descricao}": informe o MÊS (mm/aaaa).`); continue; }
        const valor = num(r, ci.valor) ?? 0;
        const processo = tipo === "outra" ? (valor > 0 ? "positiva" : "negativa") : txt(r, ci.proc) || null;
        itens.push({ tipo, descricao, processo, inicio, fim: tipo === "outra" ? (ci.fim >= 0 ? mesDe(r[ci.fim], c.h.y0) : null) : inicio, valor, valor_terceiro: num(r, ci.terc) ?? 0, comissionado: txt(r, ci.com) || null, percentual: num(r, ci.pct), origem: "import" });
      }
      return {
        resumo: `${itens.length} provisões e serviços · ${formatarBRL(itens.reduce((s, i) => s + Number(i.valor ?? 0), 0))}`, avisos,
        ...amostra(["Tipo", "Descrição", "Processo", "Mês", "Valor", "Terceirista", "Comissionado", "%"], itens.map((i) => [i.tipo.toUpperCase(), i.descricao, i.processo ?? "", mmaaaa(i.inicio), i.valor, i.valor_terceiro, i.comissionado ?? "", i.percentual ?? ""])),
        aplicar: async () => {
          const del = await supabase.from("provisoes").delete().eq("origem", "import").in("tipo", TIPOS_PROV);
          if (del.error) throw del.error;
          if (itens.length) { const { error } = await supabase.from("provisoes").insert(itens); if (error) throw error; }
          return `${itens.length} provisões`;
        },
      };
    },
  },
  {
    id: "irpf", titulo: "Imposto de renda PF", aba: "IRPF", chaves: ["NOME", "VALOR"], contagem: "clientes",
    colunas: [["NOME", "Nome do cliente (obrigatório)"], ["VALOR", "Honorário da declaração; texto como BONIFICADO ou NÃO FEZ fica sem valor"], ["RESPONSAVEL", "Somente funcionário do escritório já cadastrado nas saídas"], ["VALOR COMISSAO", "Calculado pelo sistema (não é lido)"], ["COMISSAO", "% de comissão (vazio = % do membro da equipe)"], ["MES", "Mês da declaração, mm/aaaa (vazio = abril do primeiro ano)"]],
    exportar: (c) => [["NOME", "VALOR", "RESPONSAVEL", "VALOR COMISSAO", "COMISSAO", "MES"],
      ...c.provisoes.filter((p) => p.tipo === "irpf").map((p) => [p.descricao, !Number(p.valor) && p.processo ? p.processo.toUpperCase() : Number(p.valor), p.comissionado ?? "", r2(custoServico(p, c.provisoes)) || "", p.percentual == null ? "" : Number(p.percentual), mmaaaa(p.inicio)])],
    ler: (rows, c) => {
      const h = acharCabecalho(rows, ["NOME", "VALOR"]);
      const cab = (rows[h] ?? []).map(norm);
      const ci = { nome: col(cab, "NOME", "CLIENTE"), valor: cab.indexOf("VALOR"), resp: col(cab, "RESPONS"), pct: cab.findIndex((x) => x.includes("COMISSAO") && !x.includes("VALOR")), mes: cab.indexOf("MES") };
      const padrao = chaveMes(c.h.y0, 4);
      const itens: TablesInsert<"provisoes">[] = [];
      const funcionarios = funcionariosEscritorio(c.saidas), foraDosFuncionarios = new Set<string>();
      let semValor = 0;
      for (const r of rows.slice(h + 1)) {
        const descricao = txt(r, ci.nome); if (!descricao) continue;
        const bruto = ci.valor >= 0 ? r[ci.valor] : null, valor = paraNumero(bruto);
        if (valor == null) semValor++;
        const pct = num(r, ci.pct);
        const mes = ci.mes >= 0 ? mesDe(r[ci.mes], c.h.y0) : null;
        const nomeResp = txt(r, ci.resp);
        let comissionado: string | null = null;
        if (nomeResp) {
          comissionado = c.restaurandoBackup ? tituloCaso(nomeResp) : funcionarioPeloNome(nomeResp, funcionarios);
          if (!comissionado) foraDosFuncionarios.add(nomeResp);
        }
        itens.push({ tipo: "irpf", descricao: tituloCaso(descricao), processo: valor == null && bruto != null && String(bruto).trim() ? tituloCaso(String(bruto)) : null, inicio: mes ?? padrao, fim: mes ?? padrao, valor: valor ?? 0, comissionado, percentual: pct == null ? null : pct > 0 && pct <= 1 ? r6(pct * 100) : pct, origem: "import" });
      }
      return {
        resumo: `${itens.length} clientes · ${formatarBRL(itens.reduce((s, i) => s + Number(i.valor ?? 0), 0))}`,
        avisos: [
          ...(semValor ? [`${semValor} clientes sem valor (bonificados, não fez ou em branco) entram com valor zero.`] : []),
          ...(ci.mes < 0 ? [`A planilha não tem coluna MÊS: as declarações entram em ${mmaaaa(padrao)}. O mês pode ser trocado na tela.`] : []),
          ...(foraDosFuncionarios.size ? [`${foraDosFuncionarios.size} responsável(is) não são funcionários do escritório e ficaram sem responsável: ${[...foraDosFuncionarios].slice(0, 10).join(", ")}${foraDosFuncionarios.size > 10 ? "…" : ""}`] : []),
        ],
        ...amostra(["Cliente", "Valor", "Situação", "Responsável", "% comissão", "Mês"], itens.map((i) => [i.descricao, i.valor, i.processo ?? "", i.comissionado ?? "", i.percentual ?? "", mmaaaa(i.inicio)])),
        aplicar: async () => {
          const del = await supabase.from("provisoes").delete().eq("origem", "import").eq("tipo", "irpf");
          if (del.error) throw del.error;
          for (let i = 0; i < itens.length; i += 500) { const { error } = await supabase.from("provisoes").insert(itens.slice(i, i + 500)); if (error) throw error; }
          return `${itens.length} clientes de IRPF`;
        },
      };
    },
  },
  {
    id: "provisoes_mensais", titulo: "Ajustes mensais das provisões", aba: "PROVISOES_MENSAIS", chaves: ["TIPO", "DESCRICAO", "MES"], contagem: "ajustes mensais",
    colunas: [["TIPO", "PESSOAL ou OUTRA"], ["DESCRICAO", "Nome cadastrado do colaborador ou da provisão"], ["MES", "Mês a ajustar, mm/aaaa, a partir do primeiro ano após a base"], ["FERIAS", "Valor de férias + 1/3 somente neste mês; vazio = padrão/automático"], ["DECIMO", "Valor de 13º somente neste mês; vazio = padrão/automático"], ["FGTS", "Multa FGTS somente neste mês; vazio = padrão/automático"], ["VALOR", "OUTRA: positivo = entrada, negativo = saída; zero zera o mês; vazio = padrão"]],
    exportar: (c) => {
      const nomes = [...new Set(c.saidas.filter(ehColaborador).map((x) => x.descricao))];
      const itens = [...nomes.map((nome) => ({ tipo: "pessoal", descricao: nome, p: c.provisoes.find((p) => p.tipo === "pessoal" && mesmoNome(p.descricao, nome)) })), ...c.provisoes.filter((p) => p.tipo === "outra").map((p) => ({ tipo: p.tipo, descricao: p.descricao, p }))];
      return [["TIPO", "DESCRICAO", "MES", "FERIAS", "DECIMO", "FGTS", "VALOR"], ...itens.flatMap((i) => mesesOperacionais(c.h).map((m) => {
        const k = chaveMes(m.ano, m.mes), a = ajustesMensais(i.p)[k];
        return [i.tipo.toUpperCase(), i.descricao, mmaaaa(k), a?.ferias ?? "", a?.decimo ?? "", a?.fgts ?? "", a?.valor ?? ""];
      }))];
    },
    ler: (rows, c) => {
      const h = acharCabecalho(rows, ["TIPO", "DESCRICAO", "MES"]), cab = (rows[h] ?? []).map(norm);
      const ci = { tipo: cab.indexOf("TIPO"), descricao: cab.indexOf("DESCRICAO"), mes: cab.indexOf("MES") };
      const meses = new Set(mesesOperacionais(c.h).map((m) => chaveMes(m.ano, m.mes)));
      const patches = new Map<string, TablesInsert<"provisoes">>(), avisos: string[] = [], previa: unknown[][] = [];
      for (const r of rows.slice(h + 1)) {
        const descricao = txt(r, ci.descricao); if (!descricao) continue;
        const tipo = norm(txt(r, ci.tipo)) === "PESSOAL" ? "pessoal" : norm(txt(r, ci.tipo)) === "OUTRA" ? "outra" : null;
        const mes = mesDe(r[ci.mes], c.h.y0);
        if (!tipo || !mes || !meses.has(mes)) { avisos.push(`${descricao}: tipo ou mês inválido.`); continue; }
        const p = c.provisoes.find((p) => p.tipo === tipo && mesmoNome(p.descricao, descricao));
        const colaborador = c.saidas.find((s) => ehColaborador(s) && mesmoNome(s.descricao, descricao));
        if (!p && (tipo === "outra" || !colaborador)) { avisos.push(`${descricao}: não encontrado no cadastro.`); continue; }
        const chave = `${tipo}|${norm(descricao)}`;
        const { id: _id, ...regra } = colaborador ? regraColaborador(colaborador, c.provisoes) : { id: null };
        const patch = patches.get(chave) ?? { ...(p ? { id: p.id } : regra), tipo, descricao: p?.descricao ?? colaborador?.descricao ?? descricao, valores_mensais: p?.valores_mensais ?? {} };
        const campos = tipo === "pessoal" ? ["ferias", "decimo", "fgts"] as const : ["valor"] as const;
        let invalido = false;
        for (const campo of campos) {
          const idx = cab.indexOf(campo.toUpperCase()); if (idx < 0) continue;
          const bruto = txt(r, idx), n = num(r, idx);
          if (bruto && (n == null || tipo === "pessoal" && n < 0)) { avisos.push(`${descricao}: valor inválido em ${campo}, ${mmaaaa(mes)}.`); invalido = true; break; }
        }
        if (invalido) continue;
        for (const campo of campos) {
          const idx = cab.indexOf(campo.toUpperCase()); if (idx < 0) continue;
          patch.valores_mensais = ajustarMes({ valores_mensais: patch.valores_mensais ?? {} }, mes, campo, num(r, idx));
        }
        patches.set(chave, patch);
        previa.push([tipo.toUpperCase(), descricao, mmaaaa(mes), ...["FERIAS", "DECIMO", "FGTS", "VALOR"].map((x) => txt(r, cab.indexOf(x)))]);
      }
      return { resumo: `${previa.length} meses · ${patches.size} provisões`, avisos, ...amostra(["Tipo", "Descrição", "Mês", "Férias", "13º", "FGTS", "Valor"], previa), aplicar: async () => {
        for (const { id, ...patch } of patches.values()) {
          const resultado = id ? await supabase.from("provisoes").update(patch).eq("id", id) : await supabase.from("provisoes").insert(patch);
          if (resultado.error) throw resultado.error;
        }
        return `${previa.length} ajustes mensais`;
      } };
    },
  },
];

export const defDe = (t: TipoImp) => TIPOS.find((d) => d.id === t)!;

// ---------- contexto, abas e arquivos ----------
export async function carregarCtx(): Promise<Ctx> {
  const q = async <T,>(t: string) => { const { data, error } = await supabase.from(t as "bens").select("*"); if (error) throw error; return data as unknown as T[]; };
  const { data: cfg, error } = await supabase.from("config").select("*").maybeSingle();
  if (error) throw error;
  if (!cfg?.base_data) throw new Error("Defina a base zero antes de importar.");
  const [entradas, saidas, pessoais, saldos, baixas, investimentos, bens, dividas, carteira, provisoes] = await Promise.all([
    q<Entrada>("entradas"), q<Saida>("saidas"), q<EntradaPessoal>("entradas_pessoais"), q<Saldo>("saldos"), q<Baixa>("baixas"),
    q<Investimento>("investimentos"), q<Bem>("bens"), q<Divida>("dividas"), q<Tables<"carteira">>("carteira"), q<Tables<"provisoes">>("provisoes"),
  ]);
  return { cfg, h: calcularHorizonte(cfg.base_data, cfg.anos_projecao, cfg.incluir_restante), entradas, saidas, pessoais, saldos, baixas, investimentos, bens, dividas, carteira, provisoes };
}

const nomesAba = (d: Def) => [d.aba, ...(d.aliases ?? [])];
const abaExata = (wb: XLSX.WorkBook, d: Def) => wb.SheetNames.find((n) => nomesAba(d).includes(norm(n)));
const rowsDe = (wb: XLSX.WorkBook, nome: string) => XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nome]!, { header: 1, raw: true, defval: null });

/** Um tipo: usa a aba com o nome do tipo, senão a primeira aba (fora "COMO PREENCHER"). */
export async function lerArquivo(file: File, tipo: TipoImp, c: Ctx): Promise<Previa> {
  const wb = await lerPlanilha(file), d = defDe(tipo);
  const temCab = (n: string) => { try { acharCabecalho(rowsDe(wb, n), d.chaves); return true; } catch { return false; } };
  const livres = wb.SheetNames.filter((n) => !norm(n).startsWith("COMO PREENCHER"));
  const nome = abaExata(wb, d) ?? livres.find(temCab) ?? livres[0];
  if (!nome) throw new Error("A planilha não tem abas com dados.");
  return d.ler(rowsDe(wb, nome), c);
}

const ajudaAba = (d: Def): unknown[][] => [["COMO PREENCHER — " + d.titulo.toUpperCase()], [], ["COLUNA", "O QUE VAI"], ...d.colunas, [], ["O cabeçalho pode estar em qualquer uma das 30 primeiras linhas. Maiúsculas e acentos não importam."]];
const larguras = (ws: XLSX.WorkSheet, aoa: unknown[][]) => { ws["!cols"] = (aoa[0] ?? []).map((_, i) => ({ wch: Math.min(40, Math.max(10, ...aoa.slice(0, 200).map((r) => String(r[i] ?? "").length + 2))) })); return ws; };

export function baixarModeloTipo(tipo: TipoImp, c: Ctx) {
  const d = defDe(tipo), wb = XLSX.utils.book_new(), aoa = d.exportar(c);
  XLSX.utils.book_append_sheet(wb, larguras(XLSX.utils.aoa_to_sheet(aoa), aoa), d.aba);
  const aj = ajudaAba(d);
  XLSX.utils.book_append_sheet(wb, larguras(XLSX.utils.aoa_to_sheet(aj), aj.slice(2)), "COMO PREENCHER");
  XLSX.writeFile(wb, `modelo-${tipo}.xlsx`);
}

export function baixarBackup(c: Ctx) {
  const wb = XLSX.utils.book_new();
  for (const d of TIPOS) { const aoa = exportarDadosBackup(d, c); XLSX.utils.book_append_sheet(wb, larguras(XLSX.utils.aoa_to_sheet(aoa), aoa), d.aba); }
  const aj: unknown[][] = [["COMO PREENCHER — BACKUP COMPLETO"], ["Cada aba tem o nome de um tipo. Reimportar este arquivo em \"Importar backup completo\" restaura tudo."], []];
  for (const d of TIPOS) aj.push([`ABA ${d.aba}`], ...d.colunas, []);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aj), "COMO PREENCHER");
  XLSX.writeFile(wb, `backup-fluxo-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/** Abas reconhecidas pelo nome, na ordem certa (cadastros antes das baixas/reajustes). */
export async function abasDoBackup(file: File): Promise<{ wb: XLSX.WorkBook; tipos: Def[] }> {
  const wb = await lerPlanilha(file);
  const tipos = TIPOS.filter((d) => abaExata(wb, d));
  if (!tipos.length) throw new Error("Nenhuma aba reconhecida (ENTRADAS, SAIDAS, PESSOAIS, SALDOS, BAIXAS, REAJUSTES, DRE, INVESTIMENTOS, BENS, DIVIDAS, PROVISOES, IRPF).");
  return { wb, tipos };
}
export async function importarBackup(wb: XLSX.WorkBook, tipos: Def[]): Promise<string> {
  const feitos: string[] = [];
  for (const d of tipos) {
    const c = await carregarCtx();
    try { feitos.push(await (d.lerBackup ?? d.ler)(rowsDe(wb, abaExata(wb, d)!), { ...c, restaurandoBackup: true }).aplicar()); }
    catch (e) { throw new Error(`${feitos.length ? `Importado: ${feitos.join(", ")}. ` : ""}Parou na aba ${d.aba}: ${(e as Error).message}`); }
  }
  return `Importado: ${feitos.join(", ")}.`;
}
