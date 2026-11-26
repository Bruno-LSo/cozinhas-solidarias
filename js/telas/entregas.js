// Entregas: lista por situação e detalhe com as ações de cada perfil.
// Fornecedor atualiza dia a dia na semana da entrega e avisa a saída; cozinha confere e homologa; gestão acompanha e cancela.
import { de, q, rpc, estado, ehCozinha, ehFornecedor, ehGestao } from "../api.js";
import { h, svg, cabecalho, cartao, chip, STATUS_ENTREGA, qtd, reais, data, dataCurta, dataHora, hora, quandoDia, diasAte, hojeISO,
  segmentado, vazio, esqueleto, toast, erro, ocupado, modal, confirmar, aviso, campo, entrada, areaTexto, selecao, lerNumero, paraCampo,
  numFlex, relativo, tabela } from "../ui.js";
import { trocarBusca, irPara } from "../app.js";

const ABAS = [["proximas", "Próximas"], ["transito", "Em trânsito"], ["atrasadas", "Atrasadas"], ["recebidas", "Recebidas"], ["canceladas", "Canceladas"]];
const MOTIVOS = ["Produto veio a menos", "Parte do lote fora do padrão, devolvida", "Produto danificado no transporte", "Produto vencido ou estragado", "Outro motivo"];

export async function render(corpo, params, busca) {
  if (params[0]) return detalhe(corpo, params[0]);
  return lista(corpo, busca);
}

function outraParte(e) {
  if (ehCozinha()) return e.fornecedor_nome;
  if (ehFornecedor()) return e.cozinha_nome;
  return `${e.fornecedor_nome} para ${e.cozinha_nome}`;
}

export function itemEntrega(e) {
  const janela = estado.config.janela_atualizacao_diaria_dias ?? 7;
  const precisaHoje = ehFornecedor() && e.status === "programada" && diasAte(e.data_prevista) <= janela && diasAte(e.data_prevista) >= 0
    && (!e.ultima_atualizacao || e.ultima_atualizacao.slice(0, 10) < hojeISO());
  return h("a.item", { href: `#/entregas/${e.id}` },
    h("span.marcador", svg(e.status === "em_transito" ? "caminhao" : "estoque")),
    h("span.principal-item", h("b", outraParte(e)),
      h("span.fraco", `${e.codigo} · ${dataCurta(e.data_prevista)} (${quandoDia(e.data_prevista)}) · ${e.itens} ${e.itens === 1 ? "item" : "itens"}`
        + (e.emergencial ? " · emergencial" : "") + (ehGestao() ? ` · ${e.cozinha_municipio}/${e.cozinha_uf}` : ""))),
    h("span.lado", e.atrasada ? h("span.chip.perigo", "Atrasada") : chip(STATUS_ENTREGA, e.status),
      precisaHoje ? h("span.chip.barro", { style: { marginLeft: "6px" } }, "Confirmar hoje") : null,
      h("div.fraco.num", reais(e.valor_previsto))));
}

async function lista(corpo, busca) {
  const aba = busca.get("aba") || (ehFornecedor() || ehCozinha() ? "proximas" : "transito");
  const conteudo = h("div");
  const trocar = (v) => { trocarBusca({ aba: v }); carregar(v); };
  const seg = h("div");
  corpo.append(cabecalho(ehGestao() ? "Acompanhamento" : null, "Entregas",
    ehFornecedor() ? "Na semana da entrega, confirme as quantidades todos os dias e avise quando sair da propriedade."
      : ehCozinha() ? "Acompanhe o que vem chegando. Na chegada, confira item por item e homologue o recebimento."
        : "Todas as entregas da rede, com atraso, trânsito e recebimento."), seg, h("div", { style: { height: "16px" } }), conteudo);

  async function carregar(v) {
    seg.replaceChildren(segmentado(ABAS, v, trocar, "Situação das entregas"));
    conteudo.replaceChildren(esqueleto(5));
    const hoje = hojeISO();
    let consulta = de("v_entregas").select("*");
    if (v === "proximas") consulta = consulta.eq("status", "programada").gte("data_prevista", hoje).order("data_prevista").limit(120);
    if (v === "transito") consulta = consulta.eq("status", "em_transito").order("saiu_em", { ascending: false }).limit(120);
    if (v === "atrasadas") consulta = consulta.eq("status", "programada").lt("data_prevista", hoje).order("data_prevista").limit(120);
    if (v === "recebidas") consulta = consulta.in("status", ["recebida", "recebida_com_diferenca"]).order("recebida_em", { ascending: false }).limit(120);
    if (v === "canceladas") consulta = consulta.eq("status", "cancelada").order("data_prevista", { ascending: false }).limit(120);
    try {
      const linhas = await q(() => consulta);
      conteudo.replaceChildren(linhas.length ? h("div.lista", linhas.map(itemEntrega))
        : vazio({ proximas: "Nenhuma entrega programada", transito: "Nada em trânsito agora", atrasadas: "Nenhuma entrega atrasada",
          recebidas: "Nenhum recebimento ainda", canceladas: "Nenhuma entrega cancelada" }[v],
          v === "proximas" ? "As entregas aparecem aqui assim que a coordenação registra o acordo de fornecimento." : ""));
    } catch (e) { conteudo.replaceChildren(aviso(e.message, "perigo")); }
  }
  carregar(aba);
  const ouvir = (ev) => { if (ev.detail.tabela === "entregas") carregar(new URLSearchParams(location.hash.split("?")[1]).get("aba") || aba); };
  document.addEventListener("cozinhas:mudou", ouvir);
  return () => document.removeEventListener("cozinhas:mudou", ouvir);
}

