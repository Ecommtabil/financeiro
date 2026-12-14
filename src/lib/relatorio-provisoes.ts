/** Relatório dinâmico das provisões: filtra e agrupa os mesmos movimentos que alimentam a tela e a DRE. */
import { chaveNome, type MovimentoProvisao } from "./provisoes";

export type Dimensao = "grupo" | "provisao" | "pessoa" | "item";
export type Medida = "custo" | "receita" | "liquido";
export type FiltrosRelatorio = { grupo: string; provisao: string; pessoa: string; busca: string };
export type ColunaRelatorio = { chave: string; rotulo: string; meses: string[] };
export type LinhaRelatorio = { chave: string; rotulo: string; valores: number[]; total: number; filhos: LinhaRelatorio[] };

export const FILTROS_RELATORIO_VAZIOS: FiltrosRelatorio = { grupo: "", provisao: "", pessoa: "", busca: "" };
export const SEM_PESSOA = "Sem pessoa", SEM_ITEM = "Sem descrição";
export const ROTULO_GRUPO: Record<MovimentoProvisao["grupo"], string> = { pessoal: "Pessoal", outras: "Outras provisões", servicos: "Serviços variáveis" };
export const ROTULO_DIMENSAO: Record<Dimensao, string> = { grupo: "Grupo", provisao: "Provisão ou serviço", pessoa: "Pessoa", item: "Cliente ou item" };
export const ROTULO_MEDIDA: Record<Medida, string> = { custo: "Provisões e comissões", receita: "Receitas", liquido: "Líquido do escritório" };

export const rotuloDimensao = (m: MovimentoProvisao, d: Dimensao) =>
  d === "grupo" ? ROTULO_GRUPO[m.grupo] : d === "provisao" ? m.provisao : d === "pessoa" ? m.pessoa.trim() || SEM_PESSOA : m.item.trim() || SEM_ITEM;

/** Custo = saídas (provisões, comissões, terceiristas); receita = entradas; líquido = receita − custo. */
export const valorMedida = (m: MovimentoProvisao, medida: Medida) =>
  medida === "custo" ? (m.lado === "S" ? m.valor : 0) : medida === "receita" ? (m.lado === "E" ? m.valor : 0) : m.lado === "E" ? m.valor : -m.valor;

export function opcoesDimensao(movs: MovimentoProvisao[], d: Dimensao): string[] {
  const nomes = new Map<string, string>();
  for (const m of movs) { const r = rotuloDimensao(m, d), k = chaveNome(r); if (!nomes.has(k)) nomes.set(k, r); }
  return [...nomes.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

export function filtrarMovimentos(movs: MovimentoProvisao[], f: FiltrosRelatorio): MovimentoProvisao[] {
  const igual = (m: MovimentoProvisao, d: Dimensao, v: string) => !v || chaveNome(rotuloDimensao(m, d)) === chaveNome(v);
  const busca = chaveNome(f.busca);
  return movs.filter((m) => igual(m, "grupo", f.grupo) && igual(m, "provisao", f.provisao) && igual(m, "pessoa", f.pessoa)
    && (!busca || [m.item, m.pessoa, m.provisao].some((t) => chaveNome(t).includes(busca))));
}

/** Linhas agrupadas pela dimensão escolhida (e pelo detalhe, quando houver), com um valor por coluna de período. */
export function tabelaRelatorio(movs: MovimentoProvisao[], cols: ColunaRelatorio[], dim: Dimensao, detalhe: Dimensao | null, medida: Medida): LinhaRelatorio[] {
  const colDoMes = new Map<string, number>();
  cols.forEach((c, i) => c.meses.forEach((k) => colDoMes.set(k, i)));
  const agrupar = (lista: MovimentoProvisao[], d: Dimensao, sub: Dimensao | null, prefixo: string): LinhaRelatorio[] => {
    const grupos = new Map<string, { rotulo: string; movs: MovimentoProvisao[] }>();
    for (const m of lista) {
      if (!colDoMes.has(m.mes)) continue;
      const rotulo = rotuloDimensao(m, d), k = chaveNome(rotulo), g = grupos.get(k) ?? { rotulo, movs: [] };
      g.movs.push(m);
      grupos.set(k, g);
    }
    return [...grupos.entries()].map(([k, g]): LinhaRelatorio => {
      const valores = cols.map(() => 0);
      for (const m of g.movs) { const i = colDoMes.get(m.mes); if (i != null) valores[i] = (valores[i] ?? 0) + valorMedida(m, medida); }
      const chave = `${prefixo}${k}`;
      return { chave, rotulo: g.rotulo, valores, total: valores.reduce((a, b) => a + b, 0), filhos: sub ? agrupar(g.movs, sub, null, `${chave}›`) : [] };
    }).filter((l) => l.valores.some((v) => Math.abs(v) > 1e-9))
      .sort((a, b) => Math.abs(b.total) - Math.abs(a.total) || a.rotulo.localeCompare(b.rotulo, "pt-BR"));
  };
  return agrupar(movs, dim, detalhe && detalhe !== dim ? detalhe : null, "");
}

export function totaisRelatorio(movs: MovimentoProvisao[], cols: ColunaRelatorio[]) {
  const meses = new Set(cols.flatMap((c) => c.meses)), dentro = movs.filter((m) => meses.has(m.mes));
  const soma = (medida: Medida) => dentro.reduce((t, m) => t + valorMedida(m, medida), 0);
  return { receita: soma("receita"), custo: soma("custo"), liquido: soma("liquido"), pessoas: new Set(dentro.filter((m) => m.pessoa.trim()).map((m) => chaveNome(m.pessoa))).size };
}
