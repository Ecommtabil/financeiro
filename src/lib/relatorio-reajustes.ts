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
  const porCarteira = new Map<string, LinhaReajuste[]>();
  for (const l of todas) porCarteira.set(l.categoria, [...(porCarteira.get(l.categoria) ?? []), l]);
  return {
    todas, sem,
    reajustadas: todas.filter(l => l.sobe && l.indice !== 0),
    aliquotas: [...grupos].sort(([a], [b]) => a - b).map(([indice, itens]) => ({ indice, itens })),
    carteiras: [...porCarteira].sort(([a], [b]) => a.localeCompare(b, 'pt-BR')).map(([carteira, itens]) => ({ carteira, itens })),
  };
}

type Celula = string | number;
const CABECALHO = (ano: number): Celula[] => ['Entrada', 'Área', 'Carteira / Categoria', 'Grupo', 'Setor', 'Banco', 'Reajusta', '% de reajuste', 'Valor anterior/mês', `Valor atual ${ano}/mês`, 'Diferença/mês'];
const pctEfetivo = (l: LinhaReajuste) => (l.sobe ? l.indice : 0);
const linhaPlanilha = (l: LinhaReajuste): Celula[] => [l.nome, l.area, l.categoria, l.grupo, l.setor, l.banco, l.sobe && l.indice !== 0 ? 'Sim' : 'Não', pctEfetivo(l), l.base, l.projetado, l.projetado - l.base];
const totalPlanilha = (rotulo: string, itens: LinhaReajuste[]): Celula[] => {
  const base = itens.reduce((s, l) => s + l.base, 0), atual = itens.reduce((s, l) => s + l.projetado, 0);
  return [rotulo, '', '', '', '', '', '', base ? (atual / base - 1) * 100 : 0, base, atual, atual - base];
};

/** Abas do Excel de reajustes: mesmos grupos e valores do PDF e da tela. */
export function planilhasRelatorioReajustes(linhas: LinhaReajuste[], ano: number): { nome: string; aoa: Celula[][] }[] {
  const { todas, sem, reajustadas, aliquotas, carteiras } = organizarRelatorioReajustes(linhas);
  const simples = (itens: LinhaReajuste[]) => [CABECALHO(ano), ...itens.map(linhaPlanilha), totalPlanilha(`Total: ${itens.length} entradas`, itens)];
  const agrupada = (grupos: { rotulo: string; itens: LinhaReajuste[] }[]) => [
    CABECALHO(ano),
    ...grupos.flatMap(g => [...g.itens.map(linhaPlanilha), totalPlanilha(`Subtotal ${g.rotulo}: ${g.itens.length} entradas`, g.itens)]),
    totalPlanilha(`Total: ${grupos.reduce((s, g) => s + g.itens.length, 0)} entradas`, grupos.flatMap(g => g.itens)),
  ];
  return [
    { nome: 'Todos', aoa: simples(todas) },
    { nome: 'Por carteira', aoa: agrupada(carteiras.map(c => ({ rotulo: c.carteira, itens: c.itens }))) },
    { nome: 'Por percentual', aoa: agrupada(aliquotas.map(a => ({ rotulo: `${formatarNumero(a.indice)}%`, itens: a.itens }))) },
    { nome: 'Reajustados', aoa: simples(reajustadas) },
    { nome: 'Não reajustados', aoa: simples(sem) },
  ];
}

export async function baixarExcelReajustes(linhas: LinhaReajuste[], ano: number) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  for (const { nome, aoa } of planilhasRelatorioReajustes(linhas, ano)) {
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [44, 12, 26, 20, 20, 16, 10, 14, 20, 22, 16].map(wch => ({ wch }));
    for (let r = 1; r < aoa.length; r++) for (let c = 7; c <= 10; c++) {
      const cel = ws[XLSX.utils.encode_cell({ r, c })] as { z?: string } | undefined;
      if (cel) cel.z = '#,##0.00';
    }
    XLSX.utils.book_append_sheet(wb, ws, nome);
  }
  XLSX.writeFile(wb, `reajustes-${ano}.xlsx`);
}

export async function gerarRelatorioReajustes(linhas: LinhaReajuste[], ano: number): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const css = getComputedStyle(document.documentElement);
  const cor = (nome: string) => css.getPropertyValue(nome).trim();
  const paleta = { titulo: cor('--pdf-heading'), texto: cor('--pdf-text'), fundo: cor('--pdf-surface'), suave: cor('--pdf-muted') };
  const { todas, sem, reajustadas, aliquotas, carteiras } = organizarRelatorioReajustes(linhas);
  const rascunho = linhas.some(l => l.alterada);
  const gerado = new Date().toLocaleString('pt-BR');
  doc.setProperties({ title: `Relatório de reajustes ${ano}`, subject: 'Reajustes por carteira, por percentual, reajustados e não reajustados', author: 'Ecommtabil' });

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
  const secao = (titulo: string, grupos: { rotulo: string; itens: LinhaReajuste[] }[], vazio: string) => {
    doc.addPage();
    pagina(titulo);
    if (!grupos.length) doc.text(vazio, 36, 104);
    for (const [i, grupo] of grupos.entries()) {
      if (i > 0) { doc.addPage(); pagina(titulo); }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(`${grupo.rotulo} · ${grupo.itens.length} entradas`, 36, 102);
      doc.setFont('helvetica', 'normal');
      tabela(grupo.itens, 114);
    }
  };
  secao('Reajustes por carteira', carteiras.map(c => ({ rotulo: `Carteira: ${c.carteira}`, itens: c.itens })), 'Nenhuma entrada cadastrada.');
  secao('Reajustes por percentual', aliquotas.map(a => ({ rotulo: `Percentual: ${formatarNumero(a.indice)}%`, itens: a.itens })), 'Nenhuma entrada com percentual diferente de zero.');
  doc.addPage();
  pagina('Reajustados');
  doc.text('Entradas com reajuste e percentual acima de 0%.', 36, 102);
  tabela(reajustadas, 114);
  doc.addPage();
  pagina('Não reajustados');
  doc.text('Entradas marcadas para não reajustar ou com percentual de 0%.', 36, 102);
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