import { describe, expect, it, vi } from 'vitest';
import { supabase } from '@/integrations/supabase/client';
import { defDe, exportarDadosBackup, type Ctx } from './importador';
import { prepararLancamento } from './lancamentos';
import { calcularHorizonte } from './horizonte';
import type { Config } from './config';
import type { Entrada, EntradaPessoal, Saida } from './dados';
import { contasDoMes, type Dados } from './calc';
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: vi.fn() } }));
const h = calcularHorizonte('2026-12-31', 6, true);
const cfg = { reajuste_mes: 1, indice_padrao_entradas: 10, indice_padrao_saidas: 10, regras_item: {}, regras_categoria: {}, premissas: {} } as Config;
describe('backup de lançamentos', () => {
 for (const area of ['ESCRITORIO','PESSOAL'] as const) for (const tipo of ['pagar','receber']) it(`restaura ${tipo} de ${area} com valor, data e categoria`, async () => {
  const novo = prepararLancamento({ data: '2028-03-17', tipo, descricao: 'Avulso', valor: '1234,56', categoria: 'Serviços Extras', banco: 'Inter' }, area, h);
  const row = { ...novo.registro, id: 'novo' };
  const c: Ctx = { cfg, h, entradas: novo.tabela === 'entradas' ? [row as Entrada] : [], saidas: novo.tabela === 'saidas' ? [row as Saida] : [], pessoais: novo.tabela === 'entradas_pessoais' ? [row as EntradaPessoal] : [], saldos: [], baixas: [], investimentos: [], bens: [], dividas: [], carteira: [], provisoes: [] };
  const d = defDe(novo.tabela === 'entradas_pessoais' ? 'pessoais' : novo.tabela);
  const sheet = exportarDadosBackup(d,c);
  const gravados: Record<string, unknown>[] = [];
  const spy = vi.mocked(supabase.from).mockImplementation(() => ({ delete: () => ({ eq: async () => ({ error: null }) }), insert: async (items: Record<string,unknown>[]) => { gravados.push(...items); return { error: null }; } }) as never);
  try {
   await d.ler(sheet,{ ...c, entradas: [], saidas: [], pessoais: [], restaurandoBackup: true }).aplicar();
   expect(gravados[0]).toMatchObject({ origem: 'lancamento', dia: 17 });
   if (area === 'PESSOAL' && tipo === 'receber') expect(gravados[0]).toMatchObject({ categoria: 'Serviços Extras' });
   const restaurado = { ...gravados[0], id: 'novo' };
   const dados: Dados = { entradas: novo.tabela === 'entradas' ? [restaurado as Entrada] : [], saidas: novo.tabela === 'saidas' ? [restaurado as Saida] : [], pessoais: novo.tabela === 'entradas_pessoais' ? [restaurado as EntradaPessoal] : [] };
   const contas = contasDoMes({ ano: 2028, mes: 3 },dados,cfg,h);
   expect((tipo === 'pagar' ? contas.pagar : contas.receber)[0]?.valor).toBe(1234.56);
   expect(contasDoMes({ ano: 2028, mes: 4 },dados,cfg,h)).toEqual({ pagar: [], receber: [] });
  } finally { spy.mockReset(); }
 });
});
