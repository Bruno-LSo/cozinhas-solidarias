// Alertas: pedidos de ajuda entre cozinhas e fornecedores, e os alertas automáticos (estoque crítico, atraso, diferença, pagamento).
import { de, q, rpc, estado, ehCozinha, ehFornecedor, ehGestao, ehGestor } from "../api.js";
import { h, svg, cabecalho, cartao, chip, URGENCIA, STATUS_ALERTA, TIPO_ALERTA, qtd, reais, relativo, numFlex, vazio,
  campo, entrada, areaTexto, ocupado, toast, erro, lerNumero, segmentado, esqueleto, selecao, confirmar } from "../ui.js";
import { trocarBusca } from "../app.js";
import { itemAlerta, nomesCozinhas, distanciaKm, modalPedirAjuda } from "./comum.js";

export async function render(corpo, params, busca) {
  if (params[0]) return detalhe(corpo, params[0]);
  const abas = ehCozinha() ? [["perto", "Por perto"], ["meus", "Meus pedidos"], ["cozinha", "Avisos da cozinha"]]
    : ehFornecedor() ? [["perto", "Pedidos por perto"], ["meus", "Avisos do fornecedor"]]
      : [["abertos", "Abertos"], ["necessidade", "Pedidos de ajuda"], ["encerrados", "Encerrados"]];
  let aba = busca.get("aba") || abas[0][0];
  let uf = busca.get("uf") || "";
  const seg = h("div"), lista = h("div");
  const filtroUf = ehGestor() ? selecao([["", "Todas as UFs"], ...["AC","AL","AM","AP","BA","CE","DF","ES","GO","MA","MG","MS","MT","PA","PB","PE","PI","PR","RJ","RN","RO","RR","RS","SC","SE","SP","TO"].map((u) => [u, u])], uf, { "aria-label": "Filtrar por UF", style: { width: "auto" } }) : null;
  filtroUf?.addEventListener("change", () => { uf = filtroUf.value; trocarBusca({ uf: uf || null }); desenhar(); });
  corpo.append(cabecalho(null, "Alertas",
    ehGestao() ? "Tudo o que pede atenção na rede: pedidos de ajuda, estoques críticos, atrasos, diferenças de recebimento e pagamentos vencidos."
      : "Quando falta um alimento, a cozinha pede ajuda. Fornecedores e cozinhas no raio recebem o pedido e oferecem o que têm.",
    ehCozinha() ? h("button.botao.perigo", { type: "button", onclick: () => modalPedirAjuda({ aoConcluir: () => desenhar() }) }, svg("alerta"), "Pedir ajuda…") : null),
  h("div", { style: { display: "flex", gap: "12px", flexWrap: "wrap", marginBottom: "16px" } }, seg, filtroUf), lista);

  async function desenhar() {
    seg.replaceChildren(segmentado(abas, aba, (v) => { aba = v; trocarBusca({ aba: v }); desenhar(); }, "Grupo de alertas"));
    lista.replaceChildren(esqueleto(5));
    let c = de("alertas").select("*").order("criado_em", { ascending: false }).limit(150);
    const abertos = ["aberto", "em_atendimento"];
    if (aba === "perto") c = c.eq("tipo", "necessidade").in("status", abertos).eq("uf", estado.cozinha?.uf ?? estado.fornecedor?.uf);
    if (aba === "perto" && ehCozinha()) c = c.neq("cozinha_id", estado.cozinha.id);
    if (aba === "meus" && ehCozinha()) c = c.eq("cozinha_id", estado.cozinha.id).eq("tipo", "necessidade");
    if (aba === "cozinha") c = c.eq("cozinha_id", estado.cozinha.id).neq("tipo", "necessidade");
    if (aba === "meus" && ehFornecedor()) c = c.eq("fornecedor_id", estado.fornecedor.id);
    if (aba === "abertos") c = c.in("status", abertos);
    if (aba === "necessidade") c = c.eq("tipo", "necessidade");
    if (aba === "encerrados") c = c.in("status", ["resolvido", "cancelado"]);
    if (uf) c = c.eq("uf", uf);
    const rs = await q(() => c);
    const nomes = await nomesCozinhas(rs.map((a) => a.cozinha_id));
    const eu = estado.cozinha ?? estado.fornecedor;
    if (eu && rs.length) {
      const pos = await q(() => de("cozinhas").select("id, lat, lon").in("id", [...new Set(rs.map((a) => a.cozinha_id).filter(Boolean))]));
      const m = Object.fromEntries(pos.map((p) => [p.id, p]));
      rs.forEach((a) => (a.distancia = distanciaKm(eu, m[a.cozinha_id])));
      if (aba === "perto") rs.sort((a, b) => (a.urgencia === "critica") === (b.urgencia === "critica") ? (a.distancia ?? 999) - (b.distancia ?? 999) : a.urgencia === "critica" ? -1 : 1);
    }
    if (ehGestao()) {
      const ordem = { critica: 0, alta: 1, media: 2 };
      if (aba !== "encerrados") rs.sort((a, b) => ordem[a.urgencia] - ordem[b.urgencia] || b.criado_em.localeCompare(a.criado_em));
    }
    lista.replaceChildren(rs.length ? h("div.lista", rs.map((a) => itemAlerta(a, nomes)))
      : vazio("Nenhum alerta aqui", aba === "perto" ? "Quando alguém da sua UF pedir ajuda, o pedido aparece aqui e no seu celular." : ""));
  }
  await desenhar();
  const ouvir = (ev) => { if (ev.detail.tabela === "alertas") desenhar().catch(() => {}); };
  document.addEventListener("cozinhas:mudou", ouvir);
  return () => document.removeEventListener("cozinhas:mudou", ouvir);
}

