// Receitas: modelos da coordenação e receitas próprias da cozinha, com quantidade de cada alimento por porção.
import { de, q, estado, ehCozinha, ehGestor } from "../api.js";
import { h, svg, cabecalho, vazio, aviso, modal, campo, entrada, selecao, areaTexto, ocupado, toast, erro, lerNumero, segmentado,
  numFlex, esqueleto, confirmar, debounce } from "../ui.js";
import { trocarBusca } from "../app.js";

// Quantidade por porção na unidade de cozinha: gramas para o que é em kg; ovos em unidades
const paraCozinha = (p, v) => (p.unidade === "dúzia" ? Number(v) * 12 : Number(v) * 1000);
const doCozinha = (p, v) => (p.unidade === "dúzia" ? v / 12 : v / 1000);
const unidadeCozinha = (p) => (p.unidade === "dúzia" ? "ovo(s)" : "g");

export async function render(corpo, params, busca) {
  let aba = busca.get("aba") || "todas", termo = busca.get("q") || "";
  const lista = h("div"), seg = h("div");
  const campoBusca = entrada({ type: "search", placeholder: "Buscar receita", value: termo, "aria-label": "Buscar receita" });
  campoBusca.addEventListener("input", debounce(() => { termo = campoBusca.value.trim(); trocarBusca({ q: termo || null }); desenhar(); }, 250));
  const podeCriar = ehCozinha() || ehGestor();
  corpo.append(cabecalho(null, "Receitas", "Cada receita diz quanto de cada alimento vai por porção. É isso que o sistema usa para planejar e baixar o estoque.",
    podeCriar ? h("button.botao", { type: "button", onclick: () => editor(null, desenhar) }, svg("somar"), ehCozinha() ? "Nova receita da cozinha…" : "Nova receita-modelo…") : null),
  h("div", { style: { display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "center", marginBottom: "16px" } }, seg, h("div", { style: { flex: "1", minWidth: "220px" } }, campoBusca)), lista);

  async function desenhar() {
    seg.replaceChildren(segmentado([["todas", "Todas"], ["modelos", "Modelos"], ...(ehCozinha() ? [["minhas", "Da cozinha"]] : [])], aba,
      (v) => { aba = v; trocarBusca({ aba: v === "todas" ? null : v }); desenhar(); }, "Tipo de receita"));
    lista.replaceChildren(esqueleto(4));
    let c = de("receitas").select("*, receita_itens(produto_id, qtd_por_porcao)").eq("ativa", true).order("categoria").order("nome");
    if (aba === "modelos") c = c.is("cozinha_id", null);
    if (aba === "minhas") c = c.not("cozinha_id", "is", null);
    if (termo) c = c.ilike("nome", `%${termo}%`);
    const rs = await q(() => c);
    lista.replaceChildren(rs.length ? h("div.grade.g3", rs.map((r) => h("button.cartao.brilho", { type: "button", style: { textAlign: "left", border: "0", cursor: "pointer", font: "inherit", color: "inherit" },
      onclick: () => ver(r, desenhar) },
      h("div", { style: { display: "flex", gap: "8px", alignItems: "center", marginBottom: "6px" } }, h(`span.chip${r.cozinha_id ? ".verde" : ".azul"}`, r.cozinha_id ? "Da cozinha" : "Modelo"), h("span.fraco", r.categoria)),
      h("h3", r.nome),
      h("p.fraco", { style: { marginTop: "6px" } }, r.receita_itens.map((i) => estado.prod[i.produto_id].nome).join(", ")))))
      : vazio("Nenhuma receita encontrada", termo ? "Tente outro nome." : ""));
  }
  await desenhar();
}

function ver(r, recarregar) {
  const podeEditar = (r.cozinha_id && ehCozinha()) || (!r.cozinha_id && ehGestor());
  const d = modal(r.nome, h("div.form",
    h("p", r.descricao ?? ""),
    h("div.tabela-envolve", h("table.tabela", h("thead", h("tr", h("th", "Alimento da chamada"), h("th.dir", "Por porção"), h("th.dir", "Para 100 porções"))),
      h("tbody", r.receita_itens.map((i) => { const p = estado.prod[i.produto_id]; return h("tr", h("td", p.nome),
        h("td.dir", `${numFlex(paraCozinha(p, i.qtd_por_porcao))} ${unidadeCozinha(p)}`), h("td.dir", `${numFlex(i.qtd_por_porcao * 100)} ${p.unidade === "dúzia" ? "dúzias" : "kg"}`)); })))),
    r.outros_ingredientes ? h("p", h("b", "Outros ingredientes: "), r.outros_ingredientes, h("span.fraco", " (não controlados no estoque)")) : null,
    r.modo_preparo ? h("p", h("b", "Preparo: "), r.modo_preparo) : null,
    h("div.acoes-form",
      !r.cozinha_id && ehCozinha() ? h("button.botao.secundario", { type: "button", onclick: () => { d.close(); editor({ ...r, id: null, nome: r.nome + " (adaptada)", cozinha_id: estado.cozinha.id }, recarregar); } }, svg("copiar"), "Adaptar para a cozinha…") : null,
      podeEditar ? h("button.botao.texto", { type: "button", onclick: async () => {
        if (!(await confirmar(`Arquivar ${r.nome}?`, "A receita sai das listas. As refeições já planejadas com ela continuam no calendário.", "Arquivar", { perigo: true }))) return;
        try { await q(() => de("receitas").update({ ativa: false }).eq("id", r.id)); d.close(); toast("Receita arquivada"); recarregar(); } catch (x) { erro(x); }
      } }, "Arquivar") : null,
      podeEditar ? h("button.botao", { type: "button", onclick: () => { d.close(); editor(r, recarregar); } }, svg("editar"), "Editar") : null)), { largo: true });
}

