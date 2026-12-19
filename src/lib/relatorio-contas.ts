import type { Conta, SituacaoConta } from "./calc";
import { formatarMes, formatarNumero } from "./format";
import { norm, paraNumero } from "./importacao";

export const SEM_BANCO = "__sem_banco__";

export type LinhaConta = Conta & {
  exibido: number;
  situacao: SituacaoConta;
  destino: "ESCRITORIO" | "PESSOAL";
  detalhe: string;
  grupoNome: string;
  baixaId: string | null;
};

export type FiltrosContas = {
  vencimento: string;
  nome: string;
  detalhe: string;
  grupo: string;
  banco: string;
  destino: string;
  situacao: string;
  valorMin: string;
  valorMax: string;
};

export const FILTROS_CONTAS_VAZIOS: FiltrosContas = {
  vencimento: "", nome: "", detalhe: "", grupo: "", banco: "", destino: "", situacao: "", valorMin: "", valorMax: "",
};

export type ModoRelatorioContas = "data" | "categoria" | "completo";
export const ROTULO_MODO_CONTAS: Record<ModoRelatorioContas, string> = { data: "Por data", categoria: "Por categoria", completo: "Completo" };

export const chaveDataConta = (l: Pick<LinhaConta, "mes" | "dia">) => `${l.mes}|${String(l.dia ?? 0).padStart(2, "0")}`;
export function rotuloDataConta(l: Pick<LinhaConta, "mes" | "dia">) {
  const [ano, mes] = l.mes.split("-").map(Number);
  const curto = formatarMes(ano!, mes!);
  return l.dia ? `${String(l.dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}/${ano}` : `Sem dia · ${curto}`;
}

const dentroIntervalo = (valor: number, min: string, max: string) => {
  const menor = min.trim() ? paraNumero(min) : null;
  const maior = max.trim() ? paraNumero(max) : null;
  return (menor == null || valor >= menor) && (maior == null || valor <= maior);
};

/** Todos os cabeçalhos filtram a mesma coleção que alimenta cartões, subtotais, seleção e relatório. */
export function filtrarContas<T extends LinhaConta>(linhas: T[], f: FiltrosContas): T[] {
  const nome = norm(f.nome), detalhe = norm(f.detalhe), grupo = norm(f.grupo);
  return linhas.filter((l) => {
    if (f.vencimento && l.mes !== f.vencimento && chaveDataConta(l) !== f.vencimento) return false;
    if (nome && !norm(l.nome).includes(nome)) return false;
    if (detalhe && !norm(l.detalhe).includes(detalhe)) return false;
    if (grupo && norm(l.grupoNome) !== grupo) return false;
    if (f.banco === SEM_BANCO && l.banco) return false;
    if (f.banco && f.banco !== SEM_BANCO && l.banco !== f.banco) return false;
    if (f.destino && l.destino !== f.destino) return false;
    if (f.situacao && l.situacao !== f.situacao) return false;
    return dentroIntervalo(l.exibido, f.valorMin, f.valorMax);
  });
}

export function opcoesFiltroContas(linhas: LinhaConta[]) {
  const unicas = (valores: string[]) => [...new Set(valores)].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const datas = new Map<string, string>();
  for (const l of linhas) datas.set(chaveDataConta(l), rotuloDataConta(l));
  return {
    vencimentos: [
      ...unicas(linhas.map((l) => l.mes)).map((valor) => ({ valor, rotulo: `Mês inteiro · ${rotuloDataConta({ mes: valor, dia: null }).replace("Sem dia · ", "")}` })),
      ...[...datas].sort(([a], [b]) => a.localeCompare(b)).map(([valor, rotulo]) => ({ valor, rotulo })),
    ],
    bancos: unicas(linhas.flatMap((l) => l.banco ? [l.banco] : [])),
    grupos: unicas(linhas.map((l) => l.grupoNome)),
  };
}

