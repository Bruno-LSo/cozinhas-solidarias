// Acordos de fornecimento: quem entrega o quê, para qual cozinha, com que frequência, por qual preço e como paga.
// A coordenação cria e encerra; as entregas dos próximos 35 dias são programadas a partir deles.
import { de, q, rpc, estado, ehGestao, ehFornecedor, ehCozinha } from "../api.js";
import { h, svg, cabecalho, chip, reais, qtd, data, vazio, aviso, modal, campo, entrada, selecao, areaTexto, ocupado, toast, erro, lerNumero,
  segmentado, tabela, esqueleto, hojeISO, confirmar, debounce } from "../ui.js";
import { trocarBusca } from "../app.js";

const FREQ = { semanal: "Semanal", quinzenal: "Quinzenal", mensal: "Mensal" };
const DIA = { 1: "segunda", 2: "terça", 3: "quarta", 4: "quinta", 5: "sexta", 6: "sábado" };

export async function render(corpo, params, busca) {
  let aba = busca.get("aba") || "ativos", termo = busca.get("q") || "";
  const seg = h("div"), lista = h("div");
  const campoBusca = entrada({ type: "search", placeholder: ehGestao() ? "Buscar por cozinha ou código" : "Buscar", value: termo, "aria-label": "Buscar acordo" });
  campoBusca.addEventListener("input", debounce(() => { termo = campoBusca.value.trim(); trocarBusca({ q: termo || null }); desenhar(); }, 300));
  corpo.append(cabecalho(null, "Acordos de fornecimento",
    ehGestao() ? "Cada acordo liga um fornecedor a uma cozinha para um produto, com quantidade, frequência, preço e forma de pagamento. As entregas saem dele."
      : "Os acordos que a coordenação registrou com você. As entregas são programadas a partir deles.",
    ehGestao() ? h("button.botao", { type: "button", onclick: () => editor(null, desenhar) }, svg("somar"), "Novo acordo…") : null),
  h("div", { style: { display: "flex", gap: "12px", flexWrap: "wrap", marginBottom: "16px" } }, seg, h("div", { style: { flex: "1", minWidth: "220px" } }, campoBusca)), lista);

  async function desenhar() {
    seg.replaceChildren(segmentado([["ativos", "Ativos"], ["encerrados", "Encerrados"]], aba, (v) => { aba = v; trocarBusca({ aba: v }); desenhar(); }, "Situação"));
    lista.replaceChildren(esqueleto(5));
    let c = de("acordos").select("*, cozinhas!inner(nome, municipio, uf), fornecedores(nome)").eq("ativo", aba === "ativos").order("criado_em", { ascending: false }).limit(300);
    if (ehFornecedor()) c = c.eq("fornecedor_id", estado.fornecedor.id);
    if (ehCozinha()) c = c.eq("cozinha_id", estado.cozinha.id);
    if (termo) c = /^cs\d+/i.test(termo) ? c.ilike("cozinha_id", `${termo}%`) : c.ilike("cozinhas.nome", `%${termo}%`);
    const rs = await q(() => c);
    lista.replaceChildren(tabela([
      { t: "Cozinha", v: (a) => h("span", h("b", a.cozinhas?.nome), h("div.fraco", `${a.cozinha_id} · ${a.cozinhas?.municipio}/${a.cozinhas?.uf}`)) },
      ...(ehFornecedor() ? [] : [{ t: "Fornecedor", v: (a) => a.fornecedores?.nome }]),
      { t: "Produto", v: (a) => estado.prod[a.produto_id].nome },
      { t: "Por entrega", dir: true, v: (a) => qtd(a.quantidade_por_entrega, estado.prod[a.produto_id].unidade) },
      { t: "Frequência", v: (a) => `${FREQ[a.frequencia]}, ${DIA[a.dia_semana]}` },
      { t: "Preço", dir: true, v: (a) => `${reais(a.preco_unitario)}/${estado.prod[a.produto_id].unidade}` },
      { t: "Pagamento", v: (a) => `${a.forma_pagamento}, ${a.prazo_pagamento_dias} dias` },
      { t: "", v: (a) => (a.simulado ? h("span.selo-teste", "SIMULADO") : "") },
    ], rs, { aoClicar: ehGestao() ? (a) => editor(a, desenhar) : null, vazioTexto: "Nenhum acordo." }));
  }
  await desenhar();
}

