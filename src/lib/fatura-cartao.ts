import { tituloCaso } from "./format";
import type { TablesInsert } from "@/integrations/supabase/types";
import { sugerirCategoriaLocal } from "./categorias-cartao";
import { norm, paraNumero } from "./importacao";

export { CATEGORIAS_CARTAO_PADRAO, garantirCategoriasPadrao, agregarGastosPorCategoria, sugerirCategoriaLocal } from "./categorias-cartao";
export type { AgregadoCategoria } from "./categorias-cartao";

export type TipoFatura = "PONTUAL" | "PARCELA" | "ASSINATURA";
export type DestinoFatura = "ESCRITORIO" | "PESSOAL";

export type LancamentoFatura = {
  id: string;
  data: string;
  descricao: string;
  valor: number;
  tipo: TipoFatura;
  parcelaAtual: number | null;
  parcelasTotal: number | null;
  categoria: string;
  destino: DestinoFatura;
  incluir: boolean;
  /** Só na revisão: IA/heurística propôs categoria ainda não cadastrada. */
  categoriaNovaSugerida?: boolean;
};

export type ResultadoLeituraFatura = {
  itens: LancamentoFatura[];
  competencia: string | null;
  cartao: string | null;
  ignorados: number;
};

const ASSINATURAS = [
  "NETFLIX", "SPOTIFY", "PRIME VIDEO", "AMAZON PRIME", "DISNEY", "GLOBOPLAY", "YOUTUBE",
  "DEEZER", "APPLE.COM/BILL", "ICLOUD", "MICROSOFT 365", "GOOGLE ONE", "DROPBOX", "CANVA",
  "OPENAI", "CHATGPT", "ADOBE", "HBO", "PARAMOUNT", "TELECINE", "LINKEDIN", "MELI MAIS",
];
const IGNORAR = /^(PAGAMENTO|PGTO|SALDO|TOTAL|LIMITE|FATURA ANTERIOR|PAGAMENTO MINIMO|ENCARGOS|JUROS|IOF|CREDITO|ESTORNO|ANUIDADE DEVOLVIDA|ENTRADA DE|CONSUMOS|OLA|OLÁ|RESUMO|SAQUE|CET |INFORMACOES|INFORMAÇÕES|DETALHES|MOVIMENTACOES|MOVIMENTAÇÕES|PARCELE|PAGUE|OPCOES|OPÇÕES)/;
const DINHEIRO = String.raw`-?(?<![.\d])(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}(?!\d)`;
const MES_ABREV = "jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez";
const DATA = String.raw`\d{1,2}[\/.\-](?:(?:${MES_ABREV})|\d{1,2}(?:[\/.\-]\d{2,4})?)`;
const RE_LANCAMENTO = new RegExp(
  String.raw`(${DATA})(?:\s+\d{1,2}:\d{2})?\s+(\S*(?:[A-Za-zÀ-ÿ].*?))\s+((?:-)?(?:R\$\s*)?${DINHEIRO})\s*(?:-)?(?:\s*(?:CR|DB|C|D))?`,
  "gi",
);
const RE_DINHEIRO_G = new RegExp(DINHEIRO, "g");
const MESES: Record<string, string> = {
  JAN: "01", JANEIRO: "01", FEV: "02", FEVEREIRO: "02", MAR: "03", MARCO: "03", ABR: "04", ABRIL: "04",
  MAI: "05", MAIO: "05", JUN: "06", JUNHO: "06", JUL: "07", JULHO: "07", AGO: "08", AGOSTO: "08",
  SET: "09", SETEMBRO: "09", OUT: "10", OUTUBRO: "10", NOV: "11", NOVEMBRO: "11", DEZ: "12", DEZEMBRO: "12",
};
const CARTOES = [
  "SICREDI", "SANTANDER", "NUBANK", "ITAU", "ITAÚ", "BRADESCO", "BB", "BANCO DO BRASIL",
  "CAIXA", "INTER", "C6", "SICOOB", "BANRISUL", "PORTOSSEG", "PORTO", "PORTO SEGURO", "SAFRA", "XP",
];

function valorDoTexto(s: string): number | null {
  const limpo = s.replace(/R\$/g, "").trim();
  const negativo = limpo.startsWith("-") || limpo.endsWith("-") || /\bCR\b/i.test(limpo);
  const n = paraNumero(limpo.replace(/^-|-$/g, "").replace(/\s*(CR|DB|C|D)$/i, ""));
  return n == null ? null : negativo ? -n : n;
}

/** Todos os valores monetários ,00 da linha (ignora cotação com 4+ casas). */
export function valoresMonetariosDaLinha(linha: string): number[] {
  const out: number[] = [];
  RE_DINHEIRO_G.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = RE_DINHEIRO_G.exec(linha))) {
    const v = valorDoTexto(m[0]!);
    if (v != null) out.push(v);
  }
  return out;
}

/**
 * Safra (e similares): colunas Moeda Origem | Valor Origem | US$ | Cotação | R$.
 * Quando há FX/múltiplos valores, o lançamento é sempre a última coluna em R$.
 */
export function valorLancamentoDaLinha(linha: string, valorCapturado: number): number {
  const vals = valoresMonetariosDaLinha(linha).map((v) => Math.abs(v)).filter((v) => v > 0);
  const fx = /\b(USD|US\$|BRL)\b/i.test(linha) || /COTACAO|COTAÇÃO/i.test(linha);
  if (fx && vals.length >= 2) return vals[vals.length - 1]!;
  if (vals.length >= 3) return vals[vals.length - 1]!;
  return Math.abs(valorCapturado);
}

export function parcelaDaDescricao(descricao: string): { atual: number; total: number } | null {
  const m = descricao.match(/(?:PARC(?:ELA)?\.?\s*)?(\d{1,3})\s*(?:\/|\s+DE\s+)(\d{1,3})(?!\d)/i)
    ?? descricao.match(/\((\d{1,3})\s*\/\s*(\d{1,3})\)/);
  if (!m) return null;
  const atual = Number(m[1]), total = Number(m[2]);
  return atual >= 1 && total > 1 && atual <= total && total <= 360 ? { atual, total } : null;
}

function tipoDaDescricao(descricao: string): TipoFatura {
  if (parcelaDaDescricao(descricao)) return "PARCELA";
  const n = norm(descricao);
  return ASSINATURAS.some((a) => n.includes(norm(a))) ? "ASSINATURA" : "PONTUAL";
}

function ignorarDescricao(descricao: string) {
  const n = norm(descricao);
  if (!n || IGNORAR.test(n)) return true;
  return /PAGAMENTO (RECEBIDO|EFETUADO|FATURA|DE FATURA)|PGTO FATURA|VALOR TOTAL|O VALOR TOTAL|O VALOR DA FATURA|TOTAL A PAGAR|TOTAL DA FATURA|RESUMO DA FATURA|DESPESAS\s*\/?\s*DEBITOS|DESPESAS DEBITOS|LANCAMENTOS NO CARTAO|TOTAL (GERAL|LANCAMENTOS|DESTA FATURA|DA FATURA)|VALOR DO DOCUMENTO|NOVAS LANCAMENTOS|SALDO CONVERTIDO|SALDO EM DOLAR|TOTAL LANCAMENTOS CARTAO|LIMITE (TOTAL|UTILIZADO|DISPONIVEL|DO CARTAO)|SAQUE TOTAL|SEU LIMITE|CONSUMOS DE|PAGAMENTO (TOTAL|MINIMO)|ESTA E A FATURA|ESTA É A FATURA|FATURA DO SEU CARTAO|MELHOR DIA|HISTORICO DE FATURAS|SUPERCREDITO/.test(n);
}

/** Descrição de compra real — descarta R$, intervalos "a 15/11" e blobs de cabeçalho. */
export function descricaoLancamentoValida(descricao: string): boolean {
  const d = descricao.replace(/\s+/g, " ").trim();
  if (d.length < 3) return false;
  if (/^R\$?$/i.test(d)) return false;
  if (/^a\s+\d{1,2}[\/.\-]/i.test(d)) return false;
  const letras = d.replace(/[^A-Za-zÀ-ÿ]/g, "");
  if (letras.length < 3) return false;
  // Página "1/3" + texto de capa colado: descrição enorme com "Total a Pagar"/"limite"
  if (d.length > 100 && /TOTAL A PAGAR|SEU LIMITE|LIMITE TOTAL|VENCIMENTO SEU LIMITE/i.test(d)) return false;
  return true;
}

/** Sicredi: 02/nov → 02/11. */
export function dataFatura(s: string): string {
  const m = s.trim().match(/^(\d{1,2})[\/.\-]([A-Za-zÀ-ÿ]{3,}|[0-9]{1,2})(?:[\/.\-](\d{2,4}))?$/i);
  if (!m) return s.replaceAll(".", "/").replaceAll("-", "/");
  const dia = m[1]!.padStart(2, "0");
  const mesBruto = m[2]!;
  const mes = /^\d+$/.test(mesBruto)
    ? mesBruto.padStart(2, "0")
    : (MESES[norm(mesBruto)] ?? MESES[norm(mesBruto).slice(0, 3)] ?? mesBruto);
  return m[3] ? `${dia}/${mes}/${m[3]}` : `${dia}/${mes}`;
}

/** Tira hora, cidade e Presencial/Online que a Sicredi cola na mesma linha da loja. */
export function limparDescricaoFatura(desc: string): string {
  let d = desc.replace(/\s+/g, " ").trim();
  const canal = d.match(/\b(Presencial|Online)\b/i);
  if (canal?.index != null) d = d.slice(canal.index + canal[0].length).trim();
  return d.replace(/^\d{1,2}:\d{2}\s+/, "").replace(/\s+/g, " ").trim();
}

/** PDF de fatura (Sicredi etc.) cola data+loja+valor. Separa essas colunas. */
export function soltarColunasFatura(s: string): string {
  return s
    .replace(/\s+/g, " ")
    .replace(/(\d{1,2}[\/.\-]\d{1,2}(?:[\/.\-]\d{2,4})?)(?=[A-Za-zÀ-ÿ])/g, "$1 ")
    .replace(/([A-Za-zÀ-ÿ])(?=(?:R\$\s*)?-?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2})/g, "$1 ")
    .replace(/((?:\d{1,3}\.)*\d+,\d{2})(?=\d{1,2}[\/.\-]\d{1,2})/g, "$1 ")
    .trim();
}

function temDinheiro(linha: string) {
  return new RegExp(DINHEIRO).test(linha);
}

function cabeTransacaoSemValor(linha: string) {
  return new RegExp(String.raw`^${DATA}(?:\s+\d{1,2}:\d{2})?\b`, "i").test(linha.trim()) && !temDinheiro(linha);
}

/** Não cola vencimento/resumo (Porto: "08/11/2026" + "O valor total é" + "R$ 8.346,35"). */
function naoJuntarCom(proxima: string) {
  const n = norm(proxima);
  return /^(O VALOR TOTAL|O VALOR DA FATURA|CONFIRA|PAGAMENTO MINIMO|LIMITE|RESUMO|DESPESAS|SALDO|LANCAMENTOS|DETALHAMENTO|DATA ESTABELECIMENTO|ESTA FATURA|EM CASO DE|CASO HAJA|PARCELAMENTO|TOTAL:|TOTAL A PAGAR|PAGUE|COPIE|ACESSE|ENCARGOS|CET |IOF|PREVISAO|REAL |OS ENCARGOS|SR\.|CASO QUEIRA|CONSUMOS|SAQUE|PAGAR O VALOR|OPCOES DE PAGAMENTO)/.test(n)
    || /^R\$\s*[\d.,]+$/.test(proxima.trim());
}

/** Junta data isolada (coluna da Sicredi) com a loja/valor da linha seguinte. */
export function juntarLinhasFatura(linhas: string[]): string[] {
  const out: string[] = [];
  for (const bruta of linhas) {
    const l = soltarColunasFatura(bruta);
    if (!l) continue;
    const prev = out[out.length - 1];
    if (prev && cabeTransacaoSemValor(prev) && !naoJuntarCom(l)) {
      out[out.length - 1] = soltarColunasFatura(`${prev} ${l}`);
    } else {
      out.push(l);
    }
  }
  return out;
}

export function lancamentoDeCampos(data: string, descricao: string, valor: number, id: string): LancamentoFatura | null {
  const desc = limparDescricaoFatura(descricao);
  if (!desc || !descricaoLancamentoValida(desc) || ignorarDescricao(desc)) return null;
  if (!(valor > 0)) return null;
  const tipo = tipoDaDescricao(desc), parcela = parcelaDaDescricao(desc);
  return {
    id, data: dataFatura(data), descricao: desc, valor, tipo,
    parcelaAtual: parcela?.atual ?? null, parcelasTotal: parcela?.total ?? null,
    categoria: sugerirCategoriaLocal(desc, tipo), destino: "PESSOAL", incluir: true,
  };
}

function chaveItem(i: LancamentoFatura) {
  return `${i.data}|${norm(i.descricao)}|${Math.round(i.valor * 100)}`;
}

/** Lê lançamentos mesmo com colunas coladas (Sicredi) ou várias compras na mesma linha. */
export function extrairLancamentosFatura(linhas: string[]): ResultadoLeituraFatura {
  const itens: LancamentoFatura[] = [];
  const vistos = new Set<string>();
  let ignorados = 0;
  const unidas = juntarLinhasFatura(linhas);
  for (const linha of unidas) {
    // Uma compra por linha com vários valores (Safra FX): usa o R$ final uma vez.
    const valsLinha = valoresMonetariosDaLinha(linha);
    const fxLinha = /\b(USD|US\$|BRL)\b/i.test(linha) || valsLinha.length >= 3;
    RE_LANCAMENTO.lastIndex = 0;
    let m: RegExpExecArray | null;
    let pegouFx = false;
    while ((m = RE_LANCAMENTO.exec(linha))) {
      const bruto = valorDoTexto(m[3]!);
      if (bruto == null) continue;
      if (bruto <= 0) { ignorados++; continue; }
      if (fxLinha) {
        if (pegouFx) continue;
        pegouFx = true;
      }
      const valor = valorLancamentoDaLinha(linha, bruto);
      if (!(valor > 0)) { ignorados++; continue; }
      // Descrição sem cauda de moeda/origem (USD 20,00 …).
      const descLimpa = m[2]!.replace(/\s+\b(USD|US\$|BRL)\b.*$/i, "").trim();
      const item = lancamentoDeCampos(m[1]!, descLimpa || m[2]!, valor, `fatura-${itens.length + 1}`);
      if (!item) continue;
      const k = chaveItem(item);
      if (vistos.has(k)) continue;
      vistos.add(k);
      itens.push(item);
    }
  }
  return {
    itens,
    competencia: inferirCompetenciaFatura(linhas),
    cartao: inferirNomeCartao(linhas),
    ignorados,
  };
}

export function inferirNomeCartao(linhas: string[]): string | null {
  const texto = norm(linhas.join(" "));
  for (const nome of CARTOES) {
    if (texto.includes(norm(nome))) return nome === "ITAÚ" ? "Itaú" : nome.charAt(0) + nome.slice(1).toLowerCase();
  }
  return null;
}

const RE_MES_NOME = /\b(JAN(?:EIRO)?|FEV(?:EREIRO)?|MAR(?:CO)?|ABR(?:IL)?|MAI(?:O)?|JUN(?:HO)?|JUL(?:HO)?|AGO(?:STO)?|SET(?:EMBRO)?|OUT(?:UBRO)?|NOV(?:EMBRO)?|DEZ(?:EMBRO)?)\b/;

/** Procura o vencimento da fatura e devolve mm/aaaa. */
export function inferirCompetenciaFatura(linhas: string[]): string | null {
  const texto = linhas.map((l) => soltarColunasFatura(l));
  const junta = norm(texto.join(" "));
  const anoDoc = junta.match(/\b(20\d{2})\b/)?.[1];
  for (const bruta of texto) {
    const linha = norm(bruta);
    if (/PROXIMA FATURA|FECHAMENTO DA/.test(linha)) continue;
    if (!/VENCIMENTO|VENCE EM|DATA DE VENC|COMPETENCIA|REFERENCIA|FATURA DE/.test(linha)) continue;
    const m = linha.match(/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/);
    if (m) return `${m[2]!.padStart(2, "0")}/${m[3]}`;
    const mesAno = linha.match(new RegExp(String.raw`${RE_MES_NOME.source}\s*\/?\s*(\d{4})\b`));
    if (mesAno) return `${MESES[mesAno[1]!]}/${mesAno[2]}`;
    const abrev = linha.match(/VENCIMENTO\s+\d{1,2}[\/.\-](JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)\b/);
    if (abrev && anoDoc) return `${MESES[abrev[1]!]}/${anoDoc}`;
  }
  const faturaMes = junta.match(/FATURA DE (JANEIRO|FEVEREIRO|MARCO|ABRIL|MAIO|JUNHO|JULHO|AGOSTO|SETEMBRO|OUTUBRO|NOVEMBRO|DEZEMBRO)/);
  if (faturaMes && anoDoc) return `${MESES[faturaMes[1]!]}/${anoDoc}`;
  for (const bruta of texto) {
    const linha = norm(bruta);
    if (/PROXIMA FATURA|FECHAMENTO DA/.test(linha)) continue;
    const m = linha.match(/\b\d{1,2}[\/.\-](\d{1,2})[\/.\-](\d{4})\b/);
    if (m) return `${m[1]!.padStart(2, "0")}/${m[2]}`;
  }
  return null;
}

export function mesFaturaValido(v: string): boolean {
  const m = v.trim().match(/^(0?[1-9]|1[0-2])\/(\d{4})$/);
  return !!m && Number(m[2]) >= 2000 && Number(m[2]) <= 2200;
}

export function chaveDaCompetencia(v: string): string {
  const m = v.trim().match(/^(0?[1-9]|1[0-2])\/(\d{4})$/);
  if (!m) throw new Error("Informe a competência no formato mm/aaaa.");
  return `${m[2]}-${m[1]!.padStart(2, "0")}`;
}

export function somarMeses(chave: string, quantidade: number): string {
  const [ano, mes] = chave.split("-").map(Number);
  const total = ano! * 12 + mes! - 1 + quantidade;
  return `${Math.floor(total / 12)}-${String(total % 12 + 1).padStart(2, "0")}`;
}

export function origemFatura(cartao: string, competencia: string): string {
  return `fatura:${norm(cartao).replace(/\s+/g, " ").slice(0, 60) || "CARTAO"}:${chaveDaCompetencia(competencia)}`;
}

/** Origem da saída consolidada nos demonstrativos (1 por cartão + área). */
export function origemFaturaConsol(cartaoId: string, destino: DestinoFatura): string {
  return `fatura-consol:${cartaoId}:${destino}`;
}

export function parseOrigemFaturaLegada(origem: string): { cartao: string; competencia: string } | null {
  if (!origem.startsWith("fatura:") || origem.startsWith("fatura-consol:")) return null;
  const resto = origem.slice("fatura:".length);
  const sep = resto.lastIndexOf(":");
  if (sep <= 0) return null;
  const cartao = resto.slice(0, sep).trim();
  const competenciaChave = resto.slice(sep + 1).trim();
  const m = competenciaChave.match(/^(\d{4})-(\d{2})$/);
  if (!cartao || !m) return null;
  return { cartao, competencia: `${m[2]}/${m[1]}` };
}

function somarValoresMes(destino: Record<string, number>, origem: Record<string, number>) {
  for (const [k, v] of Object.entries(origem)) {
    const n = Number(v);
    if (!Number.isFinite(n) || n === 0) continue;
    destino[k] = (destino[k] ?? 0) + n;
  }
}

export type ItemFaturaComCompetencia = LancamentoFatura & { competencia: string };

/** Totais de uma fatura (só itens incluídos com valor > 0). */
export type ResumoFatura = {
  total: number;
  porTipo: Record<TipoFatura, number>;
  porDestino: Record<DestinoFatura, number>;
  qtd: number;
};

export function resumoFaturaItens(
  itens: Array<{
    valor: number;
    tipo: string;
    destino: string;
    incluir?: boolean | null;
    categoria?: string | null;
  }>,
): ResumoFatura {
  const porTipo: Record<TipoFatura, number> = { PONTUAL: 0, PARCELA: 0, ASSINATURA: 0 };
  const porDestino: Record<DestinoFatura, number> = { ESCRITORIO: 0, PESSOAL: 0 };
  let total = 0;
  let qtd = 0;
  for (const i of itens) {
    if (i.incluir === false) continue;
    const valor = Number(i.valor);
    if (!Number.isFinite(valor) || valor <= 0) continue;
    const tipo: TipoFatura =
      i.tipo === "PARCELA" ? "PARCELA" : i.tipo === "ASSINATURA" ? "ASSINATURA" : "PONTUAL";
    const destino: DestinoFatura = i.destino === "ESCRITORIO" ? "ESCRITORIO" : "PESSOAL";
    porTipo[tipo] += valor;
    porDestino[destino] += valor;
    total += valor;
    qtd += 1;
  }
  return { total, porTipo, porDestino, qtd };
}

/** Categoria usada no “ajuste fatura” / projeção de gastos variáveis. */
export const CATEGORIA_PROJECAO = "Projeção";

export function ehAjusteProjecao(item: { tipo: string; categoria?: string | null; descricao?: string }) {
  if (item.tipo !== "ASSINATURA") return false;
  const cat = norm(item.categoria ?? "");
  const desc = norm(item.descricao ?? "");
  return cat === norm(CATEGORIA_PROJECAO) || desc.includes("ajuste fatura") || desc.includes("projecao de gastos");
}

/**
 * Linha manual que projeta para os próximos meses (mesma mecânica de assinatura).
 * Completa a fatura além de parcelas/assinaturas reais (ex.: mercado, combustível).
 */
export function criarLancamentoAjusteFatura(op?: {
  valor?: number;
  destino?: DestinoFatura;
  id?: string;
}): LancamentoFatura {
  return {
    id: op?.id ?? `ajuste-${Date.now()}`,
    data: "",
    descricao: "Ajuste fatura (projeção)",
    valor: Math.max(0, Number(op?.valor ?? 0) || 0),
    tipo: "ASSINATURA",
    parcelaAtual: null,
    parcelasTotal: null,
    categoria: CATEGORIA_PROJECAO,
    destino: op?.destino === "ESCRITORIO" ? "ESCRITORIO" : "PESSOAL",
    incluir: true,
  };
}

