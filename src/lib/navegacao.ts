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

export const ABAS_PROVISOES = [
  { id: "resumo", label: "Resumo e DRE" },
  { id: "pessoal", label: "Pessoal" },
  { id: "outras", label: "Outras provisões" },
  { id: "periciais", label: "Cálculos periciais" },
  { id: "societarios", label: "Atos societários" },
  { id: "irpf", label: "Imposto de renda PF" },
  { id: "relatorio", label: "Relatório" },
] as const;

export type AbaProvisao = (typeof ABAS_PROVISOES)[number]["id"];

export function abaProvisao(value: unknown): AbaProvisao {
  return ABAS_PROVISOES.find((aba) => aba.id === value)?.id ?? "resumo";
}
