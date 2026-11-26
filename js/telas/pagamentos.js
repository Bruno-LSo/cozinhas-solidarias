// Pagamentos: o pagamento acontece fora do sistema, conforme o acordo. Aqui fica o registro.
// Na homologação nasce o valor acordado; quem paga registra o pagamento feito; o fornecedor confirma ou contesta.
import { de, q, rpc, estado, ehCozinha, ehFornecedor, ehGestao } from "../api.js";
import { h, svg, cabecalho, cartao, chip, STATUS_PAGAMENTO, reais, data, dataHora, hojeISO, vazio, aviso, campo, entrada, selecao, areaTexto,
  ocupado, toast, lerNumero, paraCampo, segmentado, tabela, esqueleto, kpi, quandoDia } from "../ui.js";
import { trocarBusca } from "../app.js";

const FORMAS = ["Pix", "Transferência bancária", "Boleto", "Empenho e ordem bancária", "Dinheiro", "Outra"];

export async function render(corpo, params, busca) {
  if (params[0]) return detalhe(corpo, params[0]);
  let aba = busca.get("aba") || (ehFornecedor() ? "informados" : "pagar");
  const seg = h("div"), resumo = h("div"), lista = h("div");
  const abas = ehFornecedor() ? [["informados", "Para confirmar"], ["pagar", "A receber"], ["contestados", "Contestados"], ["confirmados", "Confirmados"]]
    : [["pagar", "A pagar"], ["vencidos", "Vencidos"], ["informados", "Aguardando confirmação"], ["contestados", "Contestados"], ["confirmados", "Confirmados"]];
  corpo.append(cabecalho(null, "Pagamentos",
    ehFornecedor() ? "O valor de cada entrega homologada fica registrado aqui. Quando o dinheiro cair na conta, confirme; se algo não conferir, conteste."
      : "O pagamento é feito por fora, conforme o acordo de cada fornecedor. Registre aqui o que foi pago para o fornecedor confirmar."), resumo, seg, h("div", { style: { height: "14px" } }), lista);

  async function desenhar() {
    seg.replaceChildren(segmentado(abas, aba, (v) => { aba = v; trocarBusca({ aba: v }); desenhar(); }, "Situação dos pagamentos"));
    lista.replaceChildren(esqueleto(5));
    const todos = await q(() => de("pagamentos").select("status, valor_acordado, valor_pago, vencimento").in("status", ["pendente", "pago_informado", "contestado"]));
    const hoje = hojeISO();
    const soma = (f) => todos.filter(f).reduce((s, p) => s + Number(p.valor_acordado), 0);
    resumo.replaceChildren(h("div.grade.g4", { style: { marginBottom: "18px" } },
      kpi(ehFornecedor() ? "A receber" : "A pagar", soma((p) => p.status === "pendente"), `${todos.filter((p) => p.status === "pendente").length} entrega(s)`, "", reais),
      kpi("Vencido", soma((p) => p.status === "pendente" && p.vencimento < hoje), `${todos.filter((p) => p.status === "pendente" && p.vencimento < hoje).length} entrega(s)`, "alerta", reais),
      kpi("Aguardando confirmação", soma((p) => p.status === "pago_informado"), `${todos.filter((p) => p.status === "pago_informado").length} pagamento(s)`, "", reais),
      kpi("Contestado", soma((p) => p.status === "contestado"), `${todos.filter((p) => p.status === "contestado").length} pagamento(s)`, "alerta", reais)));
    let c = de("pagamentos").select("*, entregas(codigo, data_prevista), cozinhas(nome, municipio, uf), fornecedores(nome)").limit(200);
    if (aba === "pagar") c = c.eq("status", "pendente").order("vencimento");
    if (aba === "vencidos") c = c.eq("status", "pendente").lt("vencimento", hoje).order("vencimento");
    if (aba === "informados") c = c.eq("status", "pago_informado").order("pago_em", { ascending: false });
    if (aba === "contestados") c = c.eq("status", "contestado").order("confirmado_em", { ascending: false });
    if (aba === "confirmados") c = c.eq("status", "confirmado").order("confirmado_em", { ascending: false });
    const rs = await q(() => c);
    lista.replaceChildren(tabela([
      { t: "Entrega", v: (p) => h("a", { href: `#/pagamentos/${p.id}` }, p.entregas?.codigo) },
      { t: ehFornecedor() ? "Cozinha" : ehCozinha() ? "Fornecedor" : "Fornecedor e cozinha", v: (p) => ehFornecedor() ? p.cozinhas?.nome : ehCozinha() ? p.fornecedores?.nome : `${p.fornecedores?.nome} · ${p.cozinhas?.nome} (${p.cozinhas?.uf})` },
      { t: "Vencimento", v: (p) => h("span", { style: { color: p.status === "pendente" && p.vencimento < hoje ? "var(--perigo)" : null, fontWeight: p.vencimento < hoje ? "700" : null } }, `${data(p.vencimento)} (${quandoDia(p.vencimento)})`) },
      { t: "Acordado", dir: true, v: (p) => reais(p.valor_acordado) },
      { t: "Pago", dir: true, v: (p) => (p.valor_pago != null ? reais(p.valor_pago) : "") },
      { t: "Situação", v: (p) => chip(STATUS_PAGAMENTO, p.status) },
    ], rs, { aoClicar: (p) => (location.hash = `#/pagamentos/${p.id}`), vazioTexto: "Nenhum pagamento nesta situação." }));
  }
  await desenhar();
}

