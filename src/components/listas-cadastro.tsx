import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ListChecks } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useConfig, useSalvarConfig } from "@/lib/config";
import { useLista } from "@/lib/dados";
import { COLUNAS_USO, itensSalvos, padronizar, type LinhaUso, type TabelaUso, type UsoListas } from "@/lib/listas";

/** Pré-cadastro de categorias, pagamentos, bancos e listas das entradas (salvo em config.carteira_listas com prefixo cad_). */
export type ChaveLista = "cad_categorias" | "cad_pgtos" | "cad_bancos" | "cad_carteiras" | "cad_grupos" | "cad_setores" | "cad_regimes";
const ROTULO: Record<ChaveLista, string> = { cad_categorias: "Categorias", cad_pgtos: "Pagamentos", cad_bancos: "Bancos", cad_carteiras: "Carteiras", cad_grupos: "Grupos", cad_setores: "Setores", cad_regimes: "Regimes" };
const sel = "h-7 max-w-44 rounded-md border border-input bg-background px-1.5 text-sm";

const limpar = (k: ChaveLista, v: string) => padronizar(k, v);
const unicos = (k: ChaveLista, l: (string | null | undefined)[]) =>
  [...new Set(l.map((v) => limpar(k, v ?? "")).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));

export function useListasCadastro() {
  const { data: cfg } = useConfig();
  const salvar = useSalvarConfig();
  const { data: saidas = [] } = useLista("saidas");
  const { data: entradas = [] } = useLista("entradas");
  const { data: pessoais = [] } = useLista("entradas_pessoais");
  const todas = (cfg?.carteira_listas ?? {}) as Record<string, unknown>;
  const salvas = (k: ChaveLista) => itensSalvos(todas, k);
  const listas = useMemo(() => ({
    cad_categorias: unicos("cad_categorias", [...salvas("cad_categorias"), ...saidas.map((s) => s.categoria)]),
    cad_pgtos: unicos("cad_pgtos", [...salvas("cad_pgtos"), ...saidas.map((s) => s.pgto)]),
    cad_bancos: unicos("cad_bancos", [...salvas("cad_bancos"), ...saidas.map((s) => s.banco), ...entradas.map((e) => e.banco), ...pessoais.map((p) => p.banco)]),
    cad_carteiras: unicos("cad_carteiras", [...salvas("cad_carteiras"), ...entradas.map((e) => e.carteira)]),
    cad_grupos: unicos("cad_grupos", [...salvas("cad_grupos"), ...entradas.map((e) => e.grupo)]),
    cad_setores: unicos("cad_setores", [...salvas("cad_setores"), ...entradas.map((e) => e.setor)]),
    cad_regimes: unicos("cad_regimes", [...salvas("cad_regimes"), ...entradas.map((e) => e.regime)]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [cfg, saidas, entradas, pessoais]);
  const gravar = (k: ChaveLista, l: string[]) => salvar.mutateAsync({ carteira_listas: { ...todas, [k]: unicos(k, l) } as never });
  const gravarTodas = (novas: Record<ChaveLista, string[]>) => salvar.mutateAsync({
    carteira_listas: { ...todas, ...Object.fromEntries((Object.keys(novas) as ChaveLista[]).map((k) => [k, unicos(k, novas[k])])) } as never,
  });
  return { listas, salvas, gravar, gravarTodas, limpar };
}

/** Select ligado ao pré-cadastro; "+ novo…" adiciona à lista e já escolhe. */
export function SelLista({ lista, value, onChange, vazio = "—" }: { lista: ChaveLista; value: string | null; onChange: (v: string | null) => void; vazio?: string }) {
  const { listas, salvas, gravar } = useListasCadastro();
  const ops = listas[lista];
  const atual = value ?? "";
  return (
    <select className={sel} value={atual} onChange={async (e) => {
      const v = e.target.value;
      if (v === "__novo") {
        const n = limpar(lista, window.prompt(`Novo item em ${ROTULO[lista]}:`) ?? "");
        if (!n) return;
        if (!ops.includes(n)) await gravar(lista, [...salvas(lista), n]);
        onChange(n);
      } else onChange(v || null);
    }}>
      <option value="">{vazio}</option>
      {atual && !ops.includes(atual) ? <option value={atual}>{atual}</option> : null}
      {ops.map((o) => <option key={o} value={o}>{o}</option>)}
      <option value="__novo">+ novo…</option>
    </select>
  );
}

export function SelDia({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <select className={`${sel} num w-16`} value={value ?? ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">—</option>
      {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}</option>)}
    </select>
  );
}

/** Atalho para a tela onde todas as listas são editadas. */
export function BotaoListas() {
  return <Button asChild variant="outline" size="sm" className="h-8"><Link to="/listas"><ListChecks className="size-4" />Listas</Link></Button>;
}

/** Onde cada item das listas é usado nos cadastros. */
export function useUsoListas() {
  return useQuery({
    queryKey: ["listas-uso"],
    queryFn: async () => {
      const pares = await Promise.all((Object.keys(COLUNAS_USO) as TabelaUso[]).map(async (t) => {
        const { data, error } = await supabase.from(t as "saidas").select(COLUNAS_USO[t]);
        if (error) throw error;
        return [t, (data ?? []) as unknown as LinhaUso[]] as const;
      }));
      return Object.fromEntries(pares) as UsoListas;
    },
  });
}
