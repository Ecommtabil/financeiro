import type { TablesInsert } from '@/integrations/supabase/types';
import type { Horizonte } from './horizonte';
import { normalizarBanco, tituloCaso } from './format';
import { paraNumero } from './importacao';

export type NovoLancamento = { data: string; tipo: string; valor: string; descricao: string; categoria: string; banco: string };
export function prepararLancamento(v: NovoLancamento, area: 'ESCRITORIO' | 'PESSOAL', h: Horizonte) {
  const [ano, mes, dia] = v.data.split('-').map(Number);
  const data = new Date(ano ?? 0, (mes ?? 0) - 1, dia ?? 0);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.data) || data.getFullYear() !== ano || data.getMonth() + 1 !== mes || data.getDate() !== dia) throw new Error('Informe uma data válida.');
  if (ano < h.y0 || ano > h.ultimo.ano) throw new Error(`Escolha uma data entre ${h.y0} e ${h.ultimo.ano}. A base zero é somente cadastral.`);
  if (v.tipo !== 'receber' && v.tipo !== 'pagar') throw new Error('Escolha A receber ou A pagar.');
  const valor = paraNumero(v.valor);
  if (valor == null || !Number.isFinite(valor) || valor <= 0) throw new Error('Informe um valor maior que zero.');
  if (!v.descricao.trim() || !v.categoria.trim()) throw new Error('Preencha a descrição e a categoria.');
  const chave = v.data.slice(0, 7);
  const comum = { origem: 'lancamento', dia, banco: v.banco.trim() ? normalizarBanco(v.banco) : null };
  const categoria = tituloCaso(v.categoria);
  const quantia = Math.round(valor * 100) / 100;
  if (quantia <= 0) throw new Error('Informe pelo menos R$ 0,01.');
  if (v.tipo === 'pagar') {
    const registro: TablesInsert<'saidas'> = { ...comum, descricao: v.descricao.trim(), categoria, destino: area, ri: chave, rf: chave, valor_fixo: quantia };
    return { tabela: 'saidas' as const, registro, mes: chave, valor: quantia };
  }
  if (area === 'PESSOAL') {
    const registro: TablesInsert<'entradas_pessoais'> = { ...comum, descricao: v.descricao.trim(), categoria, inicio: chave, fim: chave, valor: quantia };
    return { tabela: 'entradas_pessoais' as const, registro, mes: chave, valor: quantia };
  }
  const registro: TablesInsert<'entradas'> = { ...comum, empresa: v.descricao.trim(), grupo: categoria, carteira: categoria, inicio: chave, fim: chave, valor: quantia, ativo: true };
  return { tabela: 'entradas' as const, registro, mes: chave, valor: quantia };
}
