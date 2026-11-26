// Oferta prevista pelos fornecedores contra a demanda estimada das cozinhas, mês a mês, nos próximos 6 meses.
import { rpc, estado, ehGestor } from "../api.js";
import { h, cabecalho, cartao, aviso, selecao, segmentado, num, mes, mesLongo, esqueleto } from "../ui.js";
import { trocarBusca } from "../app.js";
import { UFS } from "./painel.js";

export async function render(corpo, params, busca) {
  let uf = ehGestor() ? busca.get("uf") || "" : estado.perfil.uf;
  let mesSel = busca.get("mes") || "";
  const area = h("div");
  const filtro = ehGestor() ? selecao([["", "Brasil inteiro"], ...UFS.map((u) => [u, u])], uf, { "aria-label": "Filtrar por UF", style: { width: "auto", minWidth: "170px" } }) : null;
  filtro?.addEventListener("change", () => { uf = filtro.value; trocarBusca({ uf: uf || null }); desenhar(); });
  corpo.append(cabecalho("Planejamento", "Oferta e demanda",
    "Quanto os fornecedores preveem entregar em cada mês e quanto as cozinhas precisam. Onde a barra de oferta fica menor que a de demanda, falta fornecedor ou acordo.", filtro), area);

  async function desenhar() {
    area.replaceChildren(esqueleto(4, 80));
    const linhas = await rpc("oferta_demanda", { p_uf: uf || null });
    const meses = [...new Set(linhas.map((l) => l.mes))];
    if (!meses.includes(mesSel)) mesSel = meses[0];
    const doMes = linhas.filter((l) => l.mes === mesSel);
    const maximo = Math.max(1, ...doMes.map((l) => Math.max(Number(l.oferta), Number(l.demanda))));
    const porProd = {};
    linhas.forEach((l) => ((porProd[l.produto_id] ??= { nome: l.produto, unidade: l.unidade, m: {} }).m[l.mes] = Number(l.oferta) - Number(l.demanda)));
    area.replaceChildren(
      aviso("Demanda estimada pelo levantamento de 2025: pedido quinzenal vezes 2; sem quinzenal, o mensal; sem os dois, o bimestral dividido por 2. A oferta vem da previsão de 6 meses dos fornecedores.", "azul"),
      h("div", { style: { height: "14px" } }),
      segmentado(meses.map((m) => [m, mes(m)]), mesSel, (v) => { mesSel = v; trocarBusca({ mes: v }); desenhar(); }, "Mês"),
      h("div", { style: { height: "14px" } }),
      h("div.grade.g-lado",
        cartao(`Oferta e demanda em ${mesLongo(mesSel)}`, "Azul: oferta prevista pelos fornecedores. Barro: demanda estimada das cozinhas.",
          h("div.legenda", { style: { marginBottom: "12px" } }, h("span", { style: { "--c": "var(--azul)" } }, "Oferta prevista"), h("span", { style: { "--c": "var(--barro)" } }, "Demanda estimada")),
          h("div.barras", doMes.map((l) => {
            const saldo = Number(l.oferta) - Number(l.demanda);
            const o = h("i.b.oferta", { style: { width: "0%" } }), d = h("i.b.demanda", { style: { width: "0%" } });
            requestAnimationFrame(() => requestAnimationFrame(() => { o.style.width = `${(Number(l.oferta) / maximo) * 100}%`; d.style.width = `${(Number(l.demanda) / maximo) * 100}%`; }));
            return h("div.linha", h("span", l.produto), h("div.par", { role: "img", "aria-label": `${l.produto}: oferta ${num(l.oferta)} e demanda ${num(l.demanda)} ${l.unidade}` }, o, d),
              h("span.num", { style: { textAlign: "right", fontWeight: "700", color: saldo < 0 ? "var(--perigo)" : "var(--verde-escuro)" } }, `${saldo < 0 ? "" : "+"}${num(saldo)} ${l.unidade === "dúzia" ? "dz" : "kg"}`));
          }))),
        cartao("Saldo nos 6 meses", "Oferta menos demanda em cada mês. Vermelho: falta. Verde: sobra.",
          h("div.tabela-envolve", h("table.tabela", h("thead", h("tr", h("th", "Produto"), meses.map((m) => h("th.dir", mes(m))))),
            h("tbody", Object.values(porProd).map((p) => h("tr", h("td", p.nome), meses.map((m) => {
              const v = p.m[m] ?? 0;
              return h("td.dir", { style: { background: v < 0 ? "var(--perigo-100)" : "var(--verde-100)", color: v < 0 ? "var(--perigo)" : "var(--verde-escuro)", fontWeight: "700" } }, num(v));
            })))))))));
  }
  await desenhar();
}
