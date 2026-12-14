import { formatarMes, formatarNumero } from "./format";
import { paraNumero } from "./importacao";
import { custoServico, liquidoServico, mesmoNome, percentualIrpf, type Provisao } from "./provisoes";

export const SEM_RESPONSAVEL = "__sem_responsavel__";
export const SEM_SITUACAO = "__sem_situacao__";

export type FiltroHonorario = "todos" | "com" | "sem";
export type FiltrosIrpf = {
  busca: string;
  cliente: string;
  responsavel: string;
  mes: string;
  situacao: string;
  honorario: FiltroHonorario;
  valorMin: string; valorMax: string;
  percentualMin: string; percentualMax: string;
  comissaoMin: string; comissaoMax: string;
  liquidoMin: string; liquidoMax: string;
};

export const FILTROS_IRPF_VAZIOS: FiltrosIrpf = {
  busca: "", cliente: "", responsavel: "", mes: "", situacao: "", honorario: "todos",
  valorMin: "", valorMax: "", percentualMin: "", percentualMax: "",
  comissaoMin: "", comissaoMax: "", liquidoMin: "", liquidoMax: "",
};

const normalizar = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLocaleLowerCase("pt-BR");
const mesRotulo = (k: string | null) => k ? formatarMes(Number(k.slice(0, 4)), Number(k.slice(5, 7))) : "Sem mês";

const dentroIntervalo = (valor: number, min: string, max: string) => {
  const menor = min.trim() ? paraNumero(min) : null, maior = max.trim() ? paraNumero(max) : null;
  return (menor == null || valor >= menor) && (maior == null || valor <= maior);
};

/** Filtros dos cabeçalhos; os campos calculados usam exatamente a comissão e o líquido exibidos na tela e no PDF. */
export function filtrarClientesIrpf(todos: Provisao[], f: FiltrosIrpf, provs: Provisao[] = todos): Provisao[] {
  const busca = normalizar(f.busca), cliente = normalizar(f.cliente);
  return todos.filter((p) => {
    if (busca && !normalizar(`${p.descricao} ${p.comissionado ?? ""} ${p.processo ?? ""}`).includes(busca)) return false;
    if (cliente && !normalizar(p.descricao).includes(cliente)) return false;
    if (f.responsavel === SEM_RESPONSAVEL && p.comissionado?.trim()) return false;
    if (f.responsavel && f.responsavel !== SEM_RESPONSAVEL && !mesmoNome(p.comissionado, f.responsavel)) return false;
    if (f.mes && p.inicio !== f.mes) return false;
    if (f.situacao === SEM_SITUACAO && p.processo?.trim()) return false;
    if (f.situacao && f.situacao !== SEM_SITUACAO && !mesmoNome(p.processo, f.situacao)) return false;
    if (f.honorario === "com" && Number(p.valor) <= 0) return false;
    if (f.honorario === "sem" && Number(p.valor) !== 0) return false;
    if (!dentroIntervalo(Number(p.valor), f.valorMin, f.valorMax)) return false;
    if (!dentroIntervalo(percentualIrpf(p, provs), f.percentualMin, f.percentualMax)) return false;
    if (!dentroIntervalo(custoServico(p, provs), f.comissaoMin, f.comissaoMax)) return false;
    if (!dentroIntervalo(liquidoServico(p, provs), f.liquidoMin, f.liquidoMax)) return false;
    return true;
  });
}

export function descricaoFiltrosIrpf(f: FiltrosIrpf): string {
  const intervalo = (rotulo: string, min: string, max: string) => min || max ? `${rotulo}: ${min || "sem mínimo"} até ${max || "sem máximo"}` : "";
  const partes = [
    f.busca.trim() ? `Busca: ${f.busca.trim()}` : "",
    f.cliente.trim() ? `Cliente: ${f.cliente.trim()}` : "",
    f.responsavel === SEM_RESPONSAVEL ? "Sem responsável" : f.responsavel ? `Responsável: ${f.responsavel}` : "",
    f.mes ? `Mês: ${mesRotulo(f.mes)}` : "",
    f.situacao === SEM_SITUACAO ? "Sem situação" : f.situacao ? `Situação: ${f.situacao}` : "",
    f.honorario === "com" ? "Somente com honorário" : f.honorario === "sem" ? "Somente sem honorário" : "",
    intervalo("Valor", f.valorMin, f.valorMax), intervalo("% comissão", f.percentualMin, f.percentualMax),
    intervalo("Comissão", f.comissaoMin, f.comissaoMax), intervalo("Líquido", f.liquidoMin, f.liquidoMax),
  ].filter(Boolean);
  return partes.length ? partes.join(" · ") : "Todos os clientes, sem filtros";
}

