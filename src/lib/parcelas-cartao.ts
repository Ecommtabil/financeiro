import { chaveDaCompetencia, chaveParcelaFatura, somarMeses } from "./fatura-cartao";

export type CartaoRef = { id: string; nome: string };
export type FaturaRef = { id: string; cartao_id: string; competencia: string; status: string };
export type ItemParcelaRef = {
  id: string;
  fatura_id: string;
  descricao: string;
  valor: number | string;
  tipo: string;
  parcela_atual: number | null;
  parcelas_total: number | null;
  incluir: boolean;
};

export type ParcelaProjetada = {
  id: string;
  cartaoId: string;
  cartaoNome: string;
  descricao: string;
  parcelaAtual: number;
  parcelasTotal: number;
  valor: number;
  competenciaOrigem: string; // YYYY-MM
  valoresMes: Record<string, number>;
};

export type MatrizParcelasAno = {
  ano: number;
  meses: string[]; // YYYY-MM × 12
  linhas: ParcelaProjetada[];
  totaisPorCartao: Array<{ cartaoId: string; cartaoNome: string; porMes: number[]; totalAno: number }>;
  totalGeral: { porMes: number[]; totalAno: number };
  anosDisponiveis: number[];
};

function competenciaFatura(chave: string): string {
  if (/^\d{4}-\d{2}$/.test(chave)) return chave;
  return chaveDaCompetencia(chave);
}

/** Projeta parcelas incluídas (sem zero de encerramento) e deduplica a mesma compra entre faturas. */
export function projetarParcelasCartao(op: {
  cartoes: CartaoRef[];
  faturas: FaturaRef[];
  itens: ItemParcelaRef[];
  cartaoId?: string | null;
}): ParcelaProjetada[] {
  const nomes = new Map(op.cartoes.map((c) => [c.id, c.nome]));
  const faturaOk = new Map(
    op.faturas
      .filter((f) => f.status === "confirmada" && (!op.cartaoId || f.cartao_id === op.cartaoId))
      .map((f) => [f.id, f]),
  );

  type Cand = {
    item: ItemParcelaRef;
    fatura: FaturaRef;
    cartaoNome: string;
    competencia: string;
    chave: string;
  };

  const candidatos: Cand[] = [];
  for (const item of op.itens) {
    if (!item.incluir || item.tipo !== "PARCELA") continue;
    const fatura = faturaOk.get(item.fatura_id);
    if (!fatura) continue;
    const valor = Number(item.valor);
    const atual = item.parcela_atual ?? 0;
    const total = item.parcelas_total ?? 0;
    if (!(valor > 0) || atual < 1 || total < 2 || atual > total) continue;
    const cartaoNome = nomes.get(fatura.cartao_id) ?? "Cartão";
    const pgto = `CARTÃO ${cartaoNome.trim().toUpperCase()}`.trim();
    const chave = chaveParcelaFatura({
      descricao: item.descricao,
      pgto,
      valores_mes: { x: valor },
    });
    candidatos.push({
      item,
      fatura,
      cartaoNome,
      competencia: competenciaFatura(fatura.competencia),
      chave,
    });
  }

  candidatos.sort((a, b) => a.competencia.localeCompare(b.competencia) || a.item.id.localeCompare(b.item.id));
  const vistos = new Set<string>();
  const out: ParcelaProjetada[] = [];

  for (const c of candidatos) {
    const k = `${c.fatura.cartao_id}|${c.chave}`;
    if (vistos.has(k)) continue;
    vistos.add(k);

    const valor = Number(c.item.valor);
    const atual = c.item.parcela_atual!;
    const total = c.item.parcelas_total!;
    const restantes = total - atual;
    const valoresMes: Record<string, number> = { [c.competencia]: valor };
    for (let i = 1; i <= restantes; i++) valoresMes[somarMeses(c.competencia, i)] = valor;

    out.push({
      id: c.item.id,
      cartaoId: c.fatura.cartao_id,
      cartaoNome: c.cartaoNome,
      descricao: c.item.descricao.trim(),
      parcelaAtual: atual,
      parcelasTotal: total,
      valor,
      competenciaOrigem: c.competencia,
      valoresMes,
    });
  }

  return out.sort(
    (a, b) =>
      a.cartaoNome.localeCompare(b.cartaoNome, "pt-BR")
      || a.competenciaOrigem.localeCompare(b.competenciaOrigem)
      || a.descricao.localeCompare(b.descricao, "pt-BR"),
  );
}

export function anosDasParcelas(linhas: ParcelaProjetada[]): number[] {
  const set = new Set<number>();
  for (const l of linhas) {
    for (const k of Object.keys(l.valoresMes)) {
      const a = Number(k.slice(0, 4));
      if (a > 0) set.add(a);
    }
  }
  return [...set].sort((a, b) => a - b);
}

/** Grade Jan–Dez do ano; totais por cartão e geral. */
export function matrizParcelasAno(linhas: ParcelaProjetada[], ano: number): MatrizParcelasAno {
  const meses = Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`);
  const filtradas = linhas.filter((l) => meses.some((m) => (l.valoresMes[m] ?? 0) > 0));

  const porCartao = new Map<string, { cartaoId: string; cartaoNome: string; porMes: number[]; totalAno: number }>();
  const totalGeral = { porMes: meses.map(() => 0), totalAno: 0 };

  for (const l of filtradas) {
    let g = porCartao.get(l.cartaoId);
    if (!g) {
      g = { cartaoId: l.cartaoId, cartaoNome: l.cartaoNome, porMes: meses.map(() => 0), totalAno: 0 };
      porCartao.set(l.cartaoId, g);
    }
    meses.forEach((m, idx) => {
      const v = l.valoresMes[m] ?? 0;
      if (!(v > 0)) return;
      g!.porMes[idx]! += v;
      g!.totalAno += v;
      totalGeral.porMes[idx]! += v;
      totalGeral.totalAno += v;
    });
  }

  const round = (n: number) => Math.round(n * 100) / 100;
  const totaisPorCartao = [...porCartao.values()]
    .map((t) => ({
      ...t,
      porMes: t.porMes.map(round),
      totalAno: round(t.totalAno),
    }))
    .sort((a, b) => a.cartaoNome.localeCompare(b.cartaoNome, "pt-BR"));

  return {
    ano,
    meses,
    linhas: filtradas,
    totaisPorCartao,
    totalGeral: {
      porMes: totalGeral.porMes.map(round),
      totalAno: round(totalGeral.totalAno),
    },
    anosDisponiveis: anosDasParcelas(linhas),
  };
}
