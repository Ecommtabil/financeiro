/** Leitura e gravação das provisões e dos lançamentos que as levam à DRE. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Json, TablesInsert, TablesUpdate } from "@/integrations/supabase/types";
import { chaveCatDRE } from "./calc";
import type { Config } from "./config";
import { CAT_PESSOAL, ORIGEM_PROVISAO, type LancamentosDRE, type Provisao } from "./provisoes";

export function useProvisoes() {
  return useQuery({
    queryKey: ["provisoes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("provisoes").select("*").order("created_at");
      if (error) throw error;
      return data as Provisao[];
    },
  });
}

export type NovaProvisao = Partial<Provisao> & { tipo: string };
/** Linha completa (mesmas colunas em todas) para gravar várias de uma vez. */
const completa = (p: NovaProvisao): TablesInsert<"provisoes"> => ({
  id: p.id ?? crypto.randomUUID(), tipo: p.tipo, descricao: p.descricao ?? "", processo: p.processo ?? null, inicio: p.inicio ?? null, fim: p.fim ?? null,
  valor: p.valor ?? 0, valor_terceiro: p.valor_terceiro ?? 0, comissionado: p.comissionado ?? null, percentual: p.percentual ?? null,
  ferias: p.ferias ?? true, decimo: p.decimo ?? true, fgts: p.fgts ?? true,
  valor_ferias: p.valor_ferias ?? null, valor_decimo: p.valor_decimo ?? null, valor_fgts: p.valor_fgts ?? null, origem: p.origem ?? "manual", valores_mensais: p.valores_mensais ?? {},
});

export function useSalvarProvisoes() {
  const qc = useQueryClient();
  return useMutation({
    // Com id grava só os campos enviados, para duas edições seguidas da mesma linha não se desfazerem.
    onMutate: (linhas: NovaProvisao[]) => {
      void qc.cancelQueries({ queryKey: ["provisoes"] });
      const prev = qc.getQueryData<Provisao[]>(["provisoes"]);
      if (prev && linhas.some((l) => l.id)) {
        const patches = new Map(linhas.flatMap((l) => l.id ? [[l.id, l] as const] : []));
        qc.setQueryData<Provisao[]>(["provisoes"], prev.map((p) => (patches.has(p.id) ? { ...p, ...patches.get(p.id) } : p)));
      }
      return { prev };
    },
    mutationFn: async (linhas: NovaProvisao[]) => {
      const novas = linhas.filter((l) => !l.id).map(completa);
      if (novas.length) { const { error } = await supabase.from("provisoes").insert(novas); if (error) throw error; }
      const grupos = new Map<string, { patch: TablesUpdate<"provisoes">; ids: string[] }>();
      for (const { id, user_id: _u, created_at: _c, ...patch } of linhas.filter((l) => l.id)) {
        const k = JSON.stringify(patch), g = grupos.get(k) ?? { patch, ids: [] as string[] };
        if (id) g.ids.push(id);
        grupos.set(k, g);
      }
      for (const g of grupos.values()) { const { error } = await supabase.from("provisoes").update(g.patch).in("id", g.ids); if (error) throw error; }
    },
    onError: (_e, _v, ctx) => { if (ctx?.prev) qc.setQueryData(["provisoes"], ctx.prev); },
    onSettled: () => qc.invalidateQueries({ queryKey: ["provisoes"] }),
  });
}

export function useExcluirProvisao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("provisoes").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["provisoes"] }),
  });
}

const ok = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); };

/** Grava (ou atualiza) os lançamentos das provisões; as provisões de pessoal entram em "Custos com pessoal" da DRE. */
export function useIncluirNoDRE() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ l, cfg }: { l: LancamentosDRE; cfg: Config }) => {
      for (const s of l.saidas) if (s.id) ok(await supabase.from("saidas").update(s.v).eq("id", s.id));
      for (const e of l.entradas) if (e.id) ok(await supabase.from("entradas").update(e.v).eq("id", e.id));
      const ns = l.saidas.filter((s) => !s.id).map((s) => s.v), ne = l.entradas.filter((e) => !e.id).map((e) => e.v);
      if (ns.length) ok(await supabase.from("saidas").insert(ns));
      if (ne.length) ok(await supabase.from("entradas").insert(ne));
      if (l.excluirSaidas.length) ok(await supabase.from("saidas").delete().in("id", l.excluirSaidas));
      if (l.excluirEntradas.length) ok(await supabase.from("entradas").delete().in("id", l.excluirEntradas));
      const mapa = (cfg.dre_map ?? {}) as Record<string, string>, k = chaveCatDRE(CAT_PESSOAL);
      if (!mapa[k]) ok(await supabase.from("config").update({ dre_map: { ...mapa, [k]: "PES" } as NonNullable<Json> }).eq("user_id", cfg.user_id));
    },
    onSettled: () => Promise.all(["saidas", "entradas", "config"].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  });
}

export function useRetirarDoDRE() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      ok(await supabase.from("saidas").delete().eq("origem", ORIGEM_PROVISAO));
      ok(await supabase.from("entradas").delete().eq("origem", ORIGEM_PROVISAO));
    },
    onSettled: () => Promise.all(["saidas", "entradas"].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  });
}
