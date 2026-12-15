/** Provisões: linhas calculadas (pessoal, outras, serviços variáveis) e os lançamentos que as levam à DRE. */
import type { Json, Tables, TablesInsert } from "@/integrations/supabase/types";
import { chaveCatEntrada, chaveCatSaida, chaveMes, destinoSaida, fator, regraDo, valorSaidaProjetado } from "./calc";
import type { Config } from "./config";
import type { Entrada, Saida } from "./dados";
import { mesesOperacionais, type Horizonte } from "./horizonte";

export type Provisao = Tables<"provisoes">;
export type TipoServico = "pericial" | "societario" | "irpf";
export const ORIGEM_PROVISAO = "provisao";
export const CAT_PESSOAL = "Provisões De Pessoal", CAT_OUTRAS = "Outras Provisões", CAT_SERVICOS = "Provisões De Serviços", CARTEIRA_SERVICOS = "Serviços Variáveis";
/** Por mês, sobre o custo do colaborador: férias + 1/3 = 1/12 × 4/3; 13º = 1/12; multa = 40% do FGTS de 8%. */
export const ALIQUOTAS = { ferias: 4 / 36, decimo: 1 / 12, fgts: 0.08 * 0.4 };
export const ROTULO_SERVICO: Record<TipoServico, string> = { pericial: "Cálculos Periciais", societario: "Atos Societários", irpf: "Declarações De IRPF" };

const nk = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toUpperCase();
export const mesmoNome = (a: string | null | undefined, b: string | null | undefined) => nk(a) === nk(b);
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** No IRPF, os comissionados são somente funcionários do escritório cadastrados nas saídas. */
export const ehFuncionarioEscritorio = (s: Saida) =>
  destinoSaida(s) === "ESCRITORIO" && s.origem !== ORIGEM_PROVISAO && nk(s.categoria).includes("FUNCIONARIO");

export function funcionariosEscritorio(saidas: Saida[]): string[] {
  const nomes = new Map<string, string>();
  for (const s of saidas.filter(ehFuncionarioEscritorio)) {
    const nome = s.descricao.trim();
    if (nome && !nomes.has(nk(nome))) nomes.set(nk(nome), nome);
  }
  return [...nomes.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/** Devolve o nome já cadastrado, inclusive quando a planilha trouxe outra caixa ou acentuação. */
export const funcionarioPeloNome = (nome: string, funcionarios: string[]) =>
  funcionarios.find((f) => mesmoNome(f, nome)) ?? null;

/** Custo de pessoal = saídas do escritório das categorias de funcionários, estagiários, sócios e terceiristas. */
export const ehColaborador = (s: Saida) =>
  destinoSaida(s) === "ESCRITORIO" && s.origem !== ORIGEM_PROVISAO && /FUNCIONARIO|ESTAGI|SOCIO|TERCEI?RISTA|FOLHA|SALARIO|PRO-?LABORE/.test(nk(s.categoria));
const geraPorPadrao = (s: Saida) => /FUNCIONARIO|FOLHA|SALARIO/.test(nk(s.categoria));

export type RegraColaborador = Pick<Provisao, "ferias" | "decimo" | "fgts" | "valor_ferias" | "valor_decimo" | "valor_fgts"> & { id: string | null };
/** Escolha gravada para o colaborador; sem escolha, só funcionários geram provisão. */
export function regraColaborador(s: Saida, provs: Provisao[]): RegraColaborador {
  const p = provs.find((x) => x.tipo === "pessoal" && mesmoNome(x.descricao, s.descricao));
  if (p) return { id: p.id, ferias: p.ferias, decimo: p.decimo, fgts: p.fgts, valor_ferias: p.valor_ferias, valor_decimo: p.valor_decimo, valor_fgts: p.valor_fgts };
  const g = geraPorPadrao(s);
  return { id: null, ferias: g, decimo: g, fgts: g, valor_ferias: null, valor_decimo: null, valor_fgts: null };
}

/** % de comissão do IRPF: o do cliente; vazio = o do membro da equipe. */
export function percentualIrpf(p: Provisao, provs: Provisao[]): number {
  if (p.percentual != null) return Number(p.percentual);
  const eq = provs.find((x) => x.tipo === "equipe" && mesmoNome(x.descricao, p.comissionado));
  return Number(eq?.percentual ?? 0);
}
/** Custo do serviço: comissão (IRPF) ou valor do terceirista (periciais e societários). */
export const custoServico = (p: Provisao, provs: Provisao[]) =>
  p.tipo === "irpf" ? (Number(p.valor) * percentualIrpf(p, provs)) / 100 : Number(p.valor_terceiro);
export const liquidoServico = (p: Provisao, provs: Provisao[]) => Number(p.valor) - custoServico(p, provs);
/** Em "outra" provisão: valor > 0 = entrada (positiva); valor < 0 = saída (negativa). */
export const outraEhPositiva = (p: Pick<Provisao, "valor" | "processo">) =>
  Number(p.valor) > 0 || (Number(p.valor) === 0 && p.processo === "positiva");

export type CampoMensal = "ferias" | "decimo" | "fgts" | "valor";
export type AjustesMensais = Record<string, Partial<Record<CampoMensal, number>>>;
export function ajustesMensais(p: Pick<Provisao, "valores_mensais"> | undefined): AjustesMensais {
  const bruto = p?.valores_mensais;
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return {};
  const resultado: AjustesMensais = {};
  for (const [mes, valores] of Object.entries(bruto)) {
    if (!/^\d{4}-\d{2}$/.test(mes) || !valores || typeof valores !== "object" || Array.isArray(valores)) continue;
    for (const campo of ["ferias", "decimo", "fgts", "valor"] as const) {
      const n = valores[campo];
      if (typeof n === "number" && Number.isFinite(n)) resultado[mes] = { ...resultado[mes], [campo]: n };
    }
  }
  return resultado;
}
export function ajustarMes(p: Pick<Provisao, "valores_mensais"> | undefined, mes: string, campo: CampoMensal, valor: number | null): NonNullable<Json> {
  const ajustes = ajustesMensais(p), linha = { ...ajustes[mes] };
  if (valor == null) delete linha[campo]; else linha[campo] = valor;
  if (Object.keys(linha).length) ajustes[mes] = linha; else delete ajustes[mes];
  return ajustes;
}
export function valorPessoalMes(p: Provisao | undefined, campo: "ferias" | "decimo" | "fgts", mes: string, custo: number): number {
  return ajustesMensais(p)[mes]?.[campo] ?? p?.[`valor_${campo}`] ?? custo * ALIQUOTAS[campo];
}

export type LinhaProvisao = { chave: string; lado: "E" | "S"; grupo: "pessoal" | "outras" | "servicos"; nome: string; categoria: string; valores: Record<string, number> };
export const ROTULO_PESSOAL = { ferias: "Férias + 1/3", decimo: "13º Salário", fgts: "Multa FGTS 40%" };
export const chaveNome = nk;
/** Um valor provisionado em um mês, com a provisão, a pessoa e o item (cliente, empresa ou descrição) que o geraram. */
export type MovimentoProvisao = Pick<LinhaProvisao, "lado" | "grupo" | "nome" | "categoria"> & { mes: string; valor: number; provisao: string; pessoa: string; item: string };

/** Todas as provisões mês a mês (só meses a partir de Y0), no maior detalhe; base da tela, do relatório e da DRE. */
export function movimentosProvisao(provs: Provisao[], saidas: Saida[], cfg: Config, h: Horizonte): MovimentoProvisao[] {
  const meses = mesesOperacionais(h), ops = new Set(meses.map(chaveMes)), movs: MovimentoProvisao[] = [];
  const soma = (m: MovimentoProvisao) => { if (m.valor) movs.push(m); };
  const colaboradores = new Map<string, Saida[]>();
  for (const s of saidas.filter(ehColaborador)) colaboradores.set(nk(s.descricao), [...(colaboradores.get(nk(s.descricao)) ?? []), s]);
  for (const grupo of colaboradores.values()) {
    const s = grupo[0];
    if (!s) continue;
    const r = regraColaborador(s, provs), p = provs.find((x) => x.id === r.id);
    for (const m of meses) {
      const custo = grupo.reduce((t, x) => t + valorSaidaProjetado(x, m, cfg, h), 0), k = chaveMes(m);
      for (const campo of ["ferias", "decimo", "fgts"] as const) {
        if (!r[campo]) continue;
        const valor = valorPessoalMes(p, campo, k, custo);
        if (!custo && ajustesMensais(p)[k]?.[campo] == null) continue;
        const provisao = ROTULO_PESSOAL[campo];
        soma({ lado: "S", grupo: "pessoal", nome: `${provisao} · ${s.descricao}`, categoria: CAT_PESSOAL, mes: k, valor, provisao, pessoa: s.descricao, item: s.descricao });
      }
    }
  }
  for (const p of provs) {
    if (p.tipo === "outra") {
      const ajustes = ajustesMensais(p);
      const nome = p.descricao || "Outra provisão";
      for (const k of ops) if ((!p.inicio || k >= p.inicio) && (!p.fim || k <= p.fim)) {
        const v = ajustes[k]?.valor ?? Number(p.valor);
        soma({ lado: v > 0 ? "E" : "S", grupo: "outras", nome, categoria: CAT_OUTRAS, mes: k, valor: Math.abs(v), provisao: CAT_OUTRAS, pessoa: "", item: nome });
      }
    } else if (p.tipo === "pericial" || p.tipo === "societario" || p.tipo === "irpf") {
      const k = p.inicio ?? "";
      if (!ops.has(k)) continue;
      const rot = ROTULO_SERVICO[p.tipo], pessoa = p.comissionado?.trim() ?? "", item = p.descricao.trim();
      soma({ lado: "E", grupo: "servicos", nome: rot, categoria: CARTEIRA_SERVICOS, mes: k, valor: Number(p.valor), provisao: rot, pessoa, item });
      soma({ lado: "S", grupo: "servicos", nome: p.tipo === "irpf" ? `Comissão IRPF · ${pessoa || "Sem responsável"}` : `Terceiristas · ${rot}`, categoria: CAT_SERVICOS, mes: k, valor: custoServico(p, provs), provisao: rot, pessoa, item });
    }
  }
  return movs;
}

/** As provisões somadas por linha da DRE, mês a mês. */
export function linhasProvisao(provs: Provisao[], saidas: Saida[], cfg: Config, h: Horizonte): LinhaProvisao[] {
  const mapa = new Map<string, LinhaProvisao>();
  for (const m of movimentosProvisao(provs, saidas, cfg, h)) {
    const chave = `${m.lado}|${nk(m.nome)}`;
    const l = mapa.get(chave) ?? { chave, lado: m.lado, grupo: m.grupo, nome: m.nome, categoria: m.categoria, valores: {} };
    l.valores[m.mes] = (l.valores[m.mes] ?? 0) + m.valor;
    mapa.set(chave, l);
  }
  return [...mapa.values()];
}

export type LancamentosDRE = {
  saidas: { id: string | null; v: TablesInsert<"saidas"> }[];
  entradas: { id: string | null; v: TablesInsert<"entradas"> }[];
  excluirSaidas: string[]; excluirEntradas: string[];
  status: "fora" | "emdia" | "desatualizado";
};
const iguais = (a: unknown, b: Record<string, number>) => {
  const x = (a ?? {}) as Record<string, number>;
  return [...new Set([...Object.keys(x), ...Object.keys(b)])].every((k) => Math.abs(Number(x[k] ?? 0) - Number(b[k] ?? 0)) < 1e-4);
};

/**
 * Lançamentos (saídas e entradas do escritório, origem "provisao") que fazem a DRE mostrar exatamente as provisões.
 * O valor gravado é dividido pelo reajuste do mês, porque a provisão já parte de valores reajustados.
 */
export function lancamentosDRE(linhas: LinhaProvisao[], cfg: Config, h: Horizonte, atuais: { saidas: Saida[]; entradas: Entrada[] }): LancamentosDRE {
  const meses = mesesOperacionais(h), final = meses.at(-1), ultimo = final ? chaveMes(final) : null;
  const sAt = atuais.saidas.filter((s) => s.origem === ORIGEM_PROVISAO), eAt = atuais.entradas.filter((e) => e.origem === ORIGEM_PROVISAO);
  const r: LancamentosDRE = { saidas: [], entradas: [], excluirSaidas: [], excluirEntradas: [], status: "fora" };
  const usadosS = new Set<string>(), usadosE = new Set<string>();
  let mudou = false;
  for (const l of linhas) {
    if (l.lado === "S") {
      const at = sAt.find((s) => mesmoNome(s.descricao, l.nome) && !usadosS.has(s.id));
      const regra = regraDo(cfg, at?.id ?? "", chaveCatSaida({ destino: "ESCRITORIO", categoria: l.categoria } as Saida), "S");
      const valores_mes = Object.fromEntries(meses.map((m) => [chaveMes(m), r6((l.valores[chaveMes(m)] ?? 0) / fator(m, h, cfg.reajuste_mes, regra))]));
      if (at) usadosS.add(at.id);
      if (!at || !iguais(at.valores_mes, valores_mes) || at.categoria !== l.categoria) mudou = true;
      r.saidas.push({ id: at?.id ?? null, v: { descricao: l.nome, categoria: l.categoria, destino: "ESCRITORIO", valores_mes, valor_fixo: null, ri: null, rf: null, origem: ORIGEM_PROVISAO } });
    } else {
      const at = eAt.find((e) => mesmoNome(e.empresa, l.nome) && !usadosE.has(e.id));
      const regra = regraDo(cfg, at?.id ?? "", chaveCatEntrada({ carteira: l.categoria } as Entrada), "E");
      const valores_base = Object.fromEntries(meses.map((m) => [chaveMes(m), r6((l.valores[chaveMes(m)] ?? 0) / fator(m, h, cfg.reajuste_mes, regra))]));
      if (at) usadosE.add(at.id);
      if (!at || !iguais(at.valores_base, valores_base)) mudou = true;
      r.entradas.push({ id: at?.id ?? null, v: { empresa: l.nome, carteira: l.categoria, ativo: true, valor: 0, valores_base, inicio: null, fim: ultimo, origem: ORIGEM_PROVISAO } });
    }
  }
  r.excluirSaidas = sAt.filter((s) => !usadosS.has(s.id)).map((s) => s.id);
  r.excluirEntradas = eAt.filter((e) => !usadosE.has(e.id)).map((e) => e.id);
  const lancado = sAt.length + eAt.length > 0;
  r.status = !lancado ? "fora" : mudou || r.excluirSaidas.length || r.excluirEntradas.length ? "desatualizado" : "emdia";
  return r;
}
