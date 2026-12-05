import { describe, expect, it } from 'vitest';
import { organizarRelatorioReajustes } from './relatorio-reajustes';
import type { LinhaReajuste } from './reajustes-entradas';

const linha = (id: string, indice: number, sobe = true): LinhaReajuste => ({ id, nome: id, area: 'Escritório', categoria: 'Mensal', banco: 'INTER', grupo: '', setor: '', indice, sobe, excecao: false, alterada: false, base: 1000, projetado: sobe ? 1000 * (1 + indice / 100) : 1000 });
const linhas = [linha('A', 5.92), linha('B', 2.5), linha('C', 5.92), linha('D', 10, false), linha('E', 0)];

describe('relatório de reajustes', () => {
  it('inclui todos os itens, inclusive os sem reajuste e pessoais', () => {
    const pessoal = { ...linha('P', 5), area: 'Pessoal' };
    expect(organizarRelatorioReajustes([...linhas, pessoal]).todas.map(l => l.id)).toEqual(['A', 'B', 'C', 'D', 'E', 'P']);
  });
  it('agrupa reajustes pela alíquota exata em ordem numérica', () => {
    const grupos = organizarRelatorioReajustes(linhas).aliquotas;
    expect(grupos.map(g => [g.indice, g.itens.map(l => l.id)])).toEqual([[2.5, ['B']], [5.92, ['A', 'C']]]);
    expect(grupos[1]?.itens.reduce((s, l) => s + l.projetado, 0)).toBeCloseTo(2118.4);
  });
  it('separa não reajustar e alíquota zero, mesmo se houver índice cadastrado', () => {
    expect(organizarRelatorioReajustes(linhas).sem.map(l => l.id)).toEqual(['D', 'E']);
    expect(organizarRelatorioReajustes([])).toEqual({ todas: [], sem: [], aliquotas: [] });
  });
});