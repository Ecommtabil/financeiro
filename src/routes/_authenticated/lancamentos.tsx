import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { z } from 'zod';
import { ArrowLeft, CheckCircle2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useArea, usePeriodo } from '@/components/app-shell';
import { useInserir, useLista } from '@/lib/dados';
import { useConfig } from '@/lib/config';
import { itensSalvos } from '@/lib/listas';
import { prepararLancamento } from '@/lib/lancamentos';
import { formatarBRL } from '@/lib/format';

export const Route = createFileRoute('/_authenticated/lancamentos')({
  validateSearch: z.object({ tipo: z.string().default('receber').catch('receber'), mes: z.string().default('').catch('') }),
  head: () => ({ meta: [
    { title: 'Lançamentos · Fluxo Escritório & Casa' },
    { name: 'description', content: 'Cadastre pagamentos e recebimentos únicos diretamente para a Situação atual.' },
    { property: 'og:title', content: 'Lançamentos · Fluxo Escritório & Casa' },
    { property: 'og:description', content: 'Cadastre pagamentos e recebimentos únicos diretamente para a Situação atual.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' },
  ] }),
  component: Lancamentos,
});
function Lancamentos() {
  const area = useArea();
  const { horizonte } = usePeriodo();
  if (!horizonte) return <div className="p-6 text-muted-foreground">Carregando…</div>;
  return <Formulario key={area} area={area} />;
}
function Formulario({ area }: { area: 'ESCRITORIO' | 'PESSOAL' }) {
  const { horizonte: h } = usePeriodo();
  const search = Route.useSearch();
  const { data: cfg } = useConfig();
  const entradas = useLista('entradas'), saidas = useLista('saidas'), pessoais = useLista('entradas_pessoais');
  const inserirE = useInserir('entradas'), inserirS = useInserir('saidas'), inserirP = useInserir('entradas_pessoais');
  const mesInicial = h && /^\d{4}-\d{2}$/.test(search.mes) && Number(search.mes.slice(0, 4)) >= h.y0 && Number(search.mes.slice(0, 4)) <= h.ultimo.ano ? search.mes : h ? `${h.y0}-01` : '';
  const [data, setData] = useState(mesInicial ? `${mesInicial}-01` : '');
  const [tipo, setTipo] = useState(search.tipo === 'pagar' ? 'pagar' : 'receber');
  const [valor, setValor] = useState(''), [descricao, setDescricao] = useState(''), [categoria, setCategoria] = useState(''), [banco, setBanco] = useState('');
  const [erro, setErro] = useState('');
  const [salvo, setSalvo] = useState<{ mes: string; tipo: string; descricao: string; valor: number } | null>(null);
  const busy = inserirE.isPending || inserirS.isPending || inserirP.isPending;
  const listas = (cfg?.carteira_listas ?? {}) as Record<string, unknown>;
  const categorias = [...new Set([
    ...itensSalvos(listas, tipo === 'pagar' ? 'cad_categorias' : 'cad_grupos'),
    ...(tipo === 'pagar' ? (saidas.data ?? []).filter(s => (s.destino === 'PESSOAL' ? 'PESSOAL' : 'ESCRITORIO') === area).map(s => s.categoria) : area === 'PESSOAL' ? (pessoais.data ?? []).map(p => p.categoria) : (entradas.data ?? []).map(e => e.grupo)),
  ].filter((v): v is string => !!v))].sort();
  const bancos = [...new Set([...itensSalvos(listas, 'cad_bancos'), ...[...(entradas.data ?? []), ...(saidas.data ?? []), ...(pessoais.data ?? [])].map(v => v.banco).filter((v): v is string => !!v)])].sort();
  const voltar = { aba: tipo === 'pagar' ? 'pagar' : 'receber', mes: data.slice(0, 7) };
  async function salvar() {
    if (!h || busy) return;
    setErro('');
    try {
      const novo = prepararLancamento({ data, tipo, valor, descricao, categoria, banco }, area, h);
      if (novo.tabela === 'entradas') await inserirE.mutateAsync(novo.registro);
      else if (novo.tabela === 'saidas') await inserirS.mutateAsync(novo.registro);
      else await inserirP.mutateAsync(novo.registro);
      setSalvo({ mes: novo.mes, tipo, descricao: descricao.trim(), valor: novo.valor });
      setValor(''); setDescricao('');
      toast.success('Lançamento cadastrado na Situação atual.');
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível salvar. Tente novamente.'); }
  }
  return <div className="mx-auto max-w-4xl space-y-6 px-6 py-6 lg:px-10">
    <Button asChild variant="ghost" size="sm"><Link to="/situacao" search={voltar}><ArrowLeft className="size-4" />Voltar para Situação atual</Link></Button>
    <div><h1 className="text-2xl font-semibold">Lançamentos</h1><p className="mt-1 text-sm text-muted-foreground">Novo lançamento · {area === 'PESSOAL' ? 'Pessoal' : 'Escritório'}</p></div>
    <div className="surface-card p-5 sm:p-6">
      <h2 className="text-lg font-semibold">Cadastrar lançamento</h2>
      <p className="mt-1 text-sm text-muted-foreground">Valor único na data escolhida, sem repetição mensal ou reajuste. A baixa será feita em Situação atual.</p>
      <form className="mt-6 grid gap-4 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); void salvar(); }}>
        <label className="grid gap-1.5 text-sm">Data de vencimento<Input type="date" required value={data} min={h ? `${h.y0}-01-01` : undefined} max={h ? `${h.ultimo.ano}-12-31` : undefined} onChange={e => setData(e.target.value)} /></label>
        <label className="grid gap-1.5 text-sm">Tipo<select className="h-10 rounded-md border bg-card px-3" value={tipo} onChange={e => { setTipo(e.target.value); setCategoria(''); }}><option value="receber">A receber</option><option value="pagar">A pagar</option></select></label>
        <label className="grid gap-1.5 text-sm sm:col-span-2">Descrição<Input required maxLength={200} value={descricao} onChange={e => setDescricao(e.target.value)} placeholder="Descreva o pagamento ou recebimento" /></label>
        <label className="grid gap-1.5 text-sm">Valor (R$)<Input required inputMode="decimal" className="num" value={valor} onChange={e => setValor(e.target.value)} placeholder="0,00" /></label>
        <label className="grid gap-1.5 text-sm">Categoria<Input required list="categorias-lancamentos" value={categoria} onChange={e => setCategoria(e.target.value)} placeholder="Escolha ou digite uma categoria" /><datalist id="categorias-lancamentos">{categorias.map(c => <option key={c} value={c} />)}</datalist></label>
        <label className="grid gap-1.5 text-sm sm:col-span-2">Banco (opcional)<Input list="bancos-lancamentos" value={banco} onChange={e => setBanco(e.target.value)} placeholder="Escolha ou digite o banco" /><datalist id="bancos-lancamentos">{bancos.map(b => <option key={b} value={b} />)}</datalist></label>
        {erro && <p role="alert" className="text-sm text-negative sm:col-span-2">{erro}</p>}
        <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" disabled={!h || busy}><Plus className="size-4" />{busy ? 'Salvando…' : 'Salvar lançamento'}</Button><Button asChild variant="outline"><Link to="/situacao" search={voltar}>Cancelar</Link></Button></div>
      </form>
    </div>
    {salvo && <div role="status" className="surface-card space-y-3 border-positive/30 p-5"><div className="flex items-center gap-2 font-semibold"><CheckCircle2 className="size-5 text-positive" />Lançamento cadastrado</div><p className="text-sm">{salvo.descricao} · <span className="num">{formatarBRL(salvo.valor)}</span></p><Button asChild variant="outline"><Link to="/situacao" search={{ aba: salvo.tipo, mes: salvo.mes }}>Ver na Situação atual</Link></Button></div>}
  </div>;
}
