// Peças usadas por mais de uma tela: confirmar refeição servida, pedir ajuda e item de alerta.
import { de, q, rpc, estado } from "../api.js";
import { h, svg, modal, campo, entrada, selecao, areaTexto, ocupado, toast, qtd, lerNumero, paraCampo, aviso, tabela, chip,
  URGENCIA, STATUS_ALERTA, TIPO_ALERTA, relativo, numFlex } from "../ui.js";

// Confirma que a refeição do calendário foi servida; o sistema baixa os insumos do estoque
export async function modalCumprir(cal, aoConcluir) {
  const [itens, saldos] = await Promise.all([
    q(() => de("receita_itens").select("produto_id, qtd_por_porcao").eq("receita_id", cal.receita_id)),
    q(() => de("v_estoque").select("produto_id, saldo").eq("cozinha_id", cal.cozinha_id)),
  ]);
  const saldo = Object.fromEntries(saldos.map((s) => [s.produto_id, Number(s.saldo)]));
  const porc = entrada({ inputmode: "numeric", value: String(cal.porcoes) });
  const previa = h("div");
  const desenhar = () => {
    const n = lerNumero(porc.value) || 0;
    previa.replaceChildren(tabela([
      { t: "Insumo", v: (i) => estado.prod[i.produto_id].nome },
      { t: "Sai do estoque", dir: true, v: (i) => qtd(i.qtd_por_porcao * n, estado.prod[i.produto_id].unidade) },
      { t: "Fica", dir: true, v: (i) => { const f = (saldo[i.produto_id] ?? 0) - i.qtd_por_porcao * n; return h("span", { style: { color: f < 0 ? "var(--perigo)" : null, fontWeight: "700" } }, qtd(f, estado.prod[i.produto_id].unidade)); } },
    ], itens.map((i) => ({ ...i, qtd_por_porcao: Number(i.qtd_por_porcao) }))));
  };
  porc.addEventListener("input", desenhar);
  desenhar();
  const erroEl = h("p.erro", { role: "alert" });
  const btn = h("button.botao.verde", { type: "submit" }, svg("check"), "Confirmar refeição servida");
  const d = modal(`${cal.receita_nome}, ${cal.data.split("-").reverse().join("/")}`, h("form.form", { onsubmit: async (ev) => {
    ev.preventDefault();
    const n = lerNumero(porc.value);
    if (!n || n <= 0 || !Number.isInteger(n)) { erroEl.textContent = "Informe as porções servidas, um número inteiro."; porc.focus(); return; }
    await ocupado(btn, async () => {
      try {
        const r = await rpc("cumprir_refeicao", { p_calendario: cal.id, p_porcoes: n });
        d.close();
        if (r.negativos?.length) toast("Refeição confirmada, mas o estoque ficou negativo", r.negativos.map((x) => `${x.produto}: ${qtd(x.saldo, x.unidade)}`).join("; ") + ". Ajuste a contagem no Estoque.", "erro");
        else toast("Refeição confirmada", `${n} porções servidas. O estoque já foi atualizado.`);
        aoConcluir?.();
      } catch (x) { erroEl.textContent = x.message; }
    });
  } }, aviso("Ao confirmar, os insumos da receita saem do estoque automaticamente, na proporção das porções servidas.", "azul"),
    campo("Porções servidas", porc, `Planejado: ${cal.porcoes} porções.`), previa, erroEl, h("div.acoes-form", btn)));
}

// Abre um pedido de ajuda: avisa fornecedores e cozinhas no raio e a coordenação da UF
export function modalPedirAjuda({ produto, quantidade, aoConcluir } = {}) {
  const prod = selecao([["", "Escolha o produto"], ...estado.produtos.map((p) => [p.id, `${p.nome} (${p.unidade})`])], produto ?? "");
  const q1 = entrada({ inputmode: "decimal", value: quantidade ? paraCampo(Math.ceil(quantidade)) : "" });
  const urg = selecao([["critica", "Crítica: falta para a refeição de amanhã"], ["alta", "Alta: falta nesta semana"], ["media", "Média: falta nas próximas semanas"]], "alta");
  const raio = entrada({ inputmode: "numeric", value: String(estado.config.raio_alerta_km ?? 60) });
  const msg = areaTexto({ rows: 3, placeholder: "Conte o que aconteceu e até quando precisa" });
  const erroEl = h("p.erro", { role: "alert" });
  const btn = h("button.botao.perigo", { type: "submit" }, svg("alerta"), "Enviar pedido de ajuda");
  const d = modal("Pedir ajuda", h("form.form", { onsubmit: async (ev) => {
    ev.preventDefault();
    erroEl.textContent = "";
    const n = lerNumero(q1.value), r = lerNumero(raio.value);
    if (!prod.value) { erroEl.textContent = "Escolha o produto."; prod.focus(); return; }
    if (!n || n <= 0) { erroEl.textContent = "Informe a quantidade necessária."; q1.focus(); return; }
    if (!r || r < 5 || r > 500) { erroEl.textContent = "Use um raio entre 5 e 500 km."; raio.focus(); return; }
    await ocupado(btn, async () => {
      try {
        const res = await rpc("abrir_alerta", { p_produto: Number(prod.value), p_quantidade: n, p_urgencia: urg.value, p_mensagem: msg.value.trim() || null, p_raio_km: r });
        d.close();
        toast(`Pedido ${res.codigo} enviado`, `Avisados: ${res.fornecedores_avisados} fornecedores e ${res.cozinhas_avisadas} cozinhas no raio de ${r} km, além da coordenação.`);
        aoConcluir?.(res);
      } catch (x) { erroEl.textContent = x.message; }
    });
  } }, aviso("Fornecedores que preveem o produto neste mês e cozinhas com saldo dentro do raio recebem o pedido no celular. A coordenação da UF também acompanha.", "azul"),
    h("div.linha-form", campo("Produto", prod), campo("Quantidade", q1)), h("div.linha-form", campo("Urgência", urg), campo("Raio em km", raio)),
    campo("Mensagem", msg), erroEl, h("div.acoes-form", btn)));
}

export function itemAlerta(a, nomes = {}) {
  const p = a.produto_id ? estado.prod[a.produto_id] : null;
  const titulo = a.tipo === "necessidade" ? `${nomes[a.cozinha_id] ?? "Cozinha"} precisa de ${p?.nome ?? "produto"}` : `${TIPO_ALERTA[a.tipo]}${p ? ": " + p.nome : ""}`;
  return h("a.item", { href: `#/alertas/${a.id}` },
    h("span.marcador", { style: { background: a.urgencia === "critica" ? "var(--perigo-100)" : null, color: a.urgencia === "critica" ? "var(--perigo)" : null } }, svg("alerta")),
    h("span.principal-item", h("b", titulo), h("span.fraco", `${a.codigo} · ${a.quantidade && p ? qtd(a.quantidade, p.unidade) + " · " : ""}${relativo(a.criado_em)}`
      + (a.distancia != null ? ` · ${numFlex(a.distancia)} km` : ""))),
    h("span.lado", chip(URGENCIA, a.urgencia), h("div", { style: { marginTop: "4px" } }, chip(STATUS_ALERTA, a.status))));
}

export async function nomesCozinhas(ids) {
  const unicos = [...new Set(ids.filter(Boolean))];
  if (!unicos.length) return {};
  const r = await q(() => de("cozinhas").select("id, nome, municipio, uf, lat, lon").in("id", unicos));
  return Object.fromEntries(r.map((c) => [c.id, c.nome]));
}

export function distanciaKm(a, b) {
  if (a?.lat == null || b?.lat == null) return null;
  const r = Math.PI / 180, la1 = a.lat * r, la2 = b.lat * r, dla = (b.lat - a.lat) * r, dlo = (b.lon - a.lon) * r;
  const x = Math.sin(dla / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dlo / 2) ** 2;
  return Math.round(6371 * 2 * Math.asin(Math.sqrt(x)) * 10) / 10;
}