// ---------- Detalhe ----------
async function detalhe(corpo, id) {
  let editando = false;
  const caixa = h("div");
  corpo.append(caixa);
  async function desenhar() {
    const [e, itens, eventos, pag] = await Promise.all([
      q(() => de("v_entregas").select("*").eq("id", id).maybeSingle()),
      q(() => de("entrega_itens").select("*").eq("entrega_id", id)),
      q(() => de("entrega_eventos").select("*").eq("entrega_id", id).order("criado_em", { ascending: false })),
      q(() => de("pagamentos").select("id, status, valor_acordado, vencimento").eq("entrega_id", id).maybeSingle()),
    ]);
    if (!e) { caixa.replaceChildren(vazio("Entrega não encontrada", "Ela pode ter sido removida ou não pertence ao seu perfil.")); return; }
    itens.sort((a, b) => estado.prod[a.produto_id].ordem - estado.prod[b.produto_id].ordem);
    const blocos = [];
    blocos.push(h("a.botao.texto.pequeno", { href: "#/entregas" }, svg("voltar"), "Entregas"));
    blocos.push(cabecalho(`Entrega ${e.codigo}${e.emergencial ? " · emergencial" : ""}`, outraParte(e),
      `${dataCurta(e.data_prevista)}, ${quandoDia(e.data_prevista)}. ${e.cozinha_municipio}/${e.cozinha_uf}.`,
      e.atrasada ? h("span.chip.perigo.vivo", "Atrasada") : chip(STATUS_ENTREGA, e.status)));
    if (e.status === "em_transito") blocos.push(rota(e));

    const acoes = [];
    if (ehFornecedor() && e.status === "programada") acoes.push(...acoesFornecedor(e, itens, desenhar, (v) => (editando = v)));
    if (ehCozinha() && ["programada", "em_transito"].includes(e.status)) acoes.push(conferencia(e, itens, desenhar, (v) => (editando = v)));
    if ((ehGestao() || ehFornecedor()) && ["programada", "em_transito"].includes(e.status)) acoes.push(botaoCancelar(e, desenhar));
    if (pag) acoes.push(h("a.item", { href: `#/pagamentos/${pag.id}` }, h("span.marcador", svg("pagamento")),
      h("span.principal-item", h("b", `Pagamento: ${reais(pag.valor_acordado)}`), h("span.fraco", `Vencimento ${data(pag.vencimento)}`)), svg("seta")));

    blocos.push(h("div.grade.g-lado",
      h("div.grade", cartaoItens(e, itens), ...acoes),
      cartao("Linha do tempo", "Cada passo da entrega: programação, confirmações diárias do fornecedor, saída da propriedade e recebimento.",
        h("ol.tempo", eventos.map(linhaEvento)))));
    caixa.replaceChildren(...blocos);
  }
  await desenhar();
  const ouvir = (ev) => { if (ev.detail.tabela === "entregas" && !editando) desenhar().catch(() => {}); };
  document.addEventListener("cozinhas:mudou", ouvir);
  return () => document.removeEventListener("cozinhas:mudou", ouvir);
}

function rota(e) {
  const ini = new Date(e.saiu_em).getTime(), fim = e.previsao_chegada ? new Date(e.previsao_chegada).getTime() : ini + 2 * 3600e3;
  const pct = Math.max(6, Math.min(94, ((Date.now() - ini) / (fim - ini)) * 100));
  return h("section.cartao.escuro", h("div", { style: { display: "flex", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" } },
    h("div", h("b", "A remessa está a caminho"), h("p.suave", `Saiu às ${hora(e.saiu_em)}` + (e.previsao_chegada ? `, chegada prevista às ${hora(e.previsao_chegada)}` : ""))),
    h("span.chip.verde.vivo", "Em trânsito")),
    h("div.rota", { role: "img", "aria-label": `Remessa em trânsito, cerca de ${Math.round(pct)}% do caminho` },
      h("div.trilho"), h("div.feito", { style: { width: `calc(${pct}% - 16px)` } }), h("span.ponta.inicio"), h("span.ponta.fim"),
      h("span.caminhao", { style: { left: `${pct}%` } }, svg("caminhao"))),
    h("div", { style: { display: "flex", justifyContent: "space-between" }, class: "suave fraco" }, h("span", e.fornecedor_municipio ?? "Propriedade"), h("span", e.cozinha_nome)));
}

function cartaoItens(e, itens) {
  const recebido = itens.some((i) => i.qtd_recebida != null);
  const valor = itens.reduce((s, i) => s + Number(recebido ? i.qtd_recebida ?? 0 : i.qtd_confirmada) * Number(i.preco_unitario), 0);
  return cartao("Itens", "Pedido: o que o acordo prevê. Confirmado: o que o fornecedor garante na última atualização. Recebido: o que a cozinha conferiu.",
    tabela([
      { t: "Produto", v: (i) => estado.prod[i.produto_id].nome },
      { t: "Pedido", dir: true, v: (i) => qtd(i.qtd_pedida, estado.prod[i.produto_id].unidade) },
      { t: "Confirmado", dir: true, v: (i) => h("span", { style: { fontWeight: Number(i.qtd_confirmada) !== Number(i.qtd_pedida) ? "800" : null } }, qtd(i.qtd_confirmada, estado.prod[i.produto_id].unidade)) },
      ...(recebido ? [{ t: "Recebido", dir: true, v: (i) => h("span", { style: { color: Number(i.qtd_recebida) !== Number(i.qtd_confirmada) ? "var(--barro)" : null, fontWeight: "700" } }, qtd(i.qtd_recebida ?? 0, estado.prod[i.produto_id].unidade)) }] : []),
      { t: "Preço", dir: true, v: (i) => `${reais(i.preco_unitario)}/${estado.prod[i.produto_id].unidade}` },
    ], itens),
    h("div", { style: { display: "flex", justifyContent: "space-between", marginTop: "12px", fontWeight: "800" } },
      h("span", recebido ? "Valor recebido" : "Valor previsto"), h("span.num", reais(valor))),
    ...itens.filter((i) => i.motivo_diferenca || i.justificativa_excesso).map((i) =>
      aviso(`${estado.prod[i.produto_id].nome}: ${i.motivo_diferenca ?? ""}${i.justificativa_excesso ? "Excesso justificado: " + i.justificativa_excesso : ""}`, "", "info")),
    e.observacao_cozinha ? aviso(`Observação da cozinha: ${e.observacao_cozinha}`, "azul") : null,
    e.observacao_fornecedor ? aviso(`Observação do fornecedor: ${e.observacao_fornecedor}`, "azul") : null);
}

const EVENTO = {
  programada: ["Entrega programada", "azul"], atualizacao_diaria: ["Quantidades atualizadas pelo fornecedor", "barro"],
  confirmacao_diaria: ["Fornecedor confirmou as quantidades", ""], saiu_para_entrega: ["Saiu da propriedade", "verde"],
  recebida: ["Recebida e homologada pela cozinha", "verde"], recebida_com_diferenca: ["Recebida com diferença", "barro"], cancelada: ["Cancelada", "perigo"],
};
function linhaEvento(ev) {
  const [t, cor] = EVENTO[ev.tipo] ?? [ev.tipo, ""];
  const d = ev.detalhe || {};
  const extra = [];
  (d.mudancas || []).forEach((m) => extra.push(`${m.produto}: ${qtd(m.antes, m.unidade)} para ${qtd(m.depois, m.unidade)}`));
  if (d.diferencas) extra.push(d.diferencas);
  if (d.motivo) extra.push(`Motivo: ${d.motivo}`);
  if (d.obs) extra.push(d.obs);
  if (d.valor != null && ev.tipo.startsWith("recebida")) extra.push(`Valor registrado: ${reais(d.valor)}`);
  if (d.previsao_chegada) extra.push(`Chegada prevista às ${hora(d.previsao_chegada)}`);
  return h(`li${cor ? "." + cor : ""}`, h("b", t), extra.length ? h("p.fraco", extra.join(" · ")) : null, h("time", { datetime: ev.criado_em }, dataHora(ev.criado_em)));
}

// ---------- Fornecedor ----------
function acoesFornecedor(e, itens, recarregar, marcarEdicao) {
  const janela = estado.config.janela_atualizacao_diaria_dias ?? 7;
  const faltam = diasAte(e.data_prevista);
  const blocos = [];
  if (faltam > janela) {
    blocos.push(cartao("Atualização diária", null, aviso(`A atualização diária desta entrega abre em ${dataCurta(new Date(Date.parse(e.data_prevista + "T12:00:00Z") - janela * 864e5).toISOString().slice(0, 10))}, ${janela} dias antes da data.`, "azul")));
    return blocos;
  }
  const hojeFeito = e.ultima_atualizacao && e.ultima_atualizacao.slice(0, 10) >= hojeISO();
  const entradas = itens.map((i) => entrada({ inputmode: "decimal", value: paraCampo(i.qtd_confirmada), "aria-label": `Quantidade de ${estado.prod[i.produto_id].nome}`,
    oninput: () => marcarEdicao(true) }));
  const obs = areaTexto({ rows: 2, placeholder: "Opcional: algo que a cozinha precisa saber" });
  const erroEl = h("p.erro", { role: "alert" });
  const enviar = h("button.botao", { type: "submit" }, hojeFeito ? "Atualizar de novo" : "Confirmar quantidades de hoje");
  blocos.push(cartao("Quantidades de hoje", "Na semana da entrega, confirme todos os dias o que vai sair. Se diminuir, a cozinha recebe um aviso na hora para se planejar.",
    hojeFeito ? aviso(`Você já confirmou hoje, ${relativo(e.ultima_atualizacao)}.`, "verde", "check") : aviso("Ainda falta a confirmação de hoje.", "", "relogio"),
    h("form.form", { style: { marginTop: "12px" }, onsubmit: async (ev) => {
      ev.preventDefault();
      erroEl.textContent = "";
      const valores = entradas.map((x) => lerNumero(x.value));
      const ruim = valores.findIndex((v) => v == null || Number.isNaN(v) || v < 0);
      if (ruim >= 0) { erroEl.textContent = "Informe quantidades válidas, zero ou mais."; entradas[ruim].setAttribute("aria-invalid", "true"); entradas[ruim].focus(); return; }
      await ocupado(enviar, async () => {
        try {
          await rpc("atualizar_entrega", { p_entrega: e.id, p_itens: itens.map((i, k) => ({ id: i.id, qtd: valores[k] })), p_obs: obs.value.trim() || null });
          toast("Quantidades confirmadas", "A cozinha vê a atualização agora.");
          marcarEdicao(false);
          await recarregar();
        } catch (x) { erroEl.textContent = x.message; }
      });
    } },
      h("div.lista", itens.map((i, k) => h("div.item", h("span.principal-item", h("b", estado.prod[i.produto_id].nome),
        h("span.fraco", `Pedido no acordo: ${qtd(i.qtd_pedida, estado.prod[i.produto_id].unidade)}`)), h("span.qtd", entradas[k], h("span.fraco", estado.prod[i.produto_id].unidade))))),
      campo("Observação", obs), erroEl, h("div.acoes-form", enviar))));

  if (faltam <= 1) {
    blocos.push(h("section.cartao.escuro", h("header", h("h2", "Saída para entrega"), null),
      h("p.suave", "Toque quando a remessa sair da propriedade. A cozinha recebe o aviso no celular para preparar a conferência."),
      h("div.acoes-form", { style: { marginTop: "14px" } }, h("button.botao.verde", { type: "button", onclick: () => modalSaida(e, recarregar) }, svg("caminhao"), "Saí para entregar"))));
  }
  return blocos;
}

function modalSaida(e, recarregar) {
  const agora = new Date(Date.now() + 90 * 60000);
  const horaEl = entrada({ type: "time", value: `${String(agora.getHours()).padStart(2, "0")}:${String(agora.getMinutes()).padStart(2, "0")}` });
  const obs = areaTexto({ rows: 2, placeholder: "Opcional: placa do veículo, motorista, telefone" });
  const btn = h("button.botao.verde", { type: "submit" }, "Avisar a cozinha");
  const erroEl = h("p.erro", { role: "alert" });
  const d = modal("Saída da remessa", h("form.form", { onsubmit: async (ev) => {
    ev.preventDefault();
    await ocupado(btn, async () => {
      try {
        let previsao = null;
        if (horaEl.value) { const p = new Date(); const [hh, mm] = horaEl.value.split(":"); p.setHours(+hh, +mm, 0, 0); previsao = p.toISOString(); }
        await rpc("iniciar_remessa", { p_entrega: e.id, p_previsao_chegada: previsao, p_obs: obs.value.trim() || null });
        d.close();
        toast("Remessa a caminho", `A ${e.cozinha_nome} foi avisada.`);
        await recarregar();
      } catch (x) { erroEl.textContent = x.message; }
    });
  } }, campo("Chegada prevista (hoje)", horaEl, "Ajuda a cozinha a separar quem vai conferir."), campo("Observação", obs), erroEl, h("div.acoes-form", btn)));
}

function botaoCancelar(e, recarregar) {
  return h("div.acoes-form", h("button.botao.texto", { type: "button", onclick: () => {
    const motivo = areaTexto({ rows: 3, required: true });
    const erroEl = h("p.erro", { role: "alert" });
    const btn = h("button.botao.perigo", { type: "submit" }, "Cancelar a entrega");
    const d = modal(`Cancelar a entrega ${e.codigo}?`, h("form.form", { onsubmit: async (ev) => {
      ev.preventDefault();
      if (!motivo.value.trim()) { erroEl.textContent = "Informe o motivo."; motivo.focus(); return; }
      await ocupado(btn, async () => {
        try { await rpc("cancelar_entrega", { p_entrega: e.id, p_motivo: motivo.value.trim() }); d.close(); toast("Entrega cancelada", "Cozinha, fornecedor e coordenação foram avisados."); await recarregar(); }
        catch (x) { erroEl.textContent = x.message; }
      });
    } }, h("p", `A cozinha deixa de contar com ${e.itens} ${e.itens === 1 ? "item" : "itens"} desta entrega. Todos os envolvidos recebem o aviso.`),
      campo("Motivo", motivo), erroEl, h("div.acoes-form", btn)));
  } }, "Cancelar entrega…"));
}

// ---------- Cozinha: conferência ----------
function conferencia(e, itens, recarregar, marcarEdicao) {
  const margem = estado.config.margem_excesso_pct ?? 10;
  const k = estado.cozinha || {};
  const linhas = itens.map((i) => {
    const p = estado.prod[i.produto_id];
    const confirmado = Number(i.qtd_confirmada), maximo = Math.round(confirmado * (1 + margem / 100) * 1000) / 1000;
    const inp = entrada({ inputmode: "decimal", value: paraCampo(confirmado), "aria-label": `Recebido de ${p.nome}` });
    const motivoSel = selecao([["", "Escolha o motivo"], ...MOTIVOS.map((m) => [m, m])], "", { "aria-label": `Motivo da falta de ${p.nome}` });
    const motivoTxt = entrada({ placeholder: "Detalhe (opcional)", "aria-label": `Detalhe da falta de ${p.nome}` });
    const just = areaTexto({ rows: 2, placeholder: "Como a cozinha vai estocar e usar o que veio a mais", "aria-label": `Justificativa do excesso de ${p.nome}` });
    const msg = h("p.fraco");
    const extraFalta = h("div.linha-form", { hidden: true }, motivoSel, motivoTxt);
    const extraExcesso = h("div", { hidden: true }, just);
    const atualizar = () => {
      marcarEdicao(true);
      const v = lerNumero(inp.value);
      extraFalta.hidden = !(v != null && v < confirmado);
      extraExcesso.hidden = !(v != null && v > confirmado && v <= maximo);
      inp.removeAttribute("aria-invalid");
      msg.style.color = "";
      if (v == null || Number.isNaN(v) || v < 0) { msg.textContent = "Informe a quantidade recebida."; inp.setAttribute("aria-invalid", "true"); }
      else if (v > maximo) { msg.textContent = `Acima da margem de ${margem}%: o máximo é ${qtd(maximo, p.unidade)}. Devolva o excedente.`; msg.style.color = "var(--perigo)"; inp.setAttribute("aria-invalid", "true"); }
      else if (v > confirmado) msg.textContent = `${qtd(v - confirmado, p.unidade)} a mais. Justifique como vai estocar e usar.`;
      else if (v < confirmado) msg.textContent = `${qtd(confirmado - v, p.unidade)} a menos. Informe o motivo.`;
      else msg.textContent = "Igual ao confirmado.";
    };
    inp.addEventListener("input", atualizar);
    atualizar();
    marcarEdicao(false);
    const el = h("div.item", { style: { flexDirection: "column", alignItems: "stretch" } },
      h("div", { style: { display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" } },
        h("span.principal-item", h("b", p.nome), h("span.fraco", `Confirmado: ${qtd(confirmado, p.unidade)} · aceita até ${qtd(maximo, p.unidade)}`)),
        h("span.qtd", inp, h("span.fraco", p.unidade))), msg, extraFalta, extraExcesso);
    return { i, p, inp, motivoSel, motivoTxt, just, confirmado, maximo, el };
  });
  const obs = areaTexto({ rows: 2, placeholder: "Opcional: condição dos produtos, horário de chegada" });
  const erroEl = h("p.erro", { role: "alert" });
  const btn = h("button.botao.verde", { type: "submit" }, svg("check"), "Homologar recebimento");
  return cartao("Conferir e homologar", `Confira cada item na chegada. A cozinha pode aceitar até ${margem}% a mais do confirmado, sempre justificando como vai estocar e usar. Ao homologar, o estoque sobe e o valor fica registrado para pagamento.`,
    (k.armazenamento_frio || k.espaco_armazenamento) ? aviso(`Estrutura da cozinha no cadastro do MDS: ${[k.armazenamento_frio, k.espaco_armazenamento === "Sim" ? "tem espaço para armazenar" : k.espaco_armazenamento === "Não" ? "sem espaço próprio para armazenar" : null].filter(Boolean).join("; ")}.`, "azul") : null,
    h("form.form", { style: { marginTop: "12px" }, onsubmit: async (ev) => {
      ev.preventDefault();
      erroEl.textContent = "";
      const envio = [];
      for (const l of linhas) {
        const v = lerNumero(l.inp.value);
        if (v == null || Number.isNaN(v) || v < 0 || v > l.maximo) { erroEl.textContent = `Confira a quantidade de ${l.p.nome}.`; l.inp.focus(); return; }
        const motivo = l.motivoSel.value ? [l.motivoSel.value, l.motivoTxt.value.trim()].filter(Boolean).join(": ") : l.motivoTxt.value.trim();
        if (v < l.confirmado && !motivo) { erroEl.textContent = `Informe o motivo da falta de ${l.p.nome}.`; l.motivoSel.focus(); return; }
        if (v > l.confirmado && !l.just.value.trim()) { erroEl.textContent = `Justifique o excesso de ${l.p.nome}.`; l.just.focus(); return; }
        envio.push({ id: l.i.id, qtd_recebida: v, motivo: v < l.confirmado ? motivo : null, justificativa: v > l.confirmado ? l.just.value.trim() : null });
      }
      const valor = envio.reduce((s, x, n) => s + x.qtd_recebida * Number(linhas[n].i.preco_unitario), 0);
      const dif = envio.some((x, n) => x.qtd_recebida !== linhas[n].confirmado);
      if (!(await confirmar("Homologar o recebimento?", `${dif ? "Há diferença em relação ao confirmado; o fornecedor e a coordenação serão avisados. " : ""}O estoque recebe os itens e o valor de ${reais(valor)} fica registrado para pagamento.`, "Homologar"))) return;
      await ocupado(btn, async () => {
        try {
          const r = await rpc("receber_entrega", { p_entrega: e.id, p_itens: envio, p_obs: obs.value.trim() || null });
          marcarEdicao(false);
          toast("Recebimento homologado", `Estoque atualizado. Valor registrado: ${reais(r.valor)}.`);
          await recarregar();
        } catch (x) { erroEl.textContent = x.message; }
      });
    } }, h("div.lista", linhas.map((l) => l.el)), campo("Observação da cozinha", obs), erroEl, h("div.acoes-form", btn)));
}