/** Na visão por grupo, Total e Situação filtram o grupo exibido, não cada parcela. */
export function filtrarContasPorGrupo<T extends LinhaConta>(linhas: T[], f: FiltrosContas): T[] {
  const base = filtrarContas(linhas, { ...f, valorMin: "", valorMax: "", situacao: "" });
  const grupos = new Map<string, T[]>();
  for (const l of base) grupos.set(l.grupoNome, [...(grupos.get(l.grupoNome) ?? []), l]);
  const aceitos = new Set([...grupos].filter(([, itens]) => {
    const total = itens.reduce((s, l) => s + l.exibido, 0);
    const situacao = itens.some((l) => l.situacao === "Vencido") ? "Vencido" : itens.every((l) => l.situacao === "Baixado") ? "Baixado" : "Em aberto";
    return dentroIntervalo(total, f.valorMin, f.valorMax) && (!f.situacao || situacao === f.situacao);
  }).map(([grupo]) => grupo));
  return base.filter((l) => aceitos.has(l.grupoNome));
}

export function resumoContas(linhas: LinhaConta[]) {
  const soma = (situacao?: SituacaoConta) => linhas.filter((l) => !situacao || l.situacao === situacao).reduce((t, l) => t + l.exibido, 0);
  return { quantidade: linhas.length, total: soma(), aberto: soma("Em aberto"), vencido: soma("Vencido"), baixado: soma("Baixado") };
}

export type GrupoRelatorioContas = ReturnType<typeof resumoContas> & { chave: string; rotulo: string; linhas: LinhaConta[] };

/** Agrupamentos do relatório de contas a pagar, sempre sobre as linhas já filtradas na tela. */
export function agruparContasPagar(linhas: LinhaConta[], modo: Exclude<ModoRelatorioContas, "completo">): GrupoRelatorioContas[] {
  const grupos = new Map<string, LinhaConta[]>();
  for (const l of linhas) {
    const chave = modo === "data" ? chaveDataConta(l) : norm(l.grupoNome) || "sem-categoria";
    grupos.set(chave, [...(grupos.get(chave) ?? []), l]);
  }
  return [...grupos].map(([chave, itens]) => ({
    chave,
    rotulo: modo === "data" ? rotuloDataConta(itens[0]!) : itens[0]!.grupoNome,
    linhas: itens,
    ...resumoContas(itens),
  })).sort((a, b) => {
    if (modo === "categoria") return a.rotulo.localeCompare(b.rotulo, "pt-BR");
    const da = a.linhas[0]!, db = b.linhas[0]!;
    return da.mes.localeCompare(db.mes) || (da.dia ?? 0) - (db.dia ?? 0);
  });
}

export function descricaoFiltrosContas(f: FiltrosContas): string {
  const intervalo = f.valorMin || f.valorMax ? `Valor: ${f.valorMin || "sem mínimo"} até ${f.valorMax || "sem máximo"}` : "";
  const partes = [
    f.vencimento ? `Vencimento: ${f.vencimento.includes("|") ? rotuloDataConta({ mes: f.vencimento.split("|")[0]!, dia: Number(f.vencimento.split("|")[1]) || null }) : f.vencimento}` : "",
    f.nome ? `Nome: ${f.nome}` : "", f.detalhe ? `Categoria/grupo/pagamento: ${f.detalhe}` : "", f.grupo ? `Grupo/categoria: ${f.grupo}` : "",
    f.banco === SEM_BANCO ? "Sem banco" : f.banco ? `Banco: ${f.banco}` : "", f.destino ? `Destino: ${f.destino}` : "",
    f.situacao ? `Situação: ${f.situacao}` : "", intervalo,
  ].filter(Boolean);
  return partes.length ? partes.join(" · ") : "Sem filtros de coluna";
}

