import { describe, expect, it } from 'vitest';
import { linhasReajustes, atendeFiltros } from './reajustes-entradas';
import { aplicarRascunho, rascunhoComPercentual } from './reajustes-lote';
import { calcularHorizonte } from './horizonte';
import { totaisDoMes } from './calc';
import type { Config } from './config';
import type { Entrada, EntradaPessoal } from './dados';

const h = calcularHorizonte('2026-10-01', 6, true);
const cfg = { reajuste_mes: 1, indice_padrao_entradas: 5, indice_padrao_saidas: 5, regras_categoria: {}, regras_item: {}, premissas: {} } as Config;
const e = { id: 'e1', empresa: 'Cliente', ativo: true, valor: 1000, valores_base: {}, inicio: null, fim: null, carteira: 'Mensal', banco: 'INTER', grupo: 'Grupo A', setor: 'Comércio' } as Entrada;
const p = { id: 'p1', descricao: 'Aluguel recebido', valor: 500, valores_base: {}, inicio: null, fim: null, banco: 'INTER' } as EntradaPessoal;

describe('entradas e filtros de Reajustes', () => {
  it('lista as entradas pessoais junto às do escritório', () => {
    const linhas = linhasReajustes([e], [p], h, cfg, {}, {});
    expect(linhas).toHaveLength(2);
    expect(linhas.find(l => l.id === 'p1')).toMatchObject({ area: 'Pessoal', nome: 'Aluguel recebido', base: 500, projetado: 525 });
  });
  it('filtra simultaneamente área e banco com múltiplas opções', () => {
    const filtros = { area: ['Pessoal'], banco: ['INTER', 'SICREDI'] };
    expect(atendeFiltros({ area: 'Pessoal', banco: 'INTER' }, filtros)).toBe(true);
    expect(atendeFiltros({ area: 'Escritório', banco: 'INTER' }, filtros)).toBe(false);
    expect(atendeFiltros({ area: 'Pessoal', banco: 'OUTRO' }, filtros)).toBe(false);
    expect(atendeFiltros({ area: 'Pessoal' }, { area: [] })).toBe(true);
  });
  it('aplica lote pessoal sem alterar o escritório e reflete o mesmo valor no demonstrativo', () => {
    const regras = aplicarRascunho({}, rascunhoComPercentual({}, ['p1'], 5.92));
    const linhas = linhasReajustes([e], [p], h, cfg, regras, {});
    expect(linhas.find(l => l.id === 'p1')?.projetado).toBeCloseTo(529.6);
    expect(linhas.find(l => l.id === 'e1')?.projetado).toBe(1050);
    const efetiva = { ...cfg, regras_item: regras };
    expect(totaisDoMes({ ano: 2027, mes: 1 }, { entradas: [e], pessoais: [p], saidas: [] }, efetiva, h).EP).toBeCloseTo(529.6);
  });
});