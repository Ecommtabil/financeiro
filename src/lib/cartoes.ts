import { tituloCaso } from "./format";
/**
 * Espelho visual Lovable: hooks de cartões com store em memória (sem Postgres/Supabase de cartões).
 * Produção real fica no GitLab financeiro-ecommtabil.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  chaveAssinaturaFatura,
  chaveDaCompetencia,
  chaveParcelaFatura,
  mesFaturaValido,
  type DestinoFatura,
  type ItemFaturaComCompetencia,
  type LancamentoFatura,
  type TipoFatura,
} from "./fatura-cartao";

export type Cartao = {
  id: string;
  nome: string;
  ativo: boolean;
  created_at?: string;
};

export type Fatura = {
  id: string;
  cartao_id: string;
  competencia: string;
  dia_vencimento: number | null;
  status: "rascunho" | "confirmada";
  arquivo_nome: string | null;
  created_at?: string;
  updated_at?: string;
};

export type FaturaItem = {
  id: string;
  fatura_id: string;
  data: string;
  descricao: string;
  valor: number;
  tipo: TipoFatura;
  parcela_atual: number | null;
  parcelas_total: number | null;
  categoria: string;
  destino: DestinoFatura;
  incluir: boolean;
  created_at?: string;
};

type Store = {
  cartoes: Cartao[];
  faturas: Fatura[];
  itens: FaturaItem[];
};

function uid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function seedStore(): Store {
  const cSafra: Cartao = { id: "cartao-safra", nome: "Safra final 1752", ativo: true };
  const cPorto: Cartao = { id: "cartao-porto", nome: "Porto final 139", ativo: true };
  const cMp: Cartao = { id: "cartao-mp", nome: "Mercado Pago", ativo: true };

  const fSafra: Fatura = {
    id: "fat-safra-11", cartao_id: cSafra.id, competencia: "2026-11",
    dia_vencimento: 17, status: "confirmada", arquivo_nome: "FATURA_SAFRA.pdf",
  };
  const fPorto: Fatura = {
    id: "fat-porto-11", cartao_id: cPorto.id, competencia: "2026-11",
    dia_vencimento: 8, status: "confirmada", arquivo_nome: "invoice.pdf",
  };
  const fMp: Fatura = {
    id: "fat-mp-11", cartao_id: cMp.id, competencia: "2026-11",
    dia_vencimento: 23, status: "confirmada", arquivo_nome: "mercado-pago.pdf",
  };

  const itens: FaturaItem[] = [
    { id: "i1", fatura_id: fSafra.id, data: "25/10", descricao: "OPENAI *CHATGPT SU OPENAI.COM", valor: 106.92, tipo: "ASSINATURA", parcela_atual: null, parcelas_total: null, categoria: "Assinaturas", destino: "PESSOAL", incluir: true },
    { id: "i2", fatura_id: fSafra.id, data: "30/10", descricao: "ANTHROPIC* CLAUDE", valor: 300.09, tipo: "PONTUAL", parcela_atual: null, parcelas_total: null, categoria: "Tecnologia", destino: "ESCRITORIO", incluir: true },
    { id: "i3", fatura_id: fSafra.id, data: "17/10", descricao: "LOVABLE LOVABLE.DE", valor: 114.78, tipo: "ASSINATURA", parcela_atual: null, parcelas_total: null, categoria: "Assinaturas", destino: "ESCRITORIO", incluir: true },
    { id: "i4", fatura_id: fSafra.id, data: "10/10", descricao: "AKAD SEGUROS PARC06/10", valor: 216.56, tipo: "PARCELA", parcela_atual: 6, parcelas_total: 10, categoria: "Seguros", destino: "PESSOAL", incluir: true },
    { id: "i5", fatura_id: fSafra.id, data: "05/10", descricao: "AZULGHWF2C PARC05/06", valor: 121, tipo: "PARCELA", parcela_atual: 5, parcelas_total: 6, categoria: "Transporte", destino: "PESSOAL", incluir: true },
    { id: "i6", fatura_id: fPorto.id, data: "10/09", descricao: "AMAZON BR 02/02", valor: 128.47, tipo: "PARCELA", parcela_atual: 2, parcelas_total: 2, categoria: "Tecnologia", destino: "PESSOAL", incluir: true },
    { id: "i7", fatura_id: fPorto.id, data: "10/10", descricao: "PORTO SEGURO CONSORCIO", valor: 1680.05, tipo: "PONTUAL", parcela_atual: null, parcelas_total: null, categoria: "Seguros", destino: "PESSOAL", incluir: true },
    { id: "i8", fatura_id: fPorto.id, data: "06/10", descricao: "ASA CEGN DA SILVA IDIO", valor: 916.67, tipo: "PONTUAL", parcela_atual: null, parcelas_total: null, categoria: "Educação", destino: "PESSOAL", incluir: true },
    { id: "i9", fatura_id: fPorto.id, data: "15/10", descricao: "TOKIO MARINE AUTO", valor: 365.63, tipo: "ASSINATURA", parcela_atual: null, parcelas_total: null, categoria: "Seguros", destino: "PESSOAL", incluir: true },
    { id: "i10", fatura_id: fMp.id, data: "09/09", descricao: "MERCADOLIVRE*MERCADOLIVRE Parcela 3 de 15", valor: 107.66, tipo: "PARCELA", parcela_atual: 3, parcelas_total: 15, categoria: "Tecnologia", destino: "PESSOAL", incluir: true },
    { id: "i11", fatura_id: fMp.id, data: "16/09", descricao: "MERCADOLIVRE*MERCADOLIVRE Parcela 2 de 15", valor: 349.26, tipo: "PARCELA", parcela_atual: 2, parcelas_total: 15, categoria: "Tecnologia", destino: "PESSOAL", incluir: true },
    { id: "i12", fatura_id: fMp.id, data: "30/10", descricao: "Amazon Music", valor: 25.9, tipo: "ASSINATURA", parcela_atual: null, parcelas_total: null, categoria: "Assinaturas", destino: "PESSOAL", incluir: true },
    { id: "i13", fatura_id: fMp.id, data: "25/03", descricao: "MP*4PRODUTOS Parcela 8 de 10", valor: 442.79, tipo: "PARCELA", parcela_atual: 8, parcelas_total: 10, categoria: "Outros", destino: "PESSOAL", incluir: true },
    { id: "i14", fatura_id: fMp.id, data: "15/10", descricao: "MP*CHUBBSEGUROSBRASILSA", valor: 5.99, tipo: "ASSINATURA", parcela_atual: null, parcelas_total: null, categoria: "Seguros", destino: "PESSOAL", incluir: true },
  ];

  return {
    cartoes: [cSafra, cPorto, cMp],
    faturas: [fSafra, fPorto, fMp],
    itens,
  };
}

const store: Store = seedStore();

export function chaveParaCompetenciaUi(chave: string): string {
  const m = chave.match(/^(\d{4})-(\d{2})$/);
  if (!m) return chave;
  return `${m[2]}/${m[1]}`;
}

export function competenciaParaChave(v: string): string {
  if (/^\d{4}-\d{2}$/.test(v)) return v;
  return chaveDaCompetencia(v);
}

export function itemParaLancamento(i: FaturaItem): LancamentoFatura {
  return {
    id: i.id,
    data: i.data,
    descricao: i.descricao,
    valor: Number(i.valor),
    tipo: i.tipo,
    parcelaAtual: i.parcela_atual,
    parcelasTotal: i.parcelas_total,
    categoria: i.categoria,
    destino: i.destino,
    incluir: i.incluir,
  };
}

export function deduparItensCartao(
  linhas: Array<{ competencia: string; item: LancamentoFatura; pgto: string }>,
): ItemFaturaComCompetencia[] {
  const ordenadas = [...linhas].sort((a, b) => a.competencia.localeCompare(b.competencia));
  const vistosParc = new Set<string>();
  const vistosAssin = new Set<string>();
  const out: ItemFaturaComCompetencia[] = [];
  for (const { competencia, item, pgto } of ordenadas) {
    if (!item.incluir || !(item.valor > 0) || !item.descricao.trim()) continue;
    const proxy = {
      descricao: item.descricao,
      pgto,
      valor_fixo: item.tipo === "ASSINATURA" ? item.valor : null,
      valores_mes: item.tipo === "ASSINATURA" ? {} : { x: item.valor },
    };
    if (item.tipo === "PARCELA") {
      const k = chaveParcelaFatura(proxy);
      if (vistosParc.has(k)) continue;
      vistosParc.add(k);
    } else if (item.tipo === "ASSINATURA") {
      const k = chaveAssinaturaFatura(proxy);
      if (vistosAssin.has(k)) continue;
      vistosAssin.add(k);
    }
    out.push({ ...item, competencia: chaveParaCompetenciaUi(competencia) });
  }
  return out;
}

async function garantirCartao(nome: string): Promise<Cartao> {
  const limpo = nome.trim();
  if (!limpo) throw new Error("Informe um nome para o cartão.");
  const existente = store.cartoes.find((c) => c.nome.trim().toLowerCase() === limpo.toLowerCase());
  if (existente) {
    existente.ativo = true;
    return existente;
  }
  const novo: Cartao = { id: uid("cartao"), nome: limpo, ativo: true };
  store.cartoes.push(novo);
  return novo;
}

export type ConfirmarFaturaInput = {
  cartaoNome: string;
  competencia: string;
  dia: number | null;
  arquivoNome?: string | null;
  itens: LancamentoFatura[];
  faturaId?: string | null;
};

export async function salvarEConfirmarFatura(input: ConfirmarFaturaInput): Promise<{ faturaId: string; cartaoId: string; jaControlados: number }> {
  if (!input.itens.some((i) => i.incluir && i.valor > 0 && i.descricao.trim())) {
    throw new Error("Selecione ao menos um lançamento com valor maior que zero.");
  }
  if (!mesFaturaValido(input.competencia) && !/^\d{4}-\d{2}$/.test(input.competencia)) {
    throw new Error("Informe a competência no formato mm/aaaa.");
  }
  const competencia = competenciaParaChave(input.competencia);
  const cartao = await garantirCartao(input.cartaoNome);
  let faturaId = input.faturaId ?? store.faturas.find((f) => f.cartao_id === cartao.id && f.competencia === competencia)?.id ?? null;

  if (faturaId) {
    const f = store.faturas.find((x) => x.id === faturaId)!;
    f.dia_vencimento = input.dia;
    f.status = "confirmada";
    f.arquivo_nome = input.arquivoNome ?? null;
    store.itens = store.itens.filter((i) => i.fatura_id !== faturaId);
  } else {
    faturaId = uid("fat");
    store.faturas.push({
      id: faturaId,
      cartao_id: cartao.id,
      competencia,
      dia_vencimento: input.dia,
      status: "confirmada",
      arquivo_nome: input.arquivoNome ?? null,
    });
  }

  for (const i of input.itens) {
    store.itens.push({
      id: uid("item"),
      fatura_id: faturaId,
      data: i.data,
      descricao: i.descricao.trim(),
      valor: i.valor,
      tipo: i.tipo,
      parcela_atual: i.parcelaAtual,
      parcelas_total: i.parcelasTotal,
      categoria: tituloCaso(i.categoria) || "Outros",
      destino: i.destino,
      incluir: i.incluir,
    });
  }
  return { faturaId, cartaoId: cartao.id, jaControlados: 0 };
}

export async function excluirFatura(faturaId: string): Promise<void> {
  store.itens = store.itens.filter((i) => i.fatura_id !== faturaId);
  store.faturas = store.faturas.filter((f) => f.id !== faturaId);
}

export async function excluirCartao(cartaoId: string): Promise<void> {
  const fats = store.faturas.filter((f) => f.cartao_id === cartaoId).map((f) => f.id);
  store.itens = store.itens.filter((i) => !fats.includes(i.fatura_id));
  store.faturas = store.faturas.filter((f) => f.cartao_id !== cartaoId);
  store.cartoes = store.cartoes.filter((c) => c.id !== cartaoId);
}

export function useCartoes() {
  return useQuery({
    queryKey: ["cartoes"],
    queryFn: async () => store.cartoes.filter((c) => c.ativo).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
  });
}

export function useFaturas(cartaoId?: string | null) {
  return useQuery({
    queryKey: ["faturas", cartaoId ?? "todos"],
    queryFn: async () => {
      const lista = store.faturas.filter((f) => !cartaoId || f.cartao_id === cartaoId);
      return [...lista].sort((a, b) => b.competencia.localeCompare(a.competencia));
    },
  });
}

export function useFaturaItens(faturaId?: string | null) {
  return useQuery({
    queryKey: ["fatura_itens", faturaId],
    enabled: !!faturaId,
    queryFn: async () => store.itens.filter((i) => i.fatura_id === faturaId),
  });
}

export function useFaturaItensDeFaturas(faturaIds: string[]) {
  const chave = [...faturaIds].sort().join(",");
  return useQuery({
    queryKey: ["fatura_itens", "lote", chave],
    enabled: faturaIds.length > 0,
    queryFn: async () => store.itens.filter((i) => faturaIds.includes(i.fatura_id)),
  });
}

export function useConfirmarFatura() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: salvarEConfirmarFatura,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["cartoes"] });
      void qc.invalidateQueries({ queryKey: ["faturas"] });
      void qc.invalidateQueries({ queryKey: ["fatura_itens"] });
    },
  });
}

export function useExcluirFatura() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: excluirFatura,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["cartoes"] });
      void qc.invalidateQueries({ queryKey: ["faturas"] });
      void qc.invalidateQueries({ queryKey: ["fatura_itens"] });
    },
  });
}

export function useExcluirCartao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: excluirCartao,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["cartoes"] });
      void qc.invalidateQueries({ queryKey: ["faturas"] });
      void qc.invalidateQueries({ queryKey: ["fatura_itens"] });
    },
  });
}

export type AtualizarFaturaItemInput = {
  id: string;
  faturaId: string;
  patch: Partial<{
    tipo: TipoFatura;
    destino: DestinoFatura;
    parcelaAtual: number | null;
    parcelasTotal: number | null;
    categoria: string;
    incluir: boolean;
    descricao: string;
    valor: number;
    data: string;
  }>;
};

export async function atualizarFaturaItem(input: AtualizarFaturaItemInput): Promise<void> {
  const item = store.itens.find((i) => i.id === input.id && i.fatura_id === input.faturaId);
  if (!item) throw new Error("Lançamento não encontrado.");
  const p = input.patch;
  if (p.tipo !== undefined) item.tipo = p.tipo;
  if (p.destino !== undefined) item.destino = p.destino;
  if (p.parcelaAtual !== undefined) item.parcela_atual = p.parcelaAtual;
  if (p.parcelasTotal !== undefined) item.parcelas_total = p.parcelasTotal;
  if (p.categoria !== undefined) item.categoria = tituloCaso(p.categoria) || "Outros";
  if (p.incluir !== undefined) item.incluir = p.incluir;
  if (p.descricao !== undefined) item.descricao = p.descricao.trim();
  if (p.valor !== undefined) item.valor = p.valor;
  if (p.data !== undefined) item.data = p.data;
}

export function useAtualizarFaturaItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: atualizarFaturaItem,
    onSuccess: (_d, vars) => {
      void qc.invalidateQueries({ queryKey: ["fatura_itens", vars.faturaId] });
      void qc.invalidateQueries({ queryKey: ["fatura_itens"] });
      void qc.invalidateQueries({ queryKey: ["faturas"] });
    },
  });
}

export async function adicionarFaturaItem(op: {
  faturaId: string;
  item: LancamentoFatura;
}): Promise<{ id: string }> {
  const id = uid("item");
  store.itens.push({
    id,
    fatura_id: op.faturaId,
    data: op.item.data,
    descricao: op.item.descricao.trim(),
    valor: op.item.valor,
    tipo: op.item.tipo,
    parcela_atual: op.item.parcelaAtual,
    parcelas_total: op.item.parcelasTotal,
    categoria: tituloCaso(op.item.categoria) || "Outros",
    destino: op.item.destino,
    incluir: op.item.incluir,
  });
  return { id };
}

export function useAdicionarFaturaItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: adicionarFaturaItem,
    onSuccess: (_d, vars) => {
      void qc.invalidateQueries({ queryKey: ["fatura_itens", vars.faturaId] });
      void qc.invalidateQueries({ queryKey: ["fatura_itens"] });
      void qc.invalidateQueries({ queryKey: ["faturas"] });
    },
  });
}
