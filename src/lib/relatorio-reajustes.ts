import type { LinhaReajuste } from './reajustes-entradas';
import { formatarNumero } from './format';

/** Classifica pela alíquota efetiva, sem mudar o cálculo exibido em Reajustes. */
export function organizarRelatorioReajustes(linhas: LinhaReajuste[]) {
  const todas = [...linhas].sort((a, b) => a.area.localeCompare(b.area, 'pt-BR') || a.nome.localeCompare(b.nome, 'pt-BR'));
  const sem = todas.filter(l => !l.sobe || l.indice === 0);
  const grupos = new Map<number, LinhaReajuste[]>();
  for (const l of todas) {
    if (!l.sobe || l.indice === 0) continue;
    const grupo = grupos.get(l.indice) ?? [];
    grupo.push(l);
    grupos.set(l.indice, grupo);
  }
  return { todas, sem, aliquotas: [...grupos].sort(([a], [b]) => a - b).map(([indice, itens]) => ({ indice, itens })) };
}

export async function gerarRelatorioReajustes(linhas: LinhaReajuste[], ano: number): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const css = getComputedStyle(document.documentElement);
  const cor = (nome: string) => css.getPropertyValue(nome).trim();
  const paleta = { titulo: cor('--pdf-heading'), texto: cor('--pdf-text'), fundo: cor('--pdf-surface'), suave: cor('--pdf-muted') };
  const { todas, sem, aliquotas } = organizarRelatorioReajustes(linhas);
  const rascunho = linhas.some(l => l.alterada);
  const gerado = new Date().toLocaleString('pt-BR');
  doc.setProperties({ title: `Relatório de reajustes ${ano}`, subject: 'Todos os reajustes, por alíquota e sem reajuste', author: 'Ecommtabil' });

  const pagina = (titulo: string) => {
    doc.setTextColor(paleta.titulo);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text(titulo, 36, 42);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(paleta.texto);
    doc.text(`Reajustes das entradas · ${ano} · Escritório e Pessoal · Gerado em ${gerado}`, 36, 60);
    doc.text(rascunho ? 'PRÉVIA: inclui alterações ainda não salvas. Todas as entradas, independentemente dos filtros.' : 'Reajustes salvos. Todas as entradas, independentemente dos filtros.', 36, 76);
  };
  const tabela = (itens: LinhaReajuste[], y: number) => {
    const total = (campo: 'base' | 'projetado') => itens.reduce((s, l) => s + l[campo], 0);
    autoTable(doc, {
      startY: y,
      head: [['Entrada', 'Área', 'Carteira / Categoria', 'Alíquota', 'Base/mês (R$)', `${ano}/mês (R$)`, 'Diferença (R$)']],
      body: itens.length ? itens.map(l => [l.nome, l.area, l.categoria, l.sobe ? `${formatarNumero(l.indice)}%` : 'Sem reajuste', formatarNumero(l.base), formatarNumero(l.projetado), formatarNumero(l.projetado - l.base)]) : [['Nenhuma entrada neste grupo', '', '', '', '', '', '']],
      foot: [[`Total: ${itens.length} entradas`, '', '', '', formatarNumero(total('base')), formatarNumero(total('projetado')), formatarNumero(total('projetado') - total('base'))]],
      showFoot: 'lastPage',
      rowPageBreak: 'avoid',
      styles: { fontSize: 9, cellPadding: 5, textColor: paleta.texto, fillColor: paleta.fundo, overflow: 'linebreak' },
      headStyles: { fillColor: paleta.titulo, textColor: paleta.fundo },
      footStyles: { fillColor: paleta.suave, textColor: paleta.texto },
      alternateRowStyles: { fillColor: paleta.suave },
      columnStyles: { 0: { cellWidth: 210 }, 1: { cellWidth: 65 }, 2: { cellWidth: 145 }, 3: { cellWidth: 78, halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } },
      margin: { left: 36, right: 36, top: 36, bottom: 36 },
    });
  };
  pagina('Todos os reajustes');
  tabela(todas, 92);
  doc.addPage();
  pagina('Reajustes por alíquota');
  if (!aliquotas.length) {
    doc.text('Nenhuma entrada com alíquota diferente de zero.', 36, 104);
  }
  for (const [i, grupo] of aliquotas.entries()) {
    if (i > 0) { doc.addPage(); pagina('Reajustes por alíquota'); }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(`Alíquota: ${formatarNumero(grupo.indice)}% · ${grupo.itens.length} entradas`, 36, 102);
    doc.setFont('helvetica', 'normal');
    tabela(grupo.itens, 114);
  }
  doc.addPage();
  pagina('Sem reajustes');
  doc.text('Entradas marcadas para não reajustar ou com alíquota de 0%.', 36, 102);
  tabela(sem, 114);
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(paleta.texto);
    doc.text(`Fluxo Escritório & Casa · página ${i} de ${n}`, 36, doc.internal.pageSize.getHeight() - 18);
  }
  return doc.output('blob');
}

export async function baixarRelatorioReajustes(blob: Blob, nome: string) {
  const arquivo = new File([blob], nome, { type: 'application/pdf' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [arquivo] })) {
    try { await navigator.share({ files: [arquivo], title: nome }); return; }
    catch (erro) { if (erro instanceof DOMException && erro.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nome;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}