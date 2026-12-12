import { tituloCaso } from "./format";
import { norm } from "./importacao";

/** Seed inicial de categorias semânticas de cartão (lista cad_categorias). */
export const CATEGORIAS_CARTAO_PADRAO = [
  "Alimentação",
  "Mercado",
  "Combustível",
  "Transporte",
  "Assinaturas",
  "Saúde",
  "Educação",
  "Lazer",
  "Moradia",
  "Seguros",
  "Tecnologia",
  "Vestuário",
  "Serviços",
  "Parcelamentos",
  "Projeção",
  "Outros",
] as const;

export type CategoriaCartaoPadrao = (typeof CATEGORIAS_CARTAO_PADRAO)[number];

type Regra = { cat: CategoriaCartaoPadrao; palavras: string[] };

/** Ordem importa: primeira regra que casar vence. */
const REGRAS: Regra[] = [
  {
    cat: "Assinaturas",
    palavras: [
      "NETFLIX", "SPOTIFY", "PRIME VIDEO", "AMAZON PRIME", "AMAZONPRIME", "DISNEY", "GLOBOPLAY", "YOUTUBE",
      "DEEZER", "APPLE.COM/BILL", "ICLOUD", "MICROSOFT 365", "MICROSOFT*MICROSOFT", "GOOGLE ONE", "GOOGLE WORKSPACE",
      "DROPBOX", "CANVA", "OPENAI", "CHATGPT", "ANTHROPIC", "CLAUDE", "ADOBE", "HBO", "PARAMOUNT", "TELECINE",
      "LINKEDIN", "MELI MAIS", "LOVABLE", "ZOOM.COM", "ZOOM.US", "GITHUB", "VERCEL", "CURSOR", "NOTION",
    ],
  },
  {
    cat: "Combustível",
    palavras: ["POSTO", "SHELL", "IPIRANGA", "PETROBRAS", "BR MANIA", "ALE COMBUST", "TEXACO", "RAIZEN", "COMBUSTIVEL", "COMBUSTÍVEL"],
  },
  {
    cat: "Alimentação",
    palavras: [
      "IFOOD", "IFOOD", "RAPPI", "UBER EATS", "RESTAURANTE", "RESTAURANT", "PADARIA", "LANCHONETE", "PIZZARIA",
      "HAMBURGU", "MCDONALD", "BURGER", "SUBWAY", "OUTBACK", "STARBUCKS", "CAFETERIA", "BAR ", "CHURRASC",
      "SORVETE", "ACAI", "AÇAÍ", "DELIVERY",
    ],
  },
  {
    cat: "Mercado",
    palavras: ["MERCADO", "SUPERMERCADO", "ATACADAO", "ATACADÃO", "CARREFOUR", "EXTRA ", "ASSAI", "ASSAÍ", "PAO DE ACUCAR", "PÃO DE AÇÚCAR", "SAMS CLUB", "MAKRO", "HORTIFRUTI"],
  },
  {
    cat: "Transporte",
    palavras: ["UBER", "99APP", "99 POP", "CABIFY", "METRO", "MÉTRÔ", "ONIBUS", "ÔNIBUS", "PEDAGIO", "PEDÁGIO", "ESTACIONAMENTO", "PARKING", "GOL LINHAS", "AZUL ", "LATAM", "TAP AIR", "PASSAGEM"],
  },
  {
    cat: "Saúde",
    palavras: ["FARMACIA", "FARMÁCIA", "DROGARIA", "DROGA RAIA", "DROGASIL", "PANVEL", "HOSPITAL", "CLINICA", "CLÍNICA", "LABORATOR", "DENTISTA", "ODONTO", "PLANO DE SAUDE", "UNIMED", "SULAMERICA"],
  },
  {
    cat: "Educação",
    palavras: ["ESCOLA", "FACULDADE", "UNIVERSIDADE", "CURSO", "UDACITY", "COURSERA", "UDEMY", "ALURA", "IDIOMA", "COLEGIO", "COLÉGIO"],
  },
  {
    cat: "Lazer",
    palavras: ["CINEMA", "THEATER", "TEATRO", "SHOW ", "INGRESSO", "STEAM", "PLAYSTATION", "XBOX", "NINTENDO", "PARQUE", "VIAGEM", "HOTEL", "BOOKING", "AIRBNB"],
  },
  {
    cat: "Moradia",
    palavras: ["CONDOMINIO", "CONDOMÍNIO", "ALUGUEL", "ENERGIA", "CEMIG", "ENEL", "CPFL", "SABESP", "SANEAGO", "AGUA", "ÁGUA", "GAS NATURAL", "GÁS NATURAL", "CLARO NET", "VIVO FIBRA", "OI FIBRA"],
  },
  {
    cat: "Seguros",
    palavras: ["SEGURO", "SEGURADORA", "PORTO SEGURO", "ALLIANZ", "TOKIO MARINE", "AKAD SEGUROS", "BRADESCO AUTO", "MAPFRE", "SUL AMERICA", "CARTAO PROTEGIDO", "CARTÃO PROTEGIDO", "ANUIDADE"],
  },
  {
    cat: "Tecnologia",
    palavras: ["AMAZON.COM", "AMAZON BR", "AMAZONMKTPLC", "MAGALU", "MAGAZINE LUIZA", "AMERICANAS", "KABUM", "PICHAU", "FAST SHOP", "APPLE STORE", "SAMSUNG"],
  },
  {
    cat: "Vestuário",
    palavras: ["RENNER", "C&A", "CEA ", "ZARA", "SHEIN", "NIKE", "ADIDAS", "CENTAURO", "HERING", "RIACHUELO", "LOJAS AMERICANAS ROUPA"],
  },
  {
    cat: "Serviços",
    palavras: ["ASAAS", "CONTABIL", "CONTÁBIL", "CARTORIO", "CARTÓRIO", "CORREIOS", "SERASA", "SPC ", "TAG PORTO", "SEM PARAR", "CONECTCAR", "VIVO", "TIM ", "CLARO", "OI "],
  },
];

