// Início da cozinha: o dia de hoje, o que está chegando, o estoque que pede atenção e quem precisa de ajuda por perto.
import { de, q, estado } from "../api.js";
import { h, svg, cartao, barra, chip, NIVEL, qtd, reais, numFlex, hojeISO, data, vazio, aviso, num } from "../ui.js";
import { itemEntrega } from "./entregas.js";
import { modalCumprir, modalPedirAjuda, itemAlerta, nomesCozinhas, distanciaKm } from "./comum.js";

const SAUDACAO = () => { const hr = Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }).format(new Date())); return hr < 12 ? "Bom dia" : hr < 18 ? "Boa tarde" : "Boa noite"; };

export async function render(corpo) {
  const k = estado.cozinha;
  const hoje = hojeISO();
  async function desenhar() {
    const [refeicoes, chegando, cobertura, alertas, pagamentos] = await Promise.all([
      q(() => de("calendario").select("id, data, receita_id, porcoes, status, porcoes_servidas, cozinha_id, receitas(nome, categoria)").eq("cozinha_id", k.id).eq("data", hoje)),
      q(() => de("v_entregas").select("*").eq("cozinha_id", k.id).in("status", ["programada", "em_transito"]).lte("data_prevista", hojeISO(7)).order("status", { ascending: false }).order("data_prevista").limit(5)),
      q(() => de("v_cobertura").select("*").eq("cozinha_id", k.id).in("nivel", ["critico", "atencao"]).order("dias")),
      q(() => de("alertas").select("*").eq("tipo", "necessidade").in("status", ["aberto", "em_atendimento"]).eq("uf", k.uf).neq("cozinha_id", k.id).order("criado_em", { ascending: false }).limit(4)),
      q(() => de("pagamentos").select("valor_acordado, vencimento, status").eq("cozinha_id", k.id).in("status", ["pendente", "contestado"])),
    ]);
    const nomes = await nomesCozinhas(alertas.map((a) => a.cozinha_id));
    const viz = alertas.length ? await q(() => de("cozinhas").select("id, lat, lon").in("id", alertas.map((a) => a.cozinha_id))) : [];
    const pos = Object.fromEntries(viz.map((c) => [c.id, c]));
    alertas.forEach((a) => (a.distancia = distanciaKm(k, pos[a.cozinha_id])));
    const vencidos = pagamentos.filter((p) => p.vencimento < hoje);

    const pratos = refeicoes.map((r) => ({ ...r, receita_nome: r.receitas?.nome }));
    const hero = h("section.cartao.escuro", { style: { padding: "26px" } },
      h("span.sobretitulo", { style: { color: "#44e500" } }, `${SAUDACAO()}, ${k.municipio}/${k.uf}`),
      h("h1", { style: { marginTop: "8px", color: "#fff" } }, k.nome),
      h("p.suave", { style: { marginTop: "6px" } }, `${data(hoje)} · ${num(k.porcoes_dia)} refeições por dia de trabalho${k.porcoes_fonte === "MDS" ? " (cadastro do MDS)" : ""}`),
      h("div", { style: { marginTop: "18px", display: "grid", gap: "10px" } },
        pratos.length ? pratos.map((r) => h("div", { style: { display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap", padding: "12px 14px", borderRadius: "14px", background: "rgb(255 255 255 / 0.07)" } },
          h("div", { style: { flex: "1", minWidth: "180px" } }, h("b", r.receita_nome), h("div.suave.fraco", `${r.receitas?.categoria ?? ""} · ${r.porcoes} porções planejadas`)),
          r.status === "cumprido" ? h("span.chip.verde", `Servida: ${r.porcoes_servidas} porções`)
            : r.status === "cancelado" ? h("span.chip", "Cancelada")
              : h("button.botao.verde.pequeno", { type: "button", onclick: () => modalCumprir(r, desenhar) }, svg("check"), "Confirmar servida")))
          : h("p.suave", "Nenhuma refeição planejada para hoje. ", h("a", { href: "#/cardapio", style: { color: "#44e500" } }, "Planejar o cardápio"))));

    const blocoChegando = cartao("Chegando", "Entregas em trânsito e programadas para os próximos 7 dias.",
      chegando.length ? h("div.lista", chegando.map(itemEntrega)) : vazio("Nada programado para esta semana", "Fale com a coordenação se faltar algum produto."));

    const blocoEstoque = cartao("Estoque que pede atenção", "Dias de cobertura: quanto o saldo dura no consumo previsto pelo cardápio. Crítico abaixo de " +
      `${estado.config.cobertura_critica_dias} dias; atenção abaixo de ${estado.config.cobertura_alerta_dias}.`,
      cobertura.length ? h("div.lista", cobertura.slice(0, 6).map((c) => h("div.item", { style: { flexWrap: "wrap" } },
        h("span.principal-item", h("b", c.produto), h("span.fraco", `${qtd(c.saldo, c.unidade)} · ${numFlex(c.dias ?? 0)} dias de consumo`), barra(c.dias, c.nivel, 14)),
        h("span.lado", chip(NIVEL, c.nivel), h("div", { style: { marginTop: "6px" } },
          h("button.botao.texto.pequeno", { type: "button", onclick: () => modalPedirAjuda({ produto: c.produto_id, quantidade: Math.max(1, c.consumo_dia * 7 - c.saldo), aoConcluir: desenhar }) }, "Pedir ajuda…"))))))
        : aviso("Todos os produtos do cardápio têm mais de " + `${estado.config.cobertura_alerta_dias} dias de cobertura.`, "verde", "check"),
      h("div.acoes-form", { style: { marginTop: "12px" } }, h("a.botao.secundario.pequeno", { href: "#/estoque" }, "Ver estoque completo")));

    const blocoAjuda = cartao("Pedidos de ajuda na sua UF", "Cozinhas vizinhas que pediram um produto. Se tiver sobra, ofereça: o estoque é transferido quando elas aceitam.",
      alertas.length ? h("div.lista", alertas.map((a) => itemAlerta(a, nomes))) : vazio("Nenhum pedido aberto", "Quando uma cozinha próxima pedir ajuda, aparece aqui e no seu celular."),
      h("div.acoes-form", { style: { marginTop: "12px" } }, h("button.botao.secundario.pequeno", { type: "button", onclick: () => modalPedirAjuda({ aoConcluir: desenhar }) }, svg("alerta"), "Pedir ajuda…")));

    const blocoPag = cartao("Pagamentos a registrar", "O pagamento é feito fora do sistema, conforme o acordo. Registre aqui quando pagar, para o fornecedor confirmar.",
      pagamentos.length ? h("div", h("p", h("b.num", reais(pagamentos.reduce((s, p) => s + Number(p.valor_acordado), 0))), ` em ${pagamentos.length} entrega(s)`),
        vencidos.length ? aviso(`${vencidos.length} vencido(s), somando ${reais(vencidos.reduce((s, p) => s + Number(p.valor_acordado), 0))}.`, "perigo", "alerta") : null,
        h("div.acoes-form", { style: { marginTop: "12px" } }, h("a.botao.secundario.pequeno", { href: "#/pagamentos" }, "Registrar pagamentos")))
        : aviso("Nenhum pagamento pendente.", "verde", "check"));

    corpo.replaceChildren(hero, h("div", { style: { height: "18px" } }), h("div.grade.g2", blocoChegando, blocoEstoque, blocoAjuda, blocoPag));
  }
  await desenhar();
  const ouvir = () => desenhar().catch(() => {});
  document.addEventListener("cozinhas:mudou", ouvir);
  return () => document.removeEventListener("cozinhas:mudou", ouvir);
}
