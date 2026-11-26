// Início do fornecedor: entregas da semana com a confirmação diária, previsão do mês, pedidos de ajuda e valores a receber.
import { de, q, estado } from "../api.js";
import { h, svg, cartao, kpi, reais, hojeISO, vazio, aviso, relativo, num } from "../ui.js";
import { itemEntrega } from "./entregas.js";
import { itemAlerta, nomesCozinhas, distanciaKm } from "./comum.js";

export async function render(corpo) {
  const f = estado.fornecedor;
  async function desenhar() {
    const janela = estado.config.janela_atualizacao_diaria_dias ?? 7;
    const [semana, prev, alertas, pags, acordos] = await Promise.all([
      q(() => de("v_entregas").select("*").eq("fornecedor_id", f.id).in("status", ["programada", "em_transito"]).lte("data_prevista", hojeISO(janela)).order("data_prevista").limit(40)),
      q(() => de("previsoes").select("atualizado_em").eq("fornecedor_id", f.id).order("atualizado_em", { ascending: false }).limit(1)),
      q(() => de("alertas").select("*").eq("tipo", "necessidade").in("status", ["aberto", "em_atendimento"]).eq("uf", f.uf).order("criado_em", { ascending: false }).limit(6)),
      q(() => de("pagamentos").select("status, valor_acordado, valor_pago").eq("fornecedor_id", f.id).in("status", ["pendente", "pago_informado"])),
      q(() => de("acordos").select("produto_id").eq("fornecedor_id", f.id).eq("ativo", true)),
    ]);
    const hoje = hojeISO();
    const pendHoje = semana.filter((e) => e.status === "programada" && e.data_prevista >= hoje && (!e.ultima_atualizacao || e.ultima_atualizacao.slice(0, 10) < hoje));
    const meusProdutos = new Set(acordos.map((a) => a.produto_id));
    const nomes = await nomesCozinhas(alertas.map((a) => a.cozinha_id));
    const pos = alertas.length ? Object.fromEntries((await q(() => de("cozinhas").select("id, lat, lon").in("id", alertas.map((a) => a.cozinha_id)))).map((c) => [c.id, c])) : {};
    alertas.forEach((a) => (a.distancia = distanciaKm(f, pos[a.cozinha_id])));
    alertas.sort((a, b) => meusProdutos.has(b.produto_id) - meusProdutos.has(a.produto_id) || (a.distancia ?? 999) - (b.distancia ?? 999));
    const ultima = prev[0]?.atualizado_em;
    const previsaoOk = ultima && ultima.slice(0, 7) === hoje.slice(0, 7);

    corpo.replaceChildren(
      h("section.cartao.escuro", { style: { padding: "26px" } },
        h("span.sobretitulo", { style: { color: "#44e500" } }, `${f.municipio ?? ""}${f.uf ? "/" + f.uf : ""}`),
        h("h1", { style: { marginTop: "8px", color: "#fff" } }, f.nome),
        h("p.suave", { style: { marginTop: "6px" } }, pendHoje.length ? `${pendHoje.length} entrega(s) esperam a sua confirmação de hoje.` : "Tudo confirmado por hoje."),
        h("div.acoes-form", { style: { justifyContent: "flex-start", marginTop: "16px" } },
          h("a.botao.verde", { href: "#/entregas" }, svg("caminhao"), "Entregas da semana"),
          h("a.botao.secundario", { href: "#/previsoes" }, svg("previsao"), "Previsão de 6 meses"))),
      h("div", { style: { height: "18px" } }),
      h("div.grade.g4",
        kpi("Entregas em 7 dias", semana.length, `${semana.filter((e) => e.status === "em_transito").length} em trânsito`),
        kpi("Confirmar hoje", pendHoje.length, "atualização diária", pendHoje.length ? "alerta" : "bom"),
        kpi("A receber", pags.filter((p) => p.status === "pendente").reduce((s, p) => s + Number(p.valor_acordado), 0), `${pags.filter((p) => p.status === "pendente").length} entrega(s)`, "", reais),
        kpi("Pagamentos para confirmar", pags.filter((p) => p.status === "pago_informado").length, "já informados pelas cozinhas")),
      h("div", { style: { height: "18px" } }),
      h("div.grade.g2",
        cartao("Entregas desta semana", "Na semana da entrega, abra cada uma e confirme as quantidades do dia. No dia, avise quando sair da propriedade.",
          semana.length ? h("div.lista", semana.slice(0, 8).map(itemEntrega)) : vazio("Nenhuma entrega nos próximos 7 dias")),
        h("div.grade",
          cartao("Previsão de oferta", "A previsão dos próximos 6 meses precisa ser revista todo mês.",
            previsaoOk ? aviso(`Revista neste mês, ${relativo(ultima)}.`, "verde", "check") : aviso("Ainda não revista neste mês.", "", "relogio"),
            h("div.acoes-form", { style: { marginTop: "12px" } }, h("a.botao.secundario.pequeno", { href: "#/previsoes" }, "Abrir previsão"))),
          cartao("Pedidos de ajuda na sua UF", "Cozinhas que precisam de um produto agora. Primeiro os produtos que você já fornece; depois os mais próximos.",
            alertas.length ? h("div.lista", alertas.slice(0, 4).map((a) => itemAlerta(a, nomes))) : vazio("Nenhum pedido aberto")))));
  }
  await desenhar();
  const ouvir = () => desenhar().catch(() => {});
  document.addEventListener("cozinhas:mudou", ouvir);
  return () => document.removeEventListener("cozinhas:mudou", ouvir);
}