/** Gera o PDF com exatamente as linhas filtradas e o agrupamento visível na tela. */
export async function gerarRelatorioContasPagar(linhas: LinhaConta[], modo: ModoRelatorioContas, periodo: string, filtros: FiltrosContas, lado: "pagar" | "receber" = "pagar"): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const css = getComputedStyle(document.documentElement);
  const cor = (nome: string) => css.getPropertyValue(nome).trim();
  const paleta = { titulo: cor("--pdf-heading"), texto: cor("--pdf-text"), fundo: cor("--pdf-surface"), suave: cor("--pdf-muted") };
  const total = resumoContas(linhas);

  doc.setProperties({ title: `Relatório de contas a ${lado} · ${ROTULO_MODO_CONTAS[modo]}`, subject: descricaoFiltrosContas(filtros), author: "Ecommtabil" });
  doc.setTextColor(paleta.titulo);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(`Contas a ${lado} · ${ROTULO_MODO_CONTAS[modo]}`, 36, 42);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(paleta.texto);
  doc.text(`${periodo} · ${total.quantidade} ${total.quantidade === 1 ? "conta" : "contas"} · Total R$ ${formatarNumero(total.total)} · Gerado em ${new Date().toLocaleString("pt-BR")}`, 36, 60);
  const descricao = doc.splitTextToSize(`Filtros: ${descricaoFiltrosContas(filtros)}`, 770) as string[];
  doc.text(descricao, 36, 78);
  const inicio = 92 + Math.max(0, descricao.length - 1) * 11;

  if (modo === "completo") {
    autoTable(doc, {
      startY: inicio,
      head: [["Vencimento", lado === "receber" ? "Cliente" : "Despesa", lado === "receber" ? "Carteira · grupo" : "Categoria · pagamento", "Banco", "Destino", "Situação", "Valor (R$)"]],
      body: linhas.map((l) => [rotuloDataConta(l), l.nome, l.detalhe || "—", l.banco ?? "—", l.destino === "ESCRITORIO" ? "Escritório" : "Pessoal", l.situacao, formatarNumero(l.exibido)]),
      foot: [[`Total: ${total.quantidade} ${total.quantidade === 1 ? "conta" : "contas"}`, "", "", "", "", "", formatarNumero(total.total)]],
      showFoot: "lastPage",
      rowPageBreak: "avoid",
      styles: { fontSize: 8, cellPadding: 3, textColor: paleta.texto, fillColor: paleta.fundo, overflow: "linebreak" },
      headStyles: { fillColor: paleta.titulo, textColor: paleta.fundo },
      footStyles: { fillColor: paleta.suave, textColor: paleta.texto, fontStyle: "bold" },
      alternateRowStyles: { fillColor: paleta.suave },
      columnStyles: { 0: { cellWidth: 82 }, 1: { cellWidth: 205 }, 2: { cellWidth: 175 }, 3: { cellWidth: 92 }, 4: { cellWidth: 68 }, 5: { cellWidth: 70 }, 6: { halign: "right", cellWidth: 82 } },
      margin: { left: 36, right: 36, top: 36, bottom: 36 },
    });
  } else {
    const grupos = agruparContasPagar(linhas, modo);
    autoTable(doc, {
      startY: inicio,
      head: [[modo === "data" ? "Data" : lado === "receber" ? "Grupo / categoria" : "Categoria", "Contas", "Em aberto (R$)", "Vencidas (R$)", "Baixadas (R$)", "Total (R$)"]],
      body: grupos.map((g) => [g.rotulo, String(g.quantidade), formatarNumero(g.aberto), formatarNumero(g.vencido), formatarNumero(g.baixado), formatarNumero(g.total)]),
      foot: [["Total", String(total.quantidade), formatarNumero(total.aberto), formatarNumero(total.vencido), formatarNumero(total.baixado), formatarNumero(total.total)]],
      showFoot: "lastPage",
      rowPageBreak: "avoid",
      styles: { fontSize: 9, cellPadding: 5, textColor: paleta.texto, fillColor: paleta.fundo, overflow: "linebreak" },
      headStyles: { fillColor: paleta.titulo, textColor: paleta.fundo },
      footStyles: { fillColor: paleta.suave, textColor: paleta.texto, fontStyle: "bold" },
      alternateRowStyles: { fillColor: paleta.suave },
      columnStyles: { 0: { cellWidth: 250 }, 1: { halign: "right", cellWidth: 65 }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" } },
      margin: { left: 36, right: 36, top: 36, bottom: 36 },
    });
  }

  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(paleta.texto);
    doc.text(`Fluxo Escritório & Casa · página ${i} de ${n}`, 36, doc.internal.pageSize.getHeight() - 18);
  }
  return doc.output("blob");
}

export function baixarRelatorioContasPagar(blob: Blob, nome: string) {
  const arquivo = new File([blob], nome, { type: "application/pdf" });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [arquivo] })) {
    void navigator.share({ files: [arquivo], title: nome }).catch((erro: unknown) => {
      if (erro instanceof DOMException && erro.name === "AbortError") return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url; link.download = nome; document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    });
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
