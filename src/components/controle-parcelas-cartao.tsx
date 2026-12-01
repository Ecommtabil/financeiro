import { Fragment, useEffect, useMemo, useState } from "react";
import { formatarBRL, formatarMes } from "@/lib/format";
import {
  anosDasParcelas,
  matrizParcelasAno,
  projetarParcelasCartao,
  type CartaoRef,
  type FaturaRef,
  type ItemParcelaRef,
} from "@/lib/parcelas-cartao";

const seletor = "h-8 rounded-md border border-input bg-background px-2 text-sm";
const sticky = "sticky left-0 z-10 bg-card";
const stickyMuted = "sticky left-0 z-10 bg-muted";

function cel(v: number | undefined) {
  return v && v > 0 ? formatarBRL(v) : "—";
}

export function ControleParcelasCartao({
  cartoes,
  faturas,
  itens,
  cartaoId,
}: {
  cartoes: CartaoRef[];
  faturas: FaturaRef[];
  itens: ItemParcelaRef[];
  cartaoId: string | null;
}) {
  const projetadas = useMemo(
    () => projetarParcelasCartao({ cartoes, faturas, itens, cartaoId }),
    [cartoes, faturas, itens, cartaoId],
  );
  const anos = useMemo(() => anosDasParcelas(projetadas), [projetadas]);
  const [ano, setAno] = useState<number>(() => anos[anos.length - 1] ?? new Date().getFullYear());

  useEffect(() => {
    if (!anos.length) return;
    if (!anos.includes(ano)) setAno(anos[anos.length - 1]!);
  }, [anos, ano]);

  const matriz = useMemo(() => matrizParcelasAno(projetadas, ano), [projetadas, ano]);
  const consolidado = !cartaoId;

  if (!projetadas.length) {
    return (
      <div className="surface-card p-4">
        <p className="label-eyebrow">Parcelas</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Confirme faturas com parcelas para ver o controle mês a mês.
        </p>
      </div>
    );
  }

  const grupos = consolidado
    ? matriz.totaisPorCartao.map((t) => ({
      cartaoId: t.cartaoId,
      cartaoNome: t.cartaoNome,
      linhas: matriz.linhas.filter((l) => l.cartaoId === t.cartaoId),
      total: t,
    }))
    : [{
      cartaoId: matriz.linhas[0]?.cartaoId ?? "",
      cartaoNome: matriz.linhas[0]?.cartaoNome ?? "",
      linhas: matriz.linhas,
      total: matriz.totaisPorCartao[0] ?? {
        cartaoId: "", cartaoNome: "", porMes: matriz.meses.map(() => 0), totalAno: 0,
      },
    }];

  return (
    <div className="surface-card overflow-hidden p-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <p className="label-eyebrow">Parcelas</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Projeção mês a mês{cartaoId ? " deste cartão" : " — consolidado separado por cartão"}.
          </p>
        </div>
        <label className="grid gap-1 text-xs text-muted-foreground">Ano
          <select className={seletor} value={ano} onChange={(e) => setAno(Number(e.target.value))}>
            {anos.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
      </div>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[960px] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              {consolidado ? <th className={`${sticky} w-28 min-w-28 px-2 py-2`}>Cartão</th> : null}
              <th className={`${sticky} px-2 py-2 ${consolidado ? "left-28" : ""}`}>Descrição</th>
              <th className="px-2 py-2 whitespace-nowrap">Parc.</th>
              {matriz.meses.map((m) => {
                const [, mes] = m.split("-").map(Number);
                return <th key={m} className="num px-2 py-2 text-right whitespace-nowrap">{formatarMes(ano, mes!)}</th>;
              })}
              <th className="num px-2 py-2 text-right">Total {ano}</th>
            </tr>
          </thead>
          <tbody>
            {grupos.map((g) => (
              <Fragment key={g.cartaoId || "unico"}>
                {g.linhas.map((l) => {
                  const totalAno = matriz.meses.reduce((s, m) => s + (l.valoresMes[m] ?? 0), 0);
                  return (
                    <tr key={l.id} className="border-b border-border/60">
                      {consolidado ? (
                        <td className={`${sticky} w-28 min-w-28 max-w-28 truncate px-2 py-1.5 text-xs text-muted-foreground`}>{l.cartaoNome}</td>
                      ) : null}
                      <td
                        className={`${sticky} max-w-[14rem] truncate px-2 py-1.5 ${consolidado ? "left-28" : ""}`}
                        title={l.descricao}
                      >
                        {l.descricao}
                      </td>
                      <td className="num px-2 py-1.5 whitespace-nowrap text-muted-foreground">
                        {l.parcelaAtual}/{l.parcelasTotal}
                      </td>
                      {matriz.meses.map((m) => (
                        <td key={m} className="num px-2 py-1.5 text-right whitespace-nowrap">{cel(l.valoresMes[m])}</td>
                      ))}
                      <td className="num px-2 py-1.5 text-right font-medium whitespace-nowrap">{cel(totalAno)}</td>
                    </tr>
                  );
                })}
                {consolidado && g.linhas.length ? (
                  <tr className="border-b border-border bg-muted/40 text-xs">
                    <td className={`${stickyMuted} px-2 py-1.5 font-medium`} colSpan={2}>Subtotal {g.cartaoNome}</td>
                    <td className="px-2 py-1.5" />
                    {g.total.porMes.map((v, i) => (
                      <td key={matriz.meses[i]} className="num px-2 py-1.5 text-right font-medium whitespace-nowrap">{cel(v)}</td>
                    ))}
                    <td className="num px-2 py-1.5 text-right font-semibold whitespace-nowrap">{cel(g.total.totalAno)}</td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
            <tr className="bg-muted font-semibold">
              <td className={`${stickyMuted} px-2 py-2`} colSpan={consolidado ? 2 : 1}>
                {consolidado ? "Total geral" : "Total"}
              </td>
              <td className="px-2 py-2" />
              {matriz.totalGeral.porMes.map((v, i) => (
                <td key={matriz.meses[i]} className="num px-2 py-2 text-right whitespace-nowrap">{cel(v)}</td>
              ))}
              <td className="num px-2 py-2 text-right whitespace-nowrap">{cel(matriz.totalGeral.totalAno)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      {!matriz.linhas.length ? (
        <p className="mt-3 text-sm text-muted-foreground">Nenhuma parcela com valor em {ano}.</p>
      ) : null}
    </div>
  );
}
