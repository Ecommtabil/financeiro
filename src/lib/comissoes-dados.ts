/** Leitura e gravação do cadastro de comissões. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { TablesInsert, TablesUpdate } from "@/integrations/supabase/types";
import type { Comissao } from "./comissoes";

export function useComissoes() {
  return useQuery({
    queryKey: ["comissoes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("comissoes").select("*").order("comissionado").order("created_at");
      if (error) throw error;
      return data as Comissao[];
    },
  });
}
export function useSalvarComissao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { id?: string; v: TablesInsert<"comissoes"> | TablesUpdate<"comissoes"> }) => {
      const { error } = p.id
        ? await supabase.from("comissoes").update(p.v).eq("id", p.id)
        : await supabase.from("comissoes").insert(p.v as TablesInsert<"comissoes">);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["comissoes"] }),
  });
}
export function useExcluirComissao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("comissoes").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["comissoes"] }),
  });
}