async function detalhe(corpo, id) {
  const caixa = h("div");
  corpo.append(caixa);
  async function desenhar() {
    const p = await q(() => de("pagamentos").select("*, entregas(id, codigo, data_prevista, acordo_id, acordos(forma_pagamento, prazo_pagamento_dias)), cozinhas(nome, municipio, uf), fornecedores(nome, cnpj)").eq("id", id).maybeSingle());
    if (!p) { caixa.replaceChildren(vazio("Pagamento não encontrado")); return; }
    const forma = p.entregas?.acordos?.forma_pagamento;
    const blocos = [h("a.botao.texto.pequeno", { href: "#/pagamentos" }, svg("voltar"), "Pagamentos"),
      cabecalho(`Pagamento da entrega ${p.entregas?.codigo}`, reais(p.valor_acordado), `${p.fornecedores?.nome} para ${p.cozinhas?.nome} (${p.cozinhas?.municipio}/${p.cozinhas?.uf})`, chip(STATUS_PAGAMENTO, p.status))];
    const dados = cartao("Registro", "Valor acordado: o que a cozinha homologou, pelo preço do acordo. O pagamento em si acontece fora do sistema.",
      h("dl", { style: { display: "grid", gridTemplateColumns: "max-content 1fr", gap: "8px 18px", margin: "0" } },
        h("dt.fraco", "Entrega"), h("dd", { style: { margin: "0" } }, h("a", { href: `#/entregas/${p.entrega_id}` }, `${p.entregas?.codigo}, ${data(p.entregas?.data_prevista)}`)),
        h("dt.fraco", "Valor acordado"), h("dd.num", { style: { margin: "0", fontWeight: "800" } }, reais(p.valor_acordado)),
        h("dt.fraco", "Vencimento"), h("dd", { style: { margin: "0" } }, data(p.vencimento)),
        forma ? h("dt.fraco", "Forma no acordo") : null, forma ? h("dd", { style: { margin: "0" } }, forma) : null,
        p.valor_pago != null ? h("dt.fraco", "Valor pago") : null, p.valor_pago != null ? h("dd.num", { style: { margin: "0", fontWeight: "800" } }, reais(p.valor_pago)) : null,
        p.pago_em ? h("dt.fraco", "Pago em") : null, p.pago_em ? h("dd", { style: { margin: "0" } }, `${data(p.pago_em)} por ${p.forma}`) : null,
        p.referencia ? h("dt.fraco", "Comprovante") : null, p.referencia ? h("dd", { style: { margin: "0" } }, p.referencia) : null,
        p.registrado_em ? h("dt.fraco", "Registrado em") : null, p.registrado_em ? h("dd", { style: { margin: "0" } }, dataHora(p.registrado_em)) : null,
        p.confirmado_em ? h("dt.fraco", p.status === "contestado" ? "Contestado em" : "Confirmado em") : null, p.confirmado_em ? h("dd", { style: { margin: "0" } }, dataHora(p.confirmado_em)) : null),
      p.contestacao ? aviso(`Contestação do fornecedor: ${p.contestacao}`, "perigo", "alerta") : null);
    let acao = null;
    if ((ehCozinha() || ehGestao()) && ["pendente", "contestado"].includes(p.status)) acao = formRegistrar(p, forma, desenhar);
    if (ehFornecedor() && p.status === "pago_informado") acao = formConfirmar(p, desenhar);
    blocos.push(h("div.grade.g2", dados, acao ?? h("div")));
    caixa.replaceChildren(...blocos);
  }
  await desenhar();
}