async function detalhe(corpo, id) {
  const caixa = h("div");
  corpo.append(caixa);
  async function desenhar() {
    const a = await q(() => de("alertas").select("*").eq("id", id).maybeSingle());
    if (!a) { caixa.replaceChildren(vazio("Alerta não encontrado", "Ele pode ter sido encerrado ou não pertence ao seu perfil.")); return; }
    const [ofertas, k] = await Promise.all([
      q(() => de("alerta_ofertas").select("*").eq("alerta_id", id).order("criado_em")),
      a.cozinha_id ? q(() => de("cozinhas").select("id, nome, municipio, uf, lat, lon, telefone, representante, endereco, bairro").eq("id", a.cozinha_id).maybeSingle()) : null,
    ]);
    const fornIds = [...new Set(ofertas.map((o) => o.fornecedor_id).concat(a.fornecedor_id).filter(Boolean))];
    const forns = fornIds.length ? Object.fromEntries((await q(() => de("fornecedores").select("id, nome, municipio, telefone").in("id", fornIds))).map((f) => [f.id, f])) : {};
    const nomesC = await nomesCozinhas(ofertas.map((o) => o.cozinha_id));
    const p = a.produto_id ? estado.prod[a.produto_id] : null;
    const dono = ehCozinha() && a.cozinha_id === estado.cozinha.id;
    const aberto = ["aberto", "em_atendimento"].includes(a.status);
    const eu = estado.cozinha ?? estado.fornecedor;
    const dist = eu && k ? distanciaKm(eu, k) : null;
    const aceito = ofertas.filter((o) => o.status === "aceita").reduce((s, o) => s + Number(o.quantidade), 0);

    const blocos = [h("a.botao.texto.pequeno", { href: "#/alertas" }, svg("voltar"), "Alertas"),
      cabecalho(`${a.codigo} · ${TIPO_ALERTA[a.tipo]}`, a.tipo === "necessidade" ? `${k?.nome ?? "Cozinha"} precisa de ${p?.nome}` : a.mensagem,
        `${k ? `${k.municipio}/${k.uf}` : a.uf ?? ""}${dist != null ? ` · ${numFlex(dist)} km de você` : ""} · aberto ${relativo(a.criado_em)}`,
        chip(URGENCIA, a.urgencia), chip(STATUS_ALERTA, a.status))];

    const info = cartao("Pedido", null,
      a.tipo === "necessidade" ? h("p", { style: { fontSize: "17px" } }, a.mensagem) : null,
      p && a.quantidade ? h("div.grade.g3", { style: { marginTop: "12px" } },
        h("div", h("span.fraco", "Quantidade pedida"), h("p", { style: { fontFamily: "var(--fonte-titulo)", fontSize: "26px" } }, qtd(a.quantidade, p.unidade))),
        h("div", h("span.fraco", "Já aceito"), h("p", { style: { fontFamily: "var(--fonte-titulo)", fontSize: "26px" } }, qtd(aceito, p.unidade))),
        a.raio_km ? h("div", h("span.fraco", "Raio do aviso"), h("p", { style: { fontFamily: "var(--fonte-titulo)", fontSize: "26px" } }, `${a.raio_km} km`)) : null) : null,
      a.entrega_id ? h("p", { style: { marginTop: "10px" } }, h("a", { href: `#/entregas/${a.entrega_id}` }, "Ver a entrega ligada a este alerta")) : null,
      k && !dono && (ehGestao() || (a.tipo === "necessidade" && aberto)) ? h("p.fraco", { style: { marginTop: "10px" } },
        `Contato: ${k.representante ?? "representante não informado"}${k.telefone ? ", " + k.telefone : ""}. Endereço: ${[k.endereco, k.bairro, k.municipio].filter(Boolean).join(", ")}.`) : null,
      (dono || ehGestao()) && aberto ? h("div.acoes-form", { style: { marginTop: "14px" } },
        h("button.botao.texto", { type: "button", onclick: () => encerrar(a, "cancelado", desenhar) }, "Cancelar alerta"),
        h("button.botao.secundario", { type: "button", onclick: () => encerrar(a, "resolvido", desenhar) }, svg("check"), "Marcar como resolvido")) : null);

    const listaOfertas = cartao("Ofertas", "Quem pode ajudar oferece uma quantidade. A cozinha que pediu aceita: oferta de cozinha transfere o estoque na hora; oferta de fornecedor vira uma entrega emergencial.",
      ofertas.length ? h("div.lista", ofertas.map((o) => h("div.item", { style: { flexWrap: "wrap" } },
        h("span.marcador", svg(o.fornecedor_id ? "fornecedor" : "cozinha")),
        h("span.principal-item", h("b", o.fornecedor_id ? forns[o.fornecedor_id]?.nome : nomesC[o.cozinha_id] ?? "Cozinha vizinha"),
          h("span.fraco", [qtd(o.quantidade, p?.unidade), o.preco_unitario != null ? `${reais(o.preco_unitario)} por ${p?.unidade}` : "sem custo (doação entre cozinhas)", o.prazo, o.mensagem].filter(Boolean).join(" · "))),
        o.status === "oferecida" && dono && aberto ? h("span", { style: { display: "flex", gap: "6px" } },
          h("button.botao.texto.pequeno", { type: "button", onclick: async () => { try { await rpc("recusar_oferta", { p_oferta: o.id }); toast("Oferta recusada"); desenhar(); } catch (x) { erro(x); } } }, "Recusar"),
          h("button.botao.verde.pequeno", { type: "button", onclick: async (ev) => ocupado(ev.currentTarget, async () => {
            try {
              const r = await rpc("aceitar_oferta", { p_oferta: o.id });
              toast("Oferta aceita", o.cozinha_id ? "O estoque já foi transferido." : "Uma entrega emergencial foi criada. O fornecedor foi avisado.");
              if (r.entrega) location.hash = `#/entregas/${r.entrega}`; else desenhar();
            } catch (x) { erro(x); }
          }) }, svg("check"), "Aceitar"))
          : h(`span.chip.${o.status === "aceita" ? "verde" : o.status === "recusada" ? "perigo" : "azul"}`, { "data-st": o.status }, { oferecida: "Aguardando", aceita: "Aceita", recusada: "Recusada" }[o.status]))))
        : vazio("Nenhuma oferta ainda", dono ? "Fornecedores e cozinhas no raio já foram avisados." : ""));

    const podeOfertar = a.tipo === "necessidade" && aberto && !dono && (ehFornecedor() || ehCozinha()) && !ofertas.some((o) => (ehFornecedor() ? o.fornecedor_id === estado.fornecedor.id : o.cozinha_id === estado.cozinha?.id) && o.status === "oferecida");
    blocos.push(h("div.grade.g-lado", h("div.grade", info, listaOfertas), podeOfertar ? formOferta(a, p, desenhar) : h("div")));
    caixa.replaceChildren(...blocos);
  }
  await desenhar();
  const ouvir = (ev) => { if (["alertas", "notificacoes"].includes(ev.detail.tabela)) desenhar().catch(() => {}); };
  document.addEventListener("cozinhas:mudou", ouvir);
  return () => document.removeEventListener("cozinhas:mudou", ouvir);
}

function formOferta(a, p, recarregar) {
  const quant = entrada({ inputmode: "decimal" });
  const preco = entrada({ inputmode: "decimal", placeholder: "0,00" });
  const prazo = entrada({ placeholder: "Ex.: entrego hoje até 16h" });
  const msg = areaTexto({ rows: 2 });
  const erroEl = h("p.erro", { role: "alert", style: { color: "#ffb4ab" } });
  const btn = h("button.botao.verde", { type: "submit" }, svg("oferta"), "Oferecer ajuda");
  return h("section.cartao.escuro", h("header", h("h2", "Posso ajudar")),
    h("p.suave", ehCozinha() ? "Ofereça da sobra do seu estoque. Se a cozinha aceitar, a quantidade sai do seu estoque e entra no dela." : "Ofereça o que pode entregar. Se a cozinha aceitar, vira uma entrega emergencial na sua lista."),
    h("form.form", { style: { marginTop: "14px" }, onsubmit: async (ev) => {
      ev.preventDefault();
      const n = lerNumero(quant.value), pr = lerNumero(preco.value);
      if (!n || n <= 0) { erroEl.textContent = "Informe a quantidade."; quant.focus(); return; }
      if (ehFornecedor() && (pr == null || Number.isNaN(pr) || pr < 0)) { erroEl.textContent = "Informe o preço por unidade (pode ser zero em caso de doação)."; preco.focus(); return; }
      await ocupado(btn, async () => {
        try {
          await rpc("ofertar_ajuda", { p_alerta: a.id, p_quantidade: n, p_preco: ehFornecedor() ? pr : null, p_prazo: prazo.value.trim() || null, p_mensagem: msg.value.trim() || null });
          toast("Oferta enviada", "A cozinha recebeu o aviso no celular.");
          recarregar();
        } catch (x) { erroEl.textContent = x.message; }
      });
    } }, campo(`Quantidade (${p?.unidade})`, quant), ehFornecedor() ? campo(`Preço por ${p?.unidade}`, preco) : null, campo("Prazo", prazo), campo("Mensagem", msg),
      erroEl, h("div.acoes-form", btn)));
}

async function encerrar(a, status, recarregar) {
  if (!(await confirmar(status === "resolvido" ? "Marcar como resolvido?" : "Cancelar o alerta?",
    status === "resolvido" ? "O pedido sai da lista de quem pode ajudar." : "O pedido deixa de aparecer para fornecedores e cozinhas.", status === "resolvido" ? "Resolver" : "Cancelar alerta"))) return;
  try { await rpc("encerrar_alerta", { p_alerta: a.id, p_status: status }); toast(status === "resolvido" ? "Alerta resolvido" : "Alerta cancelado"); recarregar(); } catch (x) { erro(x); }
}