async function editor(a, recarregar) {
  const novo = !a;
  const cozinhaBusca = entrada({ placeholder: "Nome ou código da cozinha", value: a ? `${a.cozinhas?.nome} (${a.cozinha_id})` : "", autocomplete: "off" });
  const opcoes = h("div.lista", { style: { maxHeight: "180px", overflowY: "auto" } });
  let cozinha = a ? { id: a.cozinha_id, uf: a.cozinhas?.uf } : null;
  const forn = selecao([["", "Escolha a cozinha primeiro"]], "");
  const prod = selecao([["", "Escolha o produto"], ...estado.produtos.map((p) => [p.id, `${p.nome} (${p.unidade})`])], a?.produto_id ?? "");
  const quant = entrada({ inputmode: "decimal", value: a ? String(a.quantidade_por_entrega).replace(".", ",") : "" });
  const freq = selecao(Object.entries(FREQ), a?.frequencia ?? "semanal");
  const dia = selecao(Object.entries(DIA), a?.dia_semana ?? 2);
  const preco = entrada({ inputmode: "decimal", value: a ? String(a.preco_unitario).replace(".", ",") : "" });
  const forma = selecao(["Transferência bancária", "Pix", "Boleto", "Empenho e ordem bancária", "Outra"].map((f) => [f, f]), a?.forma_pagamento ?? "Transferência bancária");
  const prazo = entrada({ inputmode: "numeric", value: String(a?.prazo_pagamento_dias ?? estado.config.prazo_pagamento_padrao_dias ?? 30) });
  const inicio = entrada({ type: "date", value: a?.inicio ?? hojeISO() });
  const fim = entrada({ type: "date", value: a?.fim ?? "" });
  const obs = areaTexto({ rows: 2 }); obs.value = a?.observacao ?? "";
  const demanda = h("div");
  const erroEl = h("p.erro", { role: "alert" });

  async function carregarFornecedores() {
    if (!cozinha) return;
    const fs = await q(() => de("fornecedores").select("id, nome, uf, teste").eq("ativo", true).order("nome"));
    const mesmos = fs.filter((f) => f.uf === cozinha.uf), outros = fs.filter((f) => f.uf !== cozinha.uf);
    forn.replaceChildren(h("option", { value: "" }, "Escolha o fornecedor"),
      h("optgroup", { label: `Na UF ${cozinha.uf}` }, mesmos.map((f) => h("option", { value: f.id, selected: a?.fornecedor_id === f.id ? true : null }, f.nome))),
      h("optgroup", { label: "Outras UFs" }, outros.map((f) => h("option", { value: f.id, selected: a?.fornecedor_id === f.id ? true : null }, `${f.nome} (${f.uf ?? "sem UF"})`))));
  }
  async function mostrarDemanda() {
    if (!cozinha || !prod.value) { demanda.replaceChildren(); return; }
    const d = await q(() => de("cozinha_demanda").select("frequencia, quantidade").eq("cozinha_id", cozinha.id).eq("produto_id", Number(prod.value)));
    const p = estado.prod[prod.value];
    demanda.replaceChildren(d.length ? aviso(`Pedido da cozinha no levantamento de 2025: ${d.map((x) => `${x.frequencia} ${qtd(x.quantidade, p.unidade)}`).join("; ")}.`, "azul") : aviso("A cozinha não pediu este produto no levantamento de 2025.", ""));
  }
  const buscar = debounce(async () => {
    const t = cozinhaBusca.value.trim();
    if (t.length < 2) { opcoes.replaceChildren(); return; }
    const rs = await q(() => de("cozinhas").select("id, nome, municipio, uf").or(`nome.ilike.%${t}%,id.ilike.%${t}%,municipio.ilike.%${t}%`).order("nome").limit(12));
    opcoes.replaceChildren(...rs.map((c) => h("button.item", { type: "button", style: { border: "0", textAlign: "left", cursor: "pointer" }, onclick: async () => {
      cozinha = c; cozinhaBusca.value = `${c.nome} (${c.id})`; opcoes.replaceChildren(); await carregarFornecedores(); mostrarDemanda();
    } }, h("span.principal-item", h("b", c.nome), h("span.fraco", `${c.id} · ${c.municipio}/${c.uf}`)))));
  }, 250);
  cozinhaBusca.addEventListener("input", () => { cozinha = null; buscar(); });
  prod.addEventListener("change", mostrarDemanda);
  if (a) { await carregarFornecedores(); mostrarDemanda(); }

  const btn = h("button.botao", { type: "submit" }, novo ? "Registrar acordo e programar entregas" : "Salvar alterações");
  const d = modal(novo ? "Novo acordo de fornecimento" : "Acordo de fornecimento", h("form.form", { onsubmit: async (ev) => {
    ev.preventDefault();
    erroEl.textContent = "";
    const n = lerNumero(quant.value), pr = lerNumero(preco.value), pz = lerNumero(prazo.value);
    if (!cozinha) { erroEl.textContent = "Escolha a cozinha na lista."; cozinhaBusca.focus(); return; }
    if (!forn.value) { erroEl.textContent = "Escolha o fornecedor."; forn.focus(); return; }
    if (!prod.value) { erroEl.textContent = "Escolha o produto."; prod.focus(); return; }
    if (!n || n <= 0) { erroEl.textContent = "Informe a quantidade por entrega."; quant.focus(); return; }
    if (pr == null || Number.isNaN(pr) || pr < 0) { erroEl.textContent = "Informe o preço por unidade."; preco.focus(); return; }
    if (!pz || pz < 0 || !Number.isInteger(pz)) { erroEl.textContent = "Informe o prazo de pagamento em dias."; prazo.focus(); return; }
    if (fim.value && fim.value < inicio.value) { erroEl.textContent = "O fim vem depois do início."; fim.focus(); return; }
    const dados = { cozinha_id: cozinha.id, fornecedor_id: forn.value, produto_id: Number(prod.value), quantidade_por_entrega: n, frequencia: freq.value,
      dia_semana: Number(dia.value), preco_unitario: pr, forma_pagamento: forma.value, prazo_pagamento_dias: pz, inicio: inicio.value, fim: fim.value || null,
      observacao: obs.value.trim() || null };
    await ocupado(btn, async () => {
      try {
        let id = a?.id;
        if (id) await q(() => de("acordos").update(dados).eq("id", id));
        else id = (await q(() => de("acordos").insert({ ...dados, criado_por: estado.usuario.id }).select("id").single())).id;
        const n2 = await rpc("gerar_entregas_acordo", { p_acordo: id });
        d.close(); toast(novo ? "Acordo registrado" : "Acordo atualizado", n2 ? `${n2} entrega(s) nova(s) programada(s) para os próximos 35 dias.` : "As entregas programadas foram mantidas.");
        recarregar();
      } catch (x) { erroEl.textContent = x.message; }
    });
  } },
    h("div.campo", h("label", { for: "acordo-cozinha" }, "Cozinha"), Object.assign(cozinhaBusca, { id: "acordo-cozinha" }), opcoes),
    h("div.linha-form", campo("Fornecedor", forn), campo("Produto", prod)), demanda,
    h("div.linha-form", campo("Quantidade por entrega", quant), campo("Frequência", freq), campo("Dia da entrega", dia)),
    h("div.linha-form", campo("Preço por unidade (R$)", preco), campo("Forma de pagamento", forma), campo("Prazo de pagamento (dias)", prazo, "Contado a partir da homologação.")),
    h("div.linha-form", campo("Início", inicio), campo("Fim (opcional)", fim)), campo("Observação", obs),
    erroEl, h("div.acoes-form",
      !novo && a.ativo ? h("button.botao.texto", { type: "button", onclick: async () => {
        if (!(await confirmar("Encerrar o acordo?", "Não serão programadas novas entregas. As já programadas continuam e podem ser canceladas uma a uma.", "Encerrar acordo", { perigo: true }))) return;
        try { await q(() => de("acordos").update({ ativo: false, fim: hojeISO() }).eq("id", a.id)); d.close(); toast("Acordo encerrado"); recarregar(); } catch (x) { erro(x); }
      } }, "Encerrar acordo…") : null, btn)), { largo: true });
}
