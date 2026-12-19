import { describe, expect, it } from 'vitest';
import { prepararLancamento, type NovoLancamento } from './lancamentos';
import { calcularHorizonte } from './horizonte';
import { contasDoMes, totaisDoMes, type Dados } from './calc';
import type { Config } from './config';
import type { Entrada, EntradaPessoal, Saida } from './dados';
const h = calcularHorizonte('2026-09-30', 6, true);
const cfg = { reajuste_mes: 1, indice_padrao_entradas: 10, indice_padrao_saidas: 10, regras_item: {}, regras_categoria: {}, premissas: {} } as Config;
const v: NovoLancamento = { data: '2028-03-17', tipo: 'receber', valor: '1.234,56', descricao: 'Serviço avulso', categoria: 'SERVIÇOS EXTRAS', banco: 'BANCO INTER' };
function dados(tipo: string, area: 'ESCRITORIO' | 'PESSOAL'): Dados {
 const novo = prepararLancamento({ ...v, tipo }, area, h);
 const r = { id: 'novo', ...novo.registro };
 return { entradas: novo.tabela === 'entradas' ? [r as Entrada] : [], pessoais: novo.tabela === 'entradas_pessoais' ? [r as EntradaPessoal] : [], saidas: novo.tabela === 'saidas' ? [r as Saida] : [] };
}
describe('lançamentos únicos ligados à Situação atual', () => {
 for (const area of ['ESCRITORIO', 'PESSOAL'] as const) for (const tipo of ['receber', 'pagar']) {
  it(`${area} ${tipo}: data, valor exato sem reajuste ou repetição e totais iguais`, () => {
   const d = dados(tipo, area);
   const c = contasDoMes({ ano: 2028, mes: 3 }, d, cfg, h);
   const lista = tipo === 'pagar' ? c.pagar : c.receber;
   expect(lista).toHaveLength(1);
   expect(lista[0]).toMatchObject({ mes: '2028-03', dia: 17, valor: 1234.56, banco: 'Inter', nome: 'Serviço avulso' });
   const t = totaisDoMes({ ano: 2028, mes: 3 }, d, cfg, h);
   expect(t[tipo === 'pagar' ? area === 'PESSOAL' ? 'SP' : 'SE' : area === 'PESSOAL' ? 'EP' : 'E']).toBe(1234.56);
   for (const mes of [2, 4]) expect(contasDoMes({ ano: 2028, mes }, d, cfg, h)).toEqual({ receber: [], pagar: [] });
  });
 }
 it('preserva categoria no recebimento pessoal', () => {
  const novo = prepararLancamento(v, 'PESSOAL', h);
  expect(novo.registro).toMatchObject({ categoria: 'Serviços Extras' });
 });
 it('recusa base zero, data inválida, tipo inválido, valor não positivo e campos vazios', () => {
  for (const mudanca of [{ data: '2026-12-17' }, { data: '2028-02-31' }, { data: '2033-01-01' }, { tipo: 'outro' }, { valor: '0' }, { valor: '-1' }, { valor: 'abc' }, { descricao: ' ' }, { categoria: ' ' }]) expect(() => prepararLancamento({ ...v, ...mudanca }, 'ESCRITORIO', h)).toThrow();
 });
});
