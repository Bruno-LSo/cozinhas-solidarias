// Estoque da cozinha: saldo, consumo previsto, dias de cobertura e histórico de movimentos.
// Entradas vêm das entregas homologadas; saídas, do cardápio cumprido. A cozinha registra perdas e acertos de contagem.
import { de, q, estado, ehCozinha } from "../api.js";
import { h, svg, cabecalho, cartao, barra, chip, NIVEL, qtd, numFlex, dataHora, vazio, aviso, modal, campo, entrada, selecao, areaTexto,
  ocupado, toast, lerNumero, segmentado, tabela, esqueleto } from "../ui.js";
import { trocarBusca } from "../app.js";
import { modalPedirAjuda } from "./comum.js";

const TIPO_MOV = { entrada: "Entrada por entrega", consumo: "Consumo do cardápio", ajuste: "Acerto de contagem", perda: "Perda",
  transferencia_saida: "Ajuda enviada", transferencia_entrada: "Ajuda recebida" };

export async function render(corpo, params, busca, cozinhaId) {
  const cid = cozinhaId ?? estado.cozinha?.id;
  const filtro = busca?.get("nivel") || "todos";
  const lista = h("div");
  const seg = h("div");
  if (!cozinhaId) corpo.append(cabecalho(null, "Estoque",
    "Saldo de cada alimento e quantos dias ele dura no consumo previsto. Sobe com as entregas homologadas e desce com o cardápio cumprido.",
    ehCozinha() ? h("button.botao.secundario", { type: "button", onclick: () => modalMovimento(cid, null, desenhar) }, svg("balanca"), "Registrar perda ou acerto…") : null,
    ehCozinha() ? h("button.botao.perigo", { type: "button", onclick: () => modalPedirAjuda({ aoConcluir: desenhar }) }, svg("alerta"), "Pedir ajuda…") : null));
  corpo.append(seg, h("div", { style: { height: "14px" } }), lista);

  async function desenhar(f = filtro) {
    seg.replaceChildren(segmentado([["todos", "Todos"], ["critico", "Críticos"], ["atencao", "Atenção"], ["ok", "Em dia"]], f, (v) => { if (!cozinhaId) trocarBusca({ nivel: v === "todos" ? null : v }); desenhar(v); }, "Filtrar por nível"));
    lista.replaceChildren(esqueleto(6));
    const [cob, saldos] = await Promise.all([
      q(() => de("v_cobertura").select("*").eq("cozinha_id", cid)),
      q(() => de("v_estoque").select("*").eq("cozinha_id", cid)),
    ]);
    const porProd = new Map(cob.map((c) => [c.produto_id, c]));
    for (const s of saldos) if (!porProd.has(s.produto_id)) {
      const p = estado.prod[s.produto_id];
      porProd.set(s.produto_id, { produto_id: s.produto_id, produto: p.nome, unidade: p.unidade, saldo: s.saldo, consumo_dia: 0, dias: null, nivel: "sem_consumo" });
    }
    const ordem = { critico: 0, atencao: 1, ok: 2, sem_consumo: 3 };
    let linhas = [...porProd.values()].sort((a, b) => ordem[a.nivel] - ordem[b.nivel] || (a.dias ?? 999) - (b.dias ?? 999));
    if (f !== "todos") linhas = linhas.filter((l) => l.nivel === f);
    lista.replaceChildren(linhas.length ? h("div.grade.g3", linhas.map((c) => h("section.cartao.brilho", { style: { padding: "16px" } },
      h("div", { style: { display: "flex", alignItems: "flex-start", gap: "8px" } }, h("h3", { style: { flex: "1" } }, c.produto), chip(NIVEL, c.nivel)),
      h("p", { style: { fontFamily: "var(--fonte-titulo)", fontSize: "28px", margin: "8px 0 2px" }, class: "num" }, qtd(c.saldo, c.unidade)),
      h("p.fraco", c.consumo_dia > 0 ? `${numFlex(c.dias ?? 0)} dias · consumo de ${qtd(c.consumo_dia, c.unidade)} por dia (${c.base === "cardapio" ? "cardápio" : "levantamento"})` : "Sem consumo previsto no cardápio"),
      c.consumo_dia > 0 ? h("div", { style: { margin: "10px 0" } }, barra(c.dias, c.nivel, 21)) : null,
      h("div.acoes-form", { style: { justifyContent: "flex-start" } },
        h("button.botao.texto.pequeno", { type: "button", onclick: () => historico(cid, c) }, "Movimentos"),
        ehCozinha() ? h("button.botao.texto.pequeno", { type: "button", onclick: () => modalMovimento(cid, c.produto_id, desenhar) }, "Perda ou acerto…") : null,
        ehCozinha() && c.nivel !== "ok" && c.consumo_dia > 0 ? h("button.botao.texto.pequeno", { type: "button", style: { color: "var(--perigo)" },
          onclick: () => modalPedirAjuda({ produto: c.produto_id, quantidade: Math.max(1, c.consumo_dia * 7 - c.saldo), aoConcluir: desenhar }) }, "Pedir ajuda…") : null))))
      : vazio(f === "todos" ? "Estoque vazio" : "Nenhum produto neste nível", f === "todos" ? "O estoque começa com a primeira entrega homologada ou com um acerto de contagem." : ""));
  }
  await desenhar();
  return () => {};
}

async function historico(cid, c) {
  const movs = await q(() => de("estoque_movimentos").select("*").eq("cozinha_id", cid).eq("produto_id", c.produto_id).order("criado_em", { ascending: false }).limit(60));
  modal(`Movimentos de ${c.produto}`, h("div", h("p.fraco", { style: { marginBottom: "10px" } }, "Os 60 mais recentes."),
    tabela([
      { t: "Quando", v: (m) => dataHora(m.criado_em) },
      { t: "Tipo", v: (m) => TIPO_MOV[m.tipo] ?? m.tipo },
      { t: "Quantidade", dir: true, v: (m) => h("span", { style: { color: m.quantidade < 0 ? "var(--barro)" : "var(--verde-escuro)", fontWeight: "700" } }, (m.quantidade > 0 ? "+" : "") + qtd(m.quantidade, c.unidade)) },
      { t: "Detalhe", v: (m) => m.observacao ?? (m.origem_tipo === "entrega" && m.origem_id ? h("a", { href: `#/entregas` }, "entrega") : "") },
    ], movs, { vazioTexto: "Sem movimentos." })), { largo: true });
}

function modalMovimento(cid, produtoId, aoConcluir) {
  const prod = selecao([["", "Escolha o produto"], ...estado.produtos.map((p) => [p.id, `${p.nome} (${p.unidade})`])], produtoId ?? "");
  const tipo = selecao([["perda", "Perda: estragou, venceu ou foi descartado"], ["ajuste", "Acerto: a contagem física é diferente do sistema"]], "perda");
  const valor = entrada({ inputmode: "decimal" });
  const rotuloValor = h("label");
  const obs = areaTexto({ rows: 2, required: true });
  const erroEl = h("p.erro", { role: "alert" });
  const btn = h("button.botao", { type: "submit" }, "Registrar");
  const dica = h("span.dica");
  const atualizar = () => {
    rotuloValor.textContent = tipo.value === "perda" ? "Quantidade perdida" : "Quantidade contada na despensa";
    dica.textContent = tipo.value === "perda" ? "Sai do estoque." : "O sistema lança a diferença entre a contagem e o saldo atual.";
  };
  tipo.addEventListener("change", atualizar); atualizar();
  valor.id = "mov-valor"; rotuloValor.htmlFor = "mov-valor";
  const d = modal("Perda ou acerto de estoque", h("form.form", { onsubmit: async (ev) => {
    ev.preventDefault();
    erroEl.textContent = "";
    const n = lerNumero(valor.value);
    if (!prod.value) { erroEl.textContent = "Escolha o produto."; prod.focus(); return; }
    if (n == null || Number.isNaN(n) || n < 0 || (tipo.value === "perda" && n === 0)) { erroEl.textContent = "Informe uma quantidade válida."; valor.focus(); return; }
    if (!obs.value.trim()) { erroEl.textContent = "Explique o motivo. Isso fica no histórico."; obs.focus(); return; }
    await ocupado(btn, async () => {
      try {
        let delta = -n;
        if (tipo.value === "ajuste") {
          const s = await q(() => de("v_estoque").select("saldo").eq("cozinha_id", cid).eq("produto_id", Number(prod.value)).maybeSingle());
          delta = Math.round((n - Number(s?.saldo ?? 0)) * 1000) / 1000;
          if (delta === 0) { erroEl.textContent = "A contagem é igual ao saldo do sistema. Nada a acertar."; return; }
        }
        await q(() => de("estoque_movimentos").insert({ cozinha_id: cid, produto_id: Number(prod.value), tipo: tipo.value, quantidade: delta,
          origem_tipo: "manual", observacao: obs.value.trim(), autor: estado.usuario.id }));
        d.close();
        toast(tipo.value === "perda" ? "Perda registrada" : "Contagem acertada", `${estado.prod[prod.value].nome}: ${delta > 0 ? "+" : ""}${qtd(delta, estado.prod[prod.value].unidade)}.`);
        aoConcluir?.();
      } catch (x) { erroEl.textContent = x.message; }
    });
  } }, h("div.linha-form", campo("Produto", prod), campo("Tipo", tipo)),
    h("div.campo", rotuloValor, valor, dica), campo("Motivo", obs), erroEl, h("div.acoes-form", btn)));
}