export function sugerirCategoriaLocal(descricao: string, tipo: "PONTUAL" | "PARCELA" | "ASSINATURA"): string {
  const n = norm(descricao);
  if (!n) return "Outros";
  if (/projecao|projeção|ajuste fatura/i.test(n) || tipo === "ASSINATURA" && /ajuste/i.test(n)) return "Projeção";
  for (const r of REGRAS) {
    if (r.palavras.some((p) => n.includes(norm(p)))) return r.cat;
  }
  if (tipo === "ASSINATURA") return "Assinaturas";
  if (tipo === "PARCELA") return "Parcelamentos";
  return "Outros";
}

/** Merge do seed em carteira_listas.cad_categorias sem remover itens do usuário. */
export function garantirCategoriasPadrao(
  carteiraListas: Record<string, unknown> | null | undefined,
): { listas: Record<string, unknown>; mudou: boolean } {
  const base = { ...(carteiraListas ?? {}) };
  const atuais = Array.isArray(base["cad_categorias"])
    ? (base["cad_categorias"] as unknown[]).map((v) => tituloCaso(String(v))).filter(Boolean)
    : [];
  const set = new Set(atuais);
  let mudou = false;
  for (const c of CATEGORIAS_CARTAO_PADRAO) {
    if (!set.has(c)) {
      set.add(c);
      mudou = true;
    }
  }
  if (!mudou) return { listas: base, mudou: false };
  const merged = [...set].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return { listas: { ...base, cad_categorias: merged }, mudou: true };
}

export type FatRef = { id: string; competencia: string; status: string };
export type ItemCatRef = {
  fatura_id: string;
  incluir: boolean;
  valor: number | string;
  categoria: string | null;
};

export type AgregadoCategoria = {
  porCompetencia: Array<Record<string, string | number>>;
  porCategoria: Array<{ categoria: string; total: number; pct: number }>;
  categoriasTop: string[];
  total: number;
};

const TOP_N = 8;

/** Agrega itens incluídos de faturas confirmadas: competência × categoria + ranking. */
export function agregarGastosPorCategoria(
  faturas: FatRef[],
  itens: ItemCatRef[],
): AgregadoCategoria {
  const confirmadas = new Set(faturas.filter((f) => f.status === "confirmada").map((f) => f.id));
  const compPorFatura = new Map(faturas.map((f) => [f.id, f.competencia]));
  const somaCat = new Map<string, number>();
  const somaCompCat = new Map<string, Map<string, number>>();

  for (const i of itens) {
    if (!i.incluir || !confirmadas.has(i.fatura_id)) continue;
    const v = Number(i.valor);
    if (!(v > 0)) continue;
    const cat = (tituloCaso(i.categoria ?? "") || "Outros");
    const comp = compPorFatura.get(i.fatura_id) ?? "";
    somaCat.set(cat, (somaCat.get(cat) ?? 0) + v);
    if (!somaCompCat.has(comp)) somaCompCat.set(comp, new Map());
    const m = somaCompCat.get(comp)!;
    m.set(cat, (m.get(cat) ?? 0) + v);
  }

  const total = [...somaCat.values()].reduce((s, n) => s + n, 0);
  const porCategoria = [...somaCat.entries()]
    .map(([categoria, t]) => ({
      categoria,
      total: Math.round(t * 100) / 100,
      pct: total > 0 ? Math.round((t / total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const top = porCategoria.slice(0, TOP_N).map((c) => c.categoria);
  const topSet = new Set(top);

  const competencias = [...somaCompCat.keys()].sort();
  const porCompetencia = competencias.map((comp) => {
    const m = somaCompCat.get(comp)!;
    const row: Record<string, string | number> = { competencia: comp };
    let outros = 0;
    for (const [cat, v] of m) {
      if (topSet.has(cat)) row[cat] = Math.round(v * 100) / 100;
      else outros += v;
    }
    if (outros > 0 || porCategoria.length > TOP_N) row["Demais"] = Math.round(outros * 100) / 100;
    return row;
  });

  const categoriasTop = top.length && porCategoria.length > TOP_N ? [...top, "Demais"] : top.length ? top : ["Outros"];

  return { porCompetencia, porCategoria, categoriasTop, total: Math.round(total * 100) / 100 };
}