function editor(r, recarregar) {
  const base = r ?? { nome: "", categoria: "prato principal", descricao: "", modo_preparo: "", outros_ingredientes: "", receita_itens: [] };
  const nome = entrada({ value: base.nome, required: true });
  const cat = selecao([["prato principal", "Prato principal"], ["sobremesa", "Sobremesa"], ["lanche", "Lanche"], ["café da manhã", "Café da manhã"]], base.categoria);
  const desc = areaTexto({ rows: 2 }); desc.value = (base.descricao ?? "").replace(/ Receita-modelo\..*$/, "");
  const prep = areaTexto({ rows: 3 }); prep.value = base.modo_preparo ?? "";
  const outros = entrada({ value: base.outros_ingredientes ?? "", placeholder: "cebola, alho, óleo, sal" });
  const itens = base.receita_itens.map((i) => ({ produto_id: i.produto_id, valor: paraCozinha(estado.prod[i.produto_id], i.qtd_por_porcao) }));
  const caixa = h("div.lista");
  const desenhar = () => caixa.replaceChildren(...itens.map((it, n) => {
    const s = selecao([["", "Alimento"], ...estado.produtos.map((p) => [p.id, p.nome])], it.produto_id ?? "", { "aria-label": `Alimento ${n + 1}` });
    const v = entrada({ inputmode: "decimal", value: it.valor ? String(Math.round(it.valor * 100) / 100).replace(".", ",") : "", "aria-label": `Quantidade por porção do alimento ${n + 1}` });
    const un = h("span.fraco", it.produto_id ? unidadeCozinha(estado.prod[it.produto_id]) : "");
    s.addEventListener("change", () => { it.produto_id = Number(s.value) || null; un.textContent = it.produto_id ? unidadeCozinha(estado.prod[it.produto_id]) : ""; });
    v.addEventListener("input", () => (it.valor = lerNumero(v.value)));
    return h("div.item", h("div", { style: { flex: "1", minWidth: "160px" } }, s), h("span.qtd", v, un),
      h("button.icone-botao", { type: "button", "aria-label": "Tirar alimento", onclick: () => { itens.splice(n, 1); desenhar(); } }, svg("lixo")));
  }));
  if (!itens.length) itens.push({ produto_id: null, valor: null });
  desenhar();
  const erroEl = h("p.erro", { role: "alert" });
  const btn = h("button.botao", { type: "submit" }, "Salvar receita");
  const d = modal(r?.id ? "Editar receita" : "Nova receita", h("form.form", { onsubmit: async (ev) => {
    ev.preventDefault();
    erroEl.textContent = "";
    if (!nome.value.trim()) { erroEl.textContent = "Dê um nome à receita."; nome.focus(); return; }
    const validos = itens.filter((i) => i.produto_id);
    if (!validos.length) { erroEl.textContent = "Inclua ao menos um alimento da chamada."; return; }
    if (validos.some((i) => !i.valor || i.valor <= 0)) { erroEl.textContent = "Informe a quantidade por porção de cada alimento."; return; }
    if (new Set(validos.map((i) => i.produto_id)).size !== validos.length) { erroEl.textContent = "Cada alimento entra uma vez só."; return; }
    await ocupado(btn, async () => {
      try {
        const dados = { nome: nome.value.trim(), categoria: cat.value, descricao: desc.value.trim() || null, modo_preparo: prep.value.trim() || null,
          outros_ingredientes: outros.value.trim() || null };
        let id = r?.id;
        if (id) await q(() => de("receitas").update(dados).eq("id", id));
        else id = (await q(() => de("receitas").insert({ ...dados, cozinha_id: ehCozinha() ? estado.cozinha.id : null, criada_por: estado.usuario.id }).select("id").single())).id;
        await q(() => de("receita_itens").delete().eq("receita_id", id));
        await q(() => de("receita_itens").insert(validos.map((i) => ({ receita_id: id, produto_id: i.produto_id, qtd_por_porcao: Math.round(doCozinha(estado.prod[i.produto_id], i.valor) * 10000) / 10000 }))));
        d.close(); toast("Receita salva", dados.nome); recarregar();
      } catch (x) { erroEl.textContent = x.message; }
    });
  } }, h("div.linha-form", campo("Nome", nome), campo("Categoria", cat)), campo("Descrição", desc),
    h("div", h("span.rotulo-campo", "Alimentos da chamada, por porção"), h("p.fraco", "Em gramas por porção; ovos em unidades. Só estes entram no controle de estoque.")), caixa,
    h("div.acoes-form", { style: { justifyContent: "flex-start" } }, h("button.botao.texto.pequeno", { type: "button", onclick: () => { itens.push({ produto_id: null, valor: null }); desenhar(); } }, svg("somar"), "Mais um alimento")),
    campo("Outros ingredientes", outros, "Temperos e itens fora da chamada; não entram no estoque."), campo("Modo de preparo", prep),
    erroEl, h("div.acoes-form", btn)), { largo: true });
}