/** Gera a lista exatamente com as linhas recebidas (filtradas ou selecionadas) e os mesmos cálculos da tela. */
export async function gerarListaIrpf(itens: Provisao[], provs: Provisao[], escopo: string): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const css = getComputedStyle(document.documentElement);
  const cor = (nome: string) => css.getPropertyValue(nome).trim();
  const paleta = { titulo: cor("--pdf-heading"), texto: cor("--pdf-text"), fundo: cor("--pdf-surface"), suave: cor("--pdf-muted") };
  const honorarios = itens.reduce((t, p) => t + Number(p.valor), 0);
  const comissoes = itens.reduce((t, p) => t + custoServico(p, provs), 0);

  doc.setProperties({ title: "Lista de clientes · Imposto de renda PF", subject: escopo, author: "Ecommtabil" });
  doc.setTextColor(paleta.titulo);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("Imposto de renda PF · Lista de clientes", 36, 42);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(paleta.texto);
  doc.text(`${escopo} · ${itens.length} ${itens.length === 1 ? "cliente" : "clientes"} · Gerado em ${new Date().toLocaleString("pt-BR")}`, 36, 60);

  autoTable(doc, {
    startY: 78,
    head: [["Cliente", "Situação", "Mês", "Honorário (R$)", "Responsável", "% comissão", "Comissão (R$)", "Líquido (R$)"]],
    body: itens.length ? itens.map((p) => [
      p.descricao || "Sem nome",
      p.processo || "—",
      mesRotulo(p.inicio),
      formatarNumero(Number(p.valor)),
      p.comissionado || "Sem responsável",
      `${formatarNumero(percentualIrpf(p, provs))}%`,
      formatarNumero(custoServico(p, provs)),
      formatarNumero(liquidoServico(p, provs)),
    ]) : [["Nenhum cliente nesta lista", "", "", "", "", "", "", ""]],
    foot: [[`Total: ${itens.length} ${itens.length === 1 ? "cliente" : "clientes"}`, "", "", formatarNumero(honorarios), "", "", formatarNumero(comissoes), formatarNumero(honorarios - comissoes)]],
    showFoot: "lastPage",
    rowPageBreak: "avoid",
    styles: { fontSize: 8, cellPadding: 4, textColor: paleta.texto, fillColor: paleta.fundo, overflow: "linebreak" },
    headStyles: { fillColor: paleta.titulo, textColor: paleta.fundo },
    footStyles: { fillColor: paleta.suave, textColor: paleta.texto, fontStyle: "bold" },
    alternateRowStyles: { fillColor: paleta.suave },
    columnStyles: {
      0: { cellWidth: 190 }, 1: { cellWidth: 88 }, 2: { cellWidth: 52 },
      3: { halign: "right", cellWidth: 72 }, 4: { cellWidth: 110 }, 5: { halign: "right", cellWidth: 58 },
      6: { halign: "right", cellWidth: 72 }, 7: { halign: "right", cellWidth: 72 },
    },
    margin: { left: 36, right: 36, top: 36, bottom: 36 },
  });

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

export async function baixarListaIrpf(itens: Provisao[], provs: Provisao[], escopo: string, nome: string) {
  const blob = await gerarListaIrpf(itens, provs, escopo);
  const arquivo = new File([blob], nome, { type: "application/pdf" });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [arquivo] })) {
    try { await navigator.share({ files: [arquivo], title: nome }); return; }
    catch (erro) { if (erro instanceof DOMException && erro.name === "AbortError") return; }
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