function formRegistrar(p, forma, recarregar) {
  const valor = entrada({ inputmode: "decimal", value: paraCampo(p.valor_acordado) });
  const dataEl = entrada({ type: "date", value: hojeISO(), max: hojeISO() });
  const formaEl = selecao(FORMAS.map((f) => [f, f]), forma && FORMAS.includes(forma) ? forma : "Pix");
  const ref = entrada({ placeholder: "Número do comprovante, da ordem bancária ou do Pix" });
  const erroEl = h("p.erro", { role: "alert" });
  const btn = h("button.botao", { type: "submit" }, svg("pagamento"), "Registrar pagamento feito");
  return cartao("Registrar pagamento", "Registre depois de pagar. O fornecedor recebe o aviso e confirma quando o valor cair na conta.",
    p.status === "contestado" ? aviso("O fornecedor contestou o pagamento anterior. Confira e registre de novo.", "perigo", "alerta") : null,
    h("form.form", { onsubmit: async (ev) => {
      ev.preventDefault();
      const v = lerNumero(valor.value);
      if (!v || v <= 0) { erroEl.textContent = "Informe o valor pago."; valor.focus(); return; }
      if (!dataEl.value) { erroEl.textContent = "Informe a data do pagamento."; dataEl.focus(); return; }
      await ocupado(btn, async () => {
        try {
          await rpc("registrar_pagamento", { p_pagamento: p.id, p_valor: v, p_data: dataEl.value, p_forma: formaEl.value, p_referencia: ref.value.trim() || null });
          toast("Pagamento registrado", "O fornecedor foi avisado para confirmar."); recarregar();
        } catch (x) { erroEl.textContent = x.message; }
      });
    } }, h("div.linha-form", campo("Valor pago", valor), campo("Data", dataEl)), h("div.linha-form", campo("Forma", formaEl), campo("Comprovante", ref)),
      erroEl, h("div.acoes-form", btn)));
}

function formConfirmar(p, recarregar) {
  const motivo = areaTexto({ rows: 3, placeholder: "O que não confere: valor, data, conta" });
  const erroEl = h("p.erro", { role: "alert" });
  const ok = h("button.botao.verde", { type: "button" }, svg("check"), "Confirmar recebimento");
  const nao = h("button.botao.texto", { type: "button" }, "Contestar");
  ok.addEventListener("click", () => ocupado(ok, async () => {
    try { await rpc("confirmar_pagamento", { p_pagamento: p.id, p_recebido: true, p_motivo: null }); toast("Recebimento confirmado"); recarregar(); }
    catch (x) { erroEl.textContent = x.message; }
  }));
  nao.addEventListener("click", () => ocupado(nao, async () => {
    if (!motivo.value.trim()) { erroEl.textContent = "Explique o que não confere antes de contestar."; motivo.focus(); return; }
    try { await rpc("confirmar_pagamento", { p_pagamento: p.id, p_recebido: false, p_motivo: motivo.value.trim() }); toast("Pagamento contestado", "A cozinha e a coordenação foram avisadas."); recarregar(); }
    catch (x) { erroEl.textContent = x.message; }
  }));
  return cartao("O valor caiu na conta?", "Confirme quando o dinheiro estiver na conta. Se o valor ou a data não conferirem, conteste e explique.",
    h("p", `Informado: ${reais(p.valor_pago)} em ${data(p.pago_em)} por ${p.forma}${p.referencia ? ` (${p.referencia})` : ""}.`),
    Number(p.valor_pago) !== Number(p.valor_acordado) ? aviso(`O valor informado é diferente do acordado (${reais(p.valor_acordado)}).`, "", "alerta") : null,
    h("div.form", { style: { marginTop: "12px" } }, campo("Se for contestar, explique", motivo), erroEl, h("div.acoes-form", nao, ok)));
}
