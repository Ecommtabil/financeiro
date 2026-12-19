import { formatarNumero } from "./format";
import { categoriasPosicao, descricaoPosicao, bancoPosicao, type ContaPainel, type FiltrosPosicao, type resumoPosicao } from "./painel-situacao";
import { rotuloDataConta } from "./relatorio-contas";

export async function gerarPdfSituacao(p: { contas: ContaPainel[]; resumo: ReturnType<typeof resumoPosicao>; filtros: FiltrosPosicao; mes: string; area: string; analitico: boolean }) {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const css = getComputedStyle(document.documentElement);
  const cor = (nome: string) => css.getPropertyValue(nome).trim();
  const titulo = cor("--pdf-heading"), texto = cor("--pdf-text"), fundo = cor("--pdf-surface"), suave = cor("--pdf-muted");
  doc.setProperties({ title: "Situação atual · Posição financeira", author: "Ecommtabil", subject: descricaoPosicao(p.filtros) });
  doc.setTextColor(titulo); doc.setFontSize(18); doc.text("Situação atual · Posição financeira", 36, 40);
  doc.setFontSize(9); doc.setTextColor(texto);
  doc.text(`${p.area} · Pendências até ${p.mes} · ${p.analitico ? "Analítico" : "Sintético"} · Gerado em ${new Date().toLocaleString("pt-BR")}`, 36, 58);
  const desc = doc.splitTextToSize(`Filtros: ${descricaoPosicao(p.filtros)}`, 760) as string[];
  doc.text(desc, 36, 74);
  const estilos = { fontSize: 9, cellPadding: 5, textColor: texto, fillColor: fundo };
  autoTable(doc, { startY: 90 + desc.length * 10, head: [["Saldo em conta (R$)", "A receber (R$)", "A pagar (R$)", "Posição (R$)"]],
    body: [[p.resumo.saldo, p.resumo.receber, p.resumo.pagar, p.resumo.posicao].map((valor) => formatarNumero(valor))],
    styles: { ...estilos, halign: "right" }, headStyles: { fillColor: titulo, textColor: fundo }, margin: { left: 36, right: 36 } });
  const y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  doc.setFontSize(8);
  doc.text("Posição = saldo atual + recebimentos pendentes - pagamentos pendentes. Saldos atuais não são históricos.", 36, y + 18);
  doc.text("Banco filtra saldo e contas. Categoria, tipo, situação e busca filtram só as pendências. Saldos são compartilhados entre áreas.", 36, y + 30);
  const grupos = categoriasPosicao(p.contas);
  autoTable(doc, { startY: y + 44, head: [["Tipo", "Categoria / grupo", "Lançamentos", "Total (R$)"]],
    body: grupos.map((g) => [g.lado === "pagar" ? "A pagar" : "A receber", g.categoria, String(g.contas.length), formatarNumero(g.total)]),
    styles: estilos, headStyles: { fillColor: titulo, textColor: fundo }, alternateRowStyles: { fillColor: suave },
    columnStyles: { 2: { halign: "right" }, 3: { halign: "right" } }, margin: { left: 36, right: 36, bottom: 36 } });
  if (p.analitico && p.contas.length) {
    doc.addPage(); doc.setFontSize(14); doc.text("Detalhamento das pendências filtradas", 36, 40);
    autoTable(doc, { startY: 56, head: [["Tipo", "Categoria / grupo", "Vencimento", "Descrição", "Banco", "Valor (R$)"]],
      body: grupos.flatMap((g) => g.contas.map((c) => [g.lado === "pagar" ? "A pagar" : "A receber", g.categoria, rotuloDataConta(c), c.nome, bancoPosicao(c.banco), formatarNumero(c.valor)])),
      styles: { ...estilos, fontSize: 8, cellPadding: 3, overflow: "linebreak" }, headStyles: { fillColor: titulo, textColor: fundo }, alternateRowStyles: { fillColor: suave },
      columnStyles: { 3: { cellWidth: 220 }, 5: { halign: "right" } }, rowPageBreak: "avoid", margin: { left: 36, right: 36, top: 36, bottom: 36 } });
  }
  for (let i = 1; i <= doc.getNumberOfPages(); i++) {
    doc.setPage(i); doc.setFontSize(8); doc.text(`Fluxo Escritório & Casa · página ${i} de ${doc.getNumberOfPages()}`, 36, doc.internal.pageSize.getHeight() - 18);
  }
  return doc.output("blob");
}