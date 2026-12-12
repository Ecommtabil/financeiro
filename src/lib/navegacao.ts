export const ABAS_CADASTRO = [
  { id: "entradas-esc", label: "Entradas do escritório" },
  { id: "entradas-pes", label: "Entradas pessoais" },
  { id: "saidas-esc", label: "Saídas do escritório" },
  { id: "saidas-pes", label: "Saídas pessoais" },
  { id: "comissoes", label: "Comissões" },
] as const;

export type AbaCadastro = (typeof ABAS_CADASTRO)[number]["id"];

export function abaCadastro(value: unknown): AbaCadastro {
  return ABAS_CADASTRO.find((aba) => aba.id === value)?.id ?? "entradas-esc";
}