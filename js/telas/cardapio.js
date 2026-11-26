// Cardápio da cozinha: calendário do mês, aplicação de cardápios conforme o que há no estoque e cardápios próprios.
// Confirmar a refeição servida baixa os insumos do estoque automaticamente.
import { de, q, rpc, estado } from "../api.js";
import { h, svg, cabecalho, cartao, vazio, aviso, modal, campo, entrada, selecao, ocupado, toast, erro, lerNumero, hojeISO, mesLongo,
  tabela, qtd, num, confirmar, esqueleto } from "../ui.js";
import { trocarBusca } from "../app.js";
import { modalCumprir } from "./comum.js";

const DIAS = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];

export async function render(corpo, params, busca) {
  const k = estado.cozinha;
  let mesAtual = busca.get("mes") || hojeISO().slice(0, 7);
  const grade = h("div");
  const titulo = h("h2");
  corpo.append(cabecalho(null, "Cardápio",
    "Planeje as refeições, escolha o cardápio pelo que há no estoque e confirme o que foi servido. O consumo sai do estoque sozinho.",
    h("button.botao.secundario", { type: "button", onclick: () => meusCardapios(desenhar) }, svg("receita"), "Meus cardápios…"),
    h("button.botao", { type: "button", onclick: () => aplicar(desenhar) }, svg("cardapio"), "Aplicar cardápio…")),
  h("section.cartao", h("header", h("button.icone-botao", { type: "button", "aria-label": "Mês anterior", onclick: () => mudar(-1) }, svg("voltar")),
    titulo, h("button.icone-botao", { type: "button", "aria-label": "Próximo mês", onclick: () => mudar(1) }, svg("seta"))), grade));

  function mudar(n) {
    const [a, m] = mesAtual.split("-").map(Number);
    const d = new Date(Date.UTC(a, m - 1 + n, 1));
    mesAtual = d.toISOString().slice(0, 7);
    trocarBusca({ mes: mesAtual });
    desenhar();
  }

  async function desenhar() {
    const nomeMes = mesLongo(mesAtual + "-01");
    titulo.textContent = nomeMes.charAt(0).toUpperCase() + nomeMes.slice(1);
    grade.replaceChildren(esqueleto(3, 90));
    const [a, m] = mesAtual.split("-").map(Number);
    const primeiro = new Date(Date.UTC(a, m - 1, 1));
    const inicio = new Date(primeiro); inicio.setUTCDate(1 - ((primeiro.getUTCDay() + 6) % 7));
    const fim = new Date(inicio); fim.setUTCDate(inicio.getUTCDate() + 41);
    const ini = inicio.toISOString().slice(0, 10), fi = fim.toISOString().slice(0, 10);
    const itens = await q(() => de("calendario").select("id, data, porcoes, status, porcoes_servidas, receita_id, cozinha_id, receitas(nome, categoria)")
      .eq("cozinha_id", k.id).gte("data", ini).lte("data", fi).order("data"));
    const porDia = {};
    itens.forEach((i) => (porDia[i.data] ??= []).push({ ...i, receita_nome: i.receitas?.nome, categoria: i.receitas?.categoria }));
    const hoje = hojeISO();
    const cal = h("div.cal", { role: "grid", "aria-label": "Calendário do mês" }, DIAS.map((d) => h("div.dia-semana", { role: "columnheader" }, d)));
    for (let n = 0; n < 42; n++) {
      const d = new Date(inicio); d.setUTCDate(inicio.getUTCDate() + n);
      const iso = d.toISOString().slice(0, 10);
      const recs = (porDia[iso] ?? []).sort((x, y) => (x.categoria === "sobremesa") - (y.categoria === "sobremesa"));
      const pend = recs.some((r) => r.status === "planejado" && iso <= hoje);
      cal.append(h(`button.dia${iso.slice(0, 7) !== mesAtual ? ".fora" : ""}${iso === hoje ? ".hoje" : ""}`, {
        type: "button", role: "gridcell", "aria-label": `${iso.split("-").reverse().join("/")}: ${recs.length ? recs.map((r) => r.receita_nome).join(", ") : "sem refeição"}${pend ? ", falta confirmar" : ""}`,
        onclick: () => dia(iso, recs, desenhar),
      }, h("span.n", String(d.getUTCDate()), pend ? h("span", { style: { color: "var(--perigo)", marginLeft: "4px" } }, "•") : null),
      recs.slice(0, 3).map((r) => h(`span.rec.${r.status}`, r.receita_nome))));
    }
    grade.replaceChildren(cal, h("p.fraco", { style: { marginTop: "12px" } }, "Azul: planejado. Verde: servido. Ponto vermelho: refeição passada ainda sem confirmação."));
  }
  await desenhar();
}

async function dia(iso, recs, recarregar) {
  const hoje = hojeISO();
  const receitas = await q(() => de("receitas").select("id, nome, categoria, cozinha_id").eq("ativa", true).order("nome"));
  const sel = selecao([["", "Escolha a receita"], ...receitas.map((r) => [r.id, `${r.nome}${r.cozinha_id ? " (sua)" : ""}`])], "");
  const porc = entrada({ inputmode: "numeric", value: String(estado.cozinha.porcoes_dia) });
  const erroEl = h("p.erro", { role: "alert" });
  const btn = h("button.botao.pequeno", { type: "submit" }, svg("somar"), "Incluir");
  const d = modal(`Refeições de ${iso.split("-").reverse().join("/")}`, h("div.form",
    recs.length ? h("div.lista", recs.map((r) => h("div.item",
      h("span.principal-item", h("b", r.receita_nome), h("span.fraco", r.status === "cumprido" ? `Servida: ${r.porcoes_servidas} porções` : `${r.porcoes} porções planejadas`)),
      r.status === "planejado" && iso <= hoje ? h("button.botao.verde.pequeno", { type: "button", onclick: () => { d.close(); modalCumprir(r, recarregar); } }, svg("check"), "Confirmar servida") : null,
      r.status === "planejado" ? h("button.icone-botao", { type: "button", "aria-label": `Tirar ${r.receita_nome} do dia`, onclick: async () => {
        try { await q(() => de("calendario").delete().eq("id", r.id)); d.close(); toast("Receita retirada do dia"); recarregar(); } catch (x) { erro(x); }
      } }, svg("lixo")) : null)))
      : vazio("Nenhuma refeição neste dia"),
    iso >= hoje ? h("form.form", { onsubmit: async (ev) => {
      ev.preventDefault();
      const n = lerNumero(porc.value);
      if (!sel.value) { erroEl.textContent = "Escolha a receita."; sel.focus(); return; }
      if (!n || n <= 0) { erroEl.textContent = "Informe as porções."; porc.focus(); return; }
      await ocupado(btn, async () => {
        try {
          await q(() => de("calendario").insert({ cozinha_id: estado.cozinha.id, data: iso, receita_id: sel.value, porcoes: n }));
          d.close(); toast("Receita incluída no dia"); recarregar();
        } catch (x) { erroEl.textContent = x.message; }
      });
    } }, h("h3", "Incluir receita"), h("div.linha-form", campo("Receita", sel), campo("Porções", porc)), erroEl, h("div.acoes-form", btn)) : null));
}

async function aplicar(recarregar) {
  const cards = await q(() => de("cardapios").select("id, nome, descricao, cozinha_id, cardapio_dias(dia)").order("nome"));
  const ini = entrada({ type: "date", value: hojeISO(1), min: hojeISO() });
  const fim = entrada({ type: "date", value: hojeISO(30), min: hojeISO() });
  const porc = entrada({ inputmode: "numeric", value: String(estado.cozinha.porcoes_dia) });
  const uteis = h("input", { type: "checkbox", checked: true, id: "c-uteis" });
  const subst = h("input", { type: "checkbox", id: "c-subst" });
  const resultado = h("div");
  const erroEl = h("p.erro", { role: "alert" });
  const btnSim = h("button.botao.secundario", { type: "submit" }, "Comparar com o estoque");

  async function simular() {
    erroEl.textContent = "";
    const n = lerNumero(porc.value);
    if (!ini.value || !fim.value || fim.value < ini.value) { erroEl.textContent = "Confira o período."; return; }
    if (!n || n <= 0) { erroEl.textContent = "Informe as porções por dia."; porc.focus(); return; }
    resultado.replaceChildren(esqueleto(3));
    const avaliacoes = await Promise.all(cards.map(async (c) => {
      const v = await rpc("viabilidade_cardapio", { p_cardapio: c.id, p_inicio: ini.value, p_fim: fim.value, p_porcoes: n, p_dias_uteis: uteis.checked });
      const cob = v.length ? v.reduce((s, x) => s + Math.min(1, (Number(x.saldo) + Number(x.chegadas)) / Math.max(Number(x.necessidade), 1e-9)), 0) / v.length : 0;
      return { c, v, cob, faltas: v.filter((x) => Number(x.falta) > 0) };
    }));
    avaliacoes.sort((a, b) => b.cob - a.cob);
    resultado.replaceChildren(h("p.fraco", { style: { margin: "6px 0 10px" } }, "Ordenados pelo quanto o estoque e as entregas já programadas cobrem a necessidade do período."),
      h("div.lista", avaliacoes.map(({ c, v, cob, faltas }) => {
        const detalhe = h("div", { hidden: true }, tabela([
          { t: "Produto", v: (x) => x.produto },
          { t: "Precisa", dir: true, v: (x) => qtd(x.necessidade, x.unidade) },
          { t: "Tem", dir: true, v: (x) => qtd(Math.max(0, x.saldo), x.unidade) },
          { t: "Chega", dir: true, v: (x) => qtd(x.chegadas, x.unidade) },
          { t: "Falta", dir: true, v: (x) => h("b", { style: { color: Number(x.falta) > 0 ? "var(--perigo)" : "var(--verde-escuro)" } }, qtd(x.falta, x.unidade)) },
        ], v));
        const btnAp = h("button.botao.pequeno", { type: "button" }, "Aplicar este");
        btnAp.addEventListener("click", () => ocupado(btnAp, async () => {
          try {
            const r = await rpc("aplicar_cardapio", { p_cardapio: c.id, p_inicio: ini.value, p_fim: fim.value, p_porcoes: lerNumero(porc.value), p_dias_uteis: uteis.checked, p_substituir: subst.checked });
            dlg.close(); toast("Cardápio aplicado", `${num(r)} refeições incluídas no calendário.`); recarregar();
          } catch (x) { erro(x); }
        }));
        return h("div.item", { style: { flexDirection: "column", alignItems: "stretch" } },
          h("div", { style: { display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap" } },
            h("span.principal-item", h("b", c.nome + (c.cozinha_id ? " (seu)" : "")), h("span.fraco", `${new Set(c.cardapio_dias.map((x) => x.dia)).size} dias no ciclo · ${faltas.length ? "falta " + faltas.map((x) => x.produto).join(", ") : "nada falta"}`)),
            h(`span.chip.${cob >= 0.95 ? "verde" : cob >= 0.7 ? "ocre" : "perigo"}`, `${num(cob * 100)}% coberto`),
            h("button.botao.texto.pequeno", { type: "button", onclick: (e) => { detalhe.hidden = !detalhe.hidden; e.currentTarget.textContent = detalhe.hidden ? "Ver produtos" : "Esconder"; } }, "Ver produtos"),
            btnAp), detalhe);
      })));
  }
  const dlg = modal("Aplicar cardápio", h("form.form", { onsubmit: (ev) => { ev.preventDefault(); ocupado(btnSim, () => simular().catch((x) => (erroEl.textContent = x.message))); } },
    aviso("Compare os cardápios com o seu estoque e com as entregas programadas, e aplique o que melhor cabe no que há. Ao aplicar, as refeições entram no calendário.", "azul"),
    h("div.linha-form", campo("De", ini), campo("Até", fim), campo("Porções por dia", porc)),
    h("div", { style: { display: "flex", gap: "18px", flexWrap: "wrap" } },
      h("label", { for: "c-uteis", style: { display: "flex", gap: "8px", alignItems: "center", minHeight: "44px" } }, uteis, "Só dias úteis"),
      h("label", { for: "c-subst", style: { display: "flex", gap: "8px", alignItems: "center", minHeight: "44px" } }, subst, "Substituir o que já está planejado no período")),
    erroEl, h("div.acoes-form", btnSim), resultado), { largo: true });
}

async function meusCardapios(recarregar) {
  const lista = h("div");
  const d = modal("Meus cardápios", h("div.form", aviso("Monte um ciclo próprio a partir das receitas-modelo e das suas. Ele aparece junto dos modelos na hora de aplicar.", "azul"),
    lista, h("div.acoes-form", h("button.botao", { type: "button", onclick: () => { d.close(); editor(null, recarregar); } }, svg("somar"), "Novo cardápio…"))), { largo: true });
  const meus = await q(() => de("cardapios").select("id, nome, descricao, cardapio_dias(dia)").eq("cozinha_id", estado.cozinha.id).order("nome"));
  lista.replaceChildren(meus.length ? h("div.lista", meus.map((c) => h("div.item",
    h("span.principal-item", h("b", c.nome), h("span.fraco", `${new Set(c.cardapio_dias.map((x) => x.dia)).size} dias no ciclo`)),
    h("button.botao.texto.pequeno", { type: "button", onclick: () => { d.close(); editor(c.id, recarregar); } }, "Editar"),
    h("button.icone-botao", { type: "button", "aria-label": `Excluir ${c.nome}`, onclick: async () => {
      if (!(await confirmar(`Excluir o cardápio ${c.nome}?`, "As refeições já lançadas no calendário continuam. Só o modelo do ciclo é apagado.", "Excluir", { perigo: true }))) return;
      try { await q(() => de("cardapios").delete().eq("id", c.id)); toast("Cardápio excluído"); } catch (x) { erro(x); }
    } }, svg("lixo")))))
    : vazio("Nenhum cardápio próprio", "Os cardápios-modelo já estão disponíveis para aplicar."));
}

async function editor(id, recarregar) {
  const receitas = await q(() => de("receitas").select("id, nome, categoria, cozinha_id").eq("ativa", true).order("nome"));
  const principais = receitas.filter((r) => r.categoria !== "sobremesa"), sobremesas = receitas.filter((r) => r.categoria === "sobremesa");
  let atual = { nome: "", descricao: "", dias: [] };
  if (id) {
    const c = await q(() => de("cardapios").select("nome, descricao, cardapio_dias(dia, receita_id)").eq("id", id).single());
    const porDia = {};
    c.cardapio_dias.forEach((x) => (porDia[x.dia] ??= []).push(x.receita_id));
    atual = { nome: c.nome, descricao: c.descricao ?? "", dias: Object.keys(porDia).sort((a, b) => a - b).map((k) => porDia[k]) };
  }
  if (!atual.dias.length) atual.dias = [[], [], [], [], []];
  const nome = entrada({ value: atual.nome, required: true });
  const linhas = h("div.lista");
  const desenharDias = () => linhas.replaceChildren(...atual.dias.map((recs, n) => {
    const p = selecao([["", "Prato principal"], ...principais.map((r) => [r.id, r.nome])], recs.find((x) => principais.some((r) => r.id === x)) ?? "", { "aria-label": `Prato do dia ${n + 1}` });
    const s = selecao([["", "Sem sobremesa"], ...sobremesas.map((r) => [r.id, r.nome])], recs.find((x) => sobremesas.some((r) => r.id === x)) ?? "", { "aria-label": `Sobremesa do dia ${n + 1}` });
    p.addEventListener("change", () => (atual.dias[n] = [p.value, s.value].filter(Boolean)));
    s.addEventListener("change", () => (atual.dias[n] = [p.value, s.value].filter(Boolean)));
    return h("div.item", h("b", { style: { width: "56px" } }, `Dia ${n + 1}`), h("div.linha-form", { style: { flex: "1" } }, p, s),
      h("button.icone-botao", { type: "button", "aria-label": `Tirar o dia ${n + 1}`, onclick: () => { atual.dias.splice(n, 1); desenharDias(); } }, svg("lixo")));
  }));
  desenharDias();
  const erroEl = h("p.erro", { role: "alert" });
  const btn = h("button.botao", { type: "submit" }, "Salvar cardápio");
  const d = modal(id ? "Editar cardápio" : "Novo cardápio", h("form.form", { onsubmit: async (ev) => {
    ev.preventDefault();
    if (!nome.value.trim()) { erroEl.textContent = "Dê um nome ao cardápio."; nome.focus(); return; }
    const dias = atual.dias.map((r) => r.filter(Boolean)).filter((r) => r.length);
    if (!dias.length) { erroEl.textContent = "Escolha ao menos uma receita."; return; }
    await ocupado(btn, async () => {
      try {
        let cid = id;
        if (cid) await q(() => de("cardapios").update({ nome: nome.value.trim() }).eq("id", cid));
        else cid = (await q(() => de("cardapios").insert({ nome: nome.value.trim(), cozinha_id: estado.cozinha.id, criado_por: estado.usuario.id }).select("id").single())).id;
        await q(() => de("cardapio_dias").delete().eq("cardapio_id", cid));
        await q(() => de("cardapio_dias").insert(dias.flatMap((recs, n) => [...new Set(recs)].map((r) => ({ cardapio_id: cid, dia: n + 1, receita_id: r })))));
        d.close(); toast("Cardápio salvo", `${dias.length} dias no ciclo.`); recarregar();
      } catch (x) { erroEl.textContent = x.message; }
    });
  } }, campo("Nome", nome), linhas,
    h("div.acoes-form", { style: { justifyContent: "flex-start" } }, h("button.botao.texto.pequeno", { type: "button", onclick: () => { if (atual.dias.length < 31) { atual.dias.push([]); desenharDias(); } } }, svg("somar"), "Mais um dia")),
    erroEl, h("div.acoes-form", btn)), { largo: true });
}
