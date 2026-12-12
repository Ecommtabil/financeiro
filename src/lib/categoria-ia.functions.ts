/** Stub visual Lovable — sugere categorias locais fictícias sem chamar servidor. */
export async function sugerirCategoriasIa(op: {
  data: {
    categoriasConhecidas: string[];
    itens: Array<{ id: string; descricao: string }>;
    permitirIa: true;
  };
}): Promise<Array<{ id: string; categoria: string; nova: boolean }>> {
  const conhecidas = new Set(op.data.categoriasConhecidas.map((c) => c.toUpperCase()));
  return op.data.itens.map((i) => {
    const d = i.descricao.toUpperCase();
    let categoria = "Outros";
    if (/IFOOD|RESTAUR|PADARIA/.test(d)) categoria = "Alimentação";
    else if (/POSTO|SHELL|IPIRANGA/.test(d)) categoria = "Combustível";
    else if (/UBER|99 |AZUL|GOL /.test(d)) categoria = "Transporte";
    else if (/NETFLIX|SPOTIFY|OPENAI|AMAZON MUSIC/.test(d)) categoria = "Assinaturas";
    else if (/SEGURO|CHUBB|ALLIANZ/.test(d)) categoria = "Seguros";
    const nova = !conhecidas.has(categoria.toUpperCase());
    return { id: i.id, categoria, nova };
  });
}