/** Média dos totais de faturas (base para sugestão; IA futura pode trocar a fonte). */
export function mediaTotaisFaturas(totais: number[]): number | null {
  const vals = totais.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (!vals.length) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

/**
 * Sugestão de ajuste: média alvo menos o que já se projeta (parcela + assinatura real).
 * Pontual e ajustes PROJEÇÃO existentes não entram no “já projetado”.
 * Sem IA: passe `mediaAlvo` via `mediaTotaisFaturas` das faturas confirmadas.
 */
export function sugerirAjusteFatura(op: {
  mediaAlvo: number | null;
  itens: Array<{
    valor: number;
    tipo: string;
    destino?: string;
    incluir?: boolean | null;
    categoria?: string | null;
    descricao?: string;
  }>;
}): number | null {
  if (op.mediaAlvo == null || !(op.mediaAlvo > 0)) return null;
  let parcela = 0;
  let assinaturaReal = 0;
  for (const i of op.itens) {
    if (i.incluir === false) continue;
    const valor = Number(i.valor);
    if (!Number.isFinite(valor) || valor <= 0) continue;
    if (i.tipo === "PARCELA") parcela += valor;
    else if (i.tipo === "ASSINATURA" && !ehAjusteProjecao(i)) assinaturaReal += valor;
  }
  const sugestao = op.mediaAlvo - parcela - assinaturaReal;
  if (!Number.isFinite(sugestao) || sugestao <= 0) return null;
  return Math.round(sugestao * 100) / 100;
}

function finalizarConsolidados(
  porDestino: Map<DestinoFatura, Record<string, number>>,
  op: { cartaoId: string; nome: string; dia: number | null },
): TablesInsert<"saidas">[] {
  const out: TablesInsert<"saidas">[] = [];
  for (const destino of ["ESCRITORIO", "PESSOAL"] as DestinoFatura[]) {
    const valores_mes = { ...(porDestino.get(destino) ?? {}) };
    const chaves = Object.keys(valores_mes).filter((k) => Number(valores_mes[k]) !== 0).sort();
    if (!chaves.length) continue;
    const ultima = chaves[chaves.length - 1]!;
    const rf = somarMeses(ultima, 1);
    valores_mes[rf] = 0;
    out.push({
      descricao: `CARTÃO ${op.nome.trim().toUpperCase()} · ${destino === "PESSOAL" ? "Pessoal" : "Escritório"}`,
      categoria: "Cartão",
      pgto: `CARTÃO ${op.nome.trim().toUpperCase()}`.trim(),
      banco: null,
      dia: op.dia,
      destino,
      origem: origemFaturaConsol(op.cartaoId, destino),
      valor_fixo: null,
      valores_mes,
      ri: chaves[0]!,
      rf,
    });
  }
  return out;
}

/**
 * Agrega lançamentos em no máximo 2 saídas (Escritório / Pessoal) com valores_mes.
 * Assinaturas são expandídas por `mesesAssinatura` meses (padrão 360) porque valor_fixo
 * não pode coexistir com valores_mes pontuais na mesma saída.
 * Cada item pode trazer a própria `competencia` (mm/aaaa); senão usa `op.competencia`.
 */
export function consolidarSaidasFatura(
  itens: Array<LancamentoFatura | ItemFaturaComCompetencia>,
  op: { cartaoId: string; nome: string; competencia: string; dia: number | null; mesesAssinatura?: number },
): TablesInsert<"saidas">[] {
  const mesesAssinatura = Math.max(1, Math.min(op.mesesAssinatura ?? 360, 600));
  const porDestino = new Map<DestinoFatura, Record<string, number>>();
  const porCompetencia = new Map<string, LancamentoFatura[]>();
  for (const bruto of itens) {
    if (!bruto.incluir || !bruto.descricao.trim() || !(bruto.valor > 0)) continue;
    const competencia = "competencia" in bruto && bruto.competencia
      ? bruto.competencia
      : op.competencia;
    const lista = porCompetencia.get(competencia) ?? [];
    lista.push(bruto);
    porCompetencia.set(competencia, lista);
  }
  for (const [competencia, lista] of porCompetencia) {
    const geradas = gerarSaidasFatura(lista, { cartao: op.nome, competencia, dia: op.dia });
    for (const g of geradas) {
      const destino = (g.item.destino === "ESCRITORIO" ? "ESCRITORIO" : "PESSOAL") as DestinoFatura;
      const valores = porDestino.get(destino) ?? {};
      const s = g.saida;
      if (s.valor_fixo != null) {
        const inicio = s.ri ?? chaveDaCompetencia(competencia);
        for (let i = 0; i < mesesAssinatura; i++) {
          const k = somarMeses(inicio, i);
          valores[k] = (valores[k] ?? 0) + Number(s.valor_fixo);
        }
      } else {
        somarValoresMes(valores, (s.valores_mes ?? {}) as Record<string, number>);
      }
      porDestino.set(destino, valores);
    }
  }
  return finalizarConsolidados(porDestino, op);
}

/** Remove itens duplicados de parcela/assinatura já controlados em faturas anteriores. */
export function filtrarItensNovos(
  itens: LancamentoFatura[],
  existentes: Array<{ descricao: string; pgto?: string | null; valor_fixo?: number | null; valores_mes?: unknown; tipo?: string }>,
  cartaoNome: string,
): { novos: LancamentoFatura[]; jaControlados: number } {
  const pgto = `CARTÃO ${cartaoNome.trim().toUpperCase()}`.trim();
  let jaControlados = 0;
  const novos = itens.filter((item) => {
    if (!item.incluir) return false;
    const proxy = {
      descricao: item.descricao,
      pgto,
      valor_fixo: item.tipo === "ASSINATURA" ? item.valor : null,
      valores_mes: item.tipo === "ASSINATURA" ? {} : { x: item.valor },
    };
    const duplicado = item.tipo === "PARCELA"
      ? existentes.some((s) => chaveParcelaFatura(s) === chaveParcelaFatura(proxy))
      : item.tipo === "ASSINATURA" && existentes.some((s) => chaveAssinaturaFatura(s) === chaveAssinaturaFatura(proxy));
    if (duplicado) { jaControlados++; return false; }
    return true;
  });
  return { novos, jaControlados };
}

/** Chave para não duplicar uma compra parcelada quando a fatura do mês seguinte chegar. */
export function chaveParcelaFatura(s: { descricao: string; pgto?: string | null; valor_fixo?: number | null; valores_mes?: unknown }) {
  const base = s.descricao.replace(/(?:PARC(?:ELA)?\.?\s*)?\d{1,3}\s*(?:\/|\s+DE\s+)\d{1,3}(?!\d)/ig, "").replace(/[\s\-–—()]+$/g, "");
  const vm = (s.valores_mes ?? {}) as Record<string, number>;
  const valor = Number(s.valor_fixo ?? Object.values(vm).find((v) => Number(v) > 0) ?? 0);
  const parcela = parcelaDaDescricao(s.descricao);
  return `${norm(s.pgto)}|${norm(base)}|${parcela?.total ?? ""}|${Math.round(valor * 100)}`;
}

export function chaveAssinaturaFatura(s: { descricao: string; pgto?: string | null }) {
  return `${norm(s.pgto)}|${norm(s.descricao)}`;
}

export type SaidaFaturaGerada = { item: LancamentoFatura; saida: TablesInsert<"saidas"> };

/**
 * Pontual: zera no mês seguinte. Parcela: zera depois da última. Assinatura: valor fixo contínuo.
 * O zero explícito impede que a regra de despesa contínua repita uma parcela já encerrada.
 */
export function gerarSaidasFatura(
  itens: LancamentoFatura[],
  op: { cartao: string; competencia: string; dia: number | null },
): SaidaFaturaGerada[] {
  const competencia = chaveDaCompetencia(op.competencia), origem = origemFatura(op.cartao, op.competencia);
  const pgto = `CARTÃO ${op.cartao.trim().toUpperCase()}`.trim();
  const out: SaidaFaturaGerada[] = [];
  for (const item of itens) {
    if (!item.incluir || !item.descricao.trim() || !(item.valor > 0)) continue;
    const base: TablesInsert<"saidas"> = {
      descricao: item.descricao.trim(), categoria: tituloCaso(item.categoria) || null,
      pgto, banco: null, dia: op.dia, destino: item.destino, origem,
    };
    if (item.tipo === "ASSINATURA") {
      out.push({ item, saida: { ...base, valor_fixo: item.valor, valores_mes: {}, ri: competencia, rf: null } });
      continue;
    }
    const valores_mes: Record<string, number> = { [competencia]: item.valor };
    let rf = somarMeses(competencia, 1);
    if (item.tipo === "PARCELA") {
      const atual = item.parcelaAtual ?? 1, total = item.parcelasTotal ?? 1;
      if (atual < 1 || total < 2 || atual > total) throw new Error(`Confira a parcela de ${item.descricao}.`);
      const restantes = total - atual;
      for (let i = 1; i <= restantes; i++) valores_mes[somarMeses(competencia, i)] = item.valor;
      rf = somarMeses(competencia, restantes + 1);
    }
    // Marca o fim com zero: valorSaida usa o valor de rf depois de rf.
    valores_mes[rf] = 0;
    out.push({ item, saida: { ...base, valor_fixo: null, valores_mes, ri: competencia, rf } });
  }
  return out;
}
