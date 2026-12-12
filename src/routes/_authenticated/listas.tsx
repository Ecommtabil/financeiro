import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BotaoExcluir } from "@/components/botao-excluir";
import { useUsoListas } from "@/components/listas-cadastro";
import { supabase } from "@/integrations/supabase/client";
import { useConfig, useSalvarConfig } from "@/lib/config";
import { LISTAS, comItens, contarUso, excluirDasListas, itensSalvos, padronizar, renomearNasListas, renomearRegras, type DefLista } from "@/lib/listas";

export const Route = createFileRoute("/_authenticated/listas")({
  head: () => ({
    meta: [
      { title: "Listas de seleção · Fluxo Escritório & Casa" },
      { name: "description", content: "Cadastro de todas as listas usadas nas caixas de seleção: categorias, pagamentos, bancos, carteiras, grupos, setores, regimes e listas de investimentos." },
      { property: "og:title", content: "Listas de seleção · Fluxo Escritório & Casa" },
      { property: "og:description", content: "Cadastro de todas as listas usadas nas caixas de seleção do sistema." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Listas,
});

type Item = { nome: string; n: number; brutos: Map<string, Set<string>> };
const GRUPOS = [...new Set(LISTAS.map((l) => l.grupo))];
const sel = "h-8 w-full rounded-md border border-input bg-background px-2 text-sm";

function Listas() {
  const { data: cfg } = useConfig();
  const uso = useUsoListas();
  const salvarCfg = useSalvarConfig();
  const qc = useQueryClient();
  const [classe, setClasse] = useState("");
  const [busca, setBusca] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const json = (cfg?.carteira_listas ?? {}) as Record<string, unknown>;

  const itensDe = (d: DefLista, cl?: string): Item[] => {
    const usados = contarUso(d, uso.data, cl);
    return [...new Set([...itensSalvos(json, d.id, cl), ...usados.keys()])]
      .sort((a, b) => a.localeCompare(b, "pt-BR"))
      .map((nome) => ({ nome, n: usados.get(nome)?.n ?? 0, brutos: usados.get(nome)?.brutos ?? new Map<string, Set<string>>() }));
  };
  const classes = itensDe(LISTAS.find((l) => l.id === "classes")!).map((i) => i.nome);
  const cl = classes.includes(classe) ? classe : (classes[0] ?? "");

  async function executar(acao: () => Promise<string>) {
    setOcupado(true);
    try { toast.success(await acao()); } catch (e) { toast.error(`Não foi possível salvar: ${(e as Error).message}`); } finally { setOcupado(false); }
  }

  const adicionar = (d: DefLista, texto: string) => executar(async () => {
    const novo = padronizar(d.id, texto);
    if (!novo) throw new Error("digite o nome do item.");
    if (d.id === "subs" && !cl) throw new Error("cadastre uma classe antes.");
    if (itensDe(d, cl).some((i) => i.nome === novo)) throw new Error(`"${novo}" já existe em ${d.rotulo}.`);
    await salvarCfg.mutateAsync({ carteira_listas: comItens(json, d.id, [...itensSalvos(json, d.id, cl), novo], cl) as never });
    return `"${novo}" adicionado em ${d.rotulo}.`;
  });

  const renomear = (d: DefLista, item: Item, texto: string) => executar(async () => {
    const novo = padronizar(d.id, texto);
    if (!novo) throw new Error("digite o novo nome.");
    const jaExiste = novo !== item.nome && itensDe(d, cl).some((i) => i.nome === novo);
    for (const [i, u] of d.usos.entries()) {
      const brutos = [...(item.brutos.get(String(i)) ?? [])].filter((b) => b !== novo);
      if (!brutos.length) continue;
      let q = supabase.from(u.tabela as "saidas").update({ [u.coluna]: novo } as never).in(u.coluna as "banco", brutos);
      if (d.id === "subs") q = q.eq("classe" as "banco", cl);
      const { error } = await q;
      if (error) throw new Error(error.code === "23505" ? "os dois bancos têm saldo cadastrado. Exclua um dos saldos em Situação atual antes de juntar." : error.message);
    }
    await salvarCfg.mutateAsync({
      carteira_listas: renomearNasListas(json, d.id, item.nome, novo, cl) as never,
      ...(renomearRegras(cfg ?? {}, d.id, item.nome, novo) as object),
    });
    await qc.invalidateQueries();
    return jaExiste ? `"${item.nome}" foi juntado com "${novo}" (${item.n} cadastros atualizados).` : `"${item.nome}" agora é "${novo}"${item.n ? ` (${item.n} cadastros atualizados)` : ""}.`;
  });

  const excluir = (d: DefLista, item: Item) => executar(async () => {
    await salvarCfg.mutateAsync({ carteira_listas: excluirDasListas(json, d.id, item.nome, cl) as never });
    return `"${item.nome}" excluído de ${d.rotulo}.`;
  });

  return (
    <div className="px-6 py-8 lg:px-10">
      <h1 className="text-2xl font-semibold">Listas de seleção</h1>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
        Tudo que aparece nas caixas de seleção do sistema é cadastrado aqui. Renomear um item atualiza todos os cadastros que o usam; renomear para um nome que já existe junta os dois. Os itens são gravados sempre com a primeira letra de cada palavra maiúscula.
      </p>
      <div className="relative mt-5 w-full max-w-xs">
        <Search className="absolute top-2 left-2 size-4 text-muted-foreground" />
        <Input aria-label="Buscar item nas listas" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar item…" className="h-8 pl-8" />
      </div>
      {GRUPOS.map((g) => (
        <section key={g} className="mt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{g}</h2>
          <div className="mt-3 grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {LISTAS.filter((l) => l.grupo === g).map((d) => (
              <CartaoLista key={d.id} def={d} itens={itensDe(d, cl)} busca={busca} ocupado={ocupado || uso.isLoading}
                onAdicionar={(t) => adicionar(d, t)} onRenomear={(i, t) => renomear(d, i, t)} onExcluir={(i) => excluir(d, i)}>
                {d.id === "subs" ? (
                  <select aria-label="Classe das subcategorias" className={sel} value={cl} onChange={(e) => setClasse(e.target.value)}>
                    {classes.length ? classes.map((c) => <option key={c}>{c}</option>) : <option value="">Cadastre uma classe</option>}
                  </select>
                ) : null}
              </CartaoLista>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function CartaoLista({ def, itens, busca, ocupado, onAdicionar, onRenomear, onExcluir, children }: {
  def: DefLista; itens: Item[]; busca: string; ocupado: boolean; children?: React.ReactNode;
  onAdicionar: (t: string) => Promise<void>; onRenomear: (i: Item, t: string) => Promise<void>; onExcluir: (i: Item) => Promise<void>;
}) {
  const [novo, setNovo] = useState("");
  const [editando, setEditando] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const q = busca.trim().toLowerCase();
  const visiveis = q ? itens.filter((i) => i.nome.toLowerCase().includes(q)) : itens;
  const add = async () => { if (!novo.trim()) return; await onAdicionar(novo); setNovo(""); };
  const salvar = async (i: Item) => { await onRenomear(i, texto); setEditando(null); };
  return (
    <div className="flex flex-col rounded-lg border bg-card p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">{def.rotulo}</h3>
        <span className="num text-xs text-muted-foreground">{itens.length} {itens.length === 1 ? "item" : "itens"}</span>
      </div>
      {children ? <div className="mt-2">{children}</div> : null}
      <div className="mt-3 flex gap-1">
        <Input aria-label={`Novo item em ${def.rotulo}`} className="h-8" placeholder="Novo item" value={novo} disabled={ocupado}
          onChange={(e) => setNovo(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void add(); }} />
        <Button size="sm" variant="outline" aria-label={`Adicionar em ${def.rotulo}`} disabled={ocupado || !novo.trim()} onClick={() => void add()}><Plus className="size-4" /></Button>
      </div>
      <ul className="mt-3 max-h-80 divide-y overflow-y-auto text-sm">
        {visiveis.map((i) => (
          <li key={i.nome} className="flex min-h-10 items-center gap-1 py-1">
            {editando === i.nome ? (
              <>
                <Input autoFocus aria-label={`Novo nome de ${i.nome}`} className="h-8 min-w-0 flex-1" value={texto} disabled={ocupado}
                  onChange={(e) => setTexto(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") void salvar(i); if (e.key === "Escape") setEditando(null); }} />
                <Button size="sm" variant="ghost" aria-label={`Salvar ${i.nome}`} disabled={ocupado} onClick={() => void salvar(i)}><Check className="size-4" /></Button>
                <Button size="sm" variant="ghost" aria-label="Cancelar edição" onClick={() => setEditando(null)}><X className="size-4" /></Button>
              </>
            ) : (
              <>
                <span className="min-w-0 flex-1 truncate" title={i.nome}>{i.nome}</span>
                {i.n ? <span className="num shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground" title="Em uso: renomeie para alterar ou juntar com outro item. Para excluir, troque o item nos cadastros primeiro.">{i.n} em uso</span> : null}
                <Button size="sm" variant="ghost" aria-label={`Renomear ${i.nome}`} disabled={ocupado} onClick={() => { setEditando(i.nome); setTexto(i.nome); }}><Pencil className="size-4" /></Button>
                {i.n ? null : <BotaoExcluir onConfirmar={() => void onExcluir(i)} />}
              </>
            )}
          </li>
        ))}
        {!visiveis.length ? <li className="py-3 text-xs text-muted-foreground">{q ? "Nada encontrado." : "Nenhum item cadastrado."}</li> : null}
      </ul>
    </div>
  );
}
