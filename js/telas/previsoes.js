// Previsões do fornecedor: oferta por produto e mês, 6 meses à frente, revista todo mês.
// Mostra o volume já comprometido nos acordos para o fornecedor não prometer menos do que precisa entregar.
import { de, q, estado, ehFornecedor } from "../api.js";
import { h, svg, cabecalho, cartao, vazio, aviso, modal, selecao, ocupado, toast, erro, lerNumero, paraCampo, numFlex, mes, mesLongo,
  hojeISO, dataHora, relativo, qtd, tabela } from "../ui.js";

const POR_MES = { semanal: 30.4 / 7, quinzenal: 30.4 / 14, mensal: 30.4 / 28 };

export function meses() {
  const n = estado.config.horizonte_previsao_meses ?? 6;
  const [a, m] = hojeISO().split("-").map(Number);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(a, m - 1 + i, 1)).toISOString().slice(0, 10));
}

export async function render(corpo) {
  corpo.append(cabecalho(null, "Previsão de oferta",
    "Informe quanto de cada produto você terá em cada um dos próximos 6 meses e revise todo mês. A coordenação usa esses números para planejar o abastecimento das cozinhas."));
  const area = h("div");
  corpo.append(area);
  await grade(area, estado.fornecedor.id, true);
}

export async function grade(area, fornecedorId, editavel) {
  const ms = meses();
  const [prev, acordos] = await Promise.all([
    q(() => de("previsoes").select("*").eq("fornecedor_id", fornecedorId).gte("mes", ms[0])),
    q(() => de("acordos").select("produto_id, quantidade_por_entrega, frequencia, inicio, fim").eq("fornecedor_id", fornecedorId).eq("ativo", true)),
  ]);
  const valor = {}, comprom = {};
  prev.forEach((p) => (valor[`${p.produto_id}|${p.mes}`] = Number(p.quantidade)));
  for (const a of acordos) for (const m of ms) {
    const fimMes = new Date(Date.parse(m) + 31 * 864e5).toISOString().slice(0, 10);
    if (a.inicio > fimMes || (a.fim && a.fim < m)) continue;
    comprom[`${a.produto_id}|${m}`] = (comprom[`${a.produto_id}|${m}`] ?? 0) + Number(a.quantidade_por_entrega) * POR_MES[a.frequencia];
  }
  const produtos = new Set([...prev.map((p) => p.produto_id), ...acordos.map((a) => a.produto_id)]);
  const ultima = prev.reduce((m, p) => (p.atualizado_em > m ? p.atualizado_em : m), "");
  const atualizadaMes = ultima && ultima.slice(0, 7) === hojeISO().slice(0, 7);
  const mudancas = new Map();
  const tabelaEl = h("div");
  const salvar = h("button.botao", { type: "button", disabled: true }, svg("check"), "Salvar previsão");
  const add = selecao([["", "Incluir produto"], ...estado.produtos.map((p) => [p.id, p.nome])], "", { "aria-label": "Incluir produto na previsão", style: { width: "auto" } });
  add.addEventListener("change", () => { if (add.value) { produtos.add(Number(add.value)); add.value = ""; desenhar(); } });

  function desenhar() {
    const lista = [...produtos].sort((a, b) => estado.prod[a].ordem - estado.prod[b].ordem);
    if (!lista.length) { tabelaEl.replaceChildren(vazio("Nenhum produto na previsão", editavel ? "Inclua os produtos que você oferece." : "")); return; }
    tabelaEl.replaceChildren(h("div.tabela-envolve", h("table.grade-prev",
      h("thead", h("tr", h("th", "Produto"), ms.map((m) => h("th", { scope: "col" }, mes(m))), h("th", ""))),
      h("tbody", lista.map((pid) => {
        const p = estado.prod[pid];
        return h("tr", h("td", h("b", p.nome), h("div.fraco", p.unidade)), ms.map((m) => {
          const k = `${pid}|${m}`;
          const atual = mudancas.has(k) ? mudancas.get(k) : valor[k];
          const c = comprom[k] ?? 0;
          const falta = c > 0 && (atual ?? 0) < c;
          const nota = h(`span.compromisso${falta ? ".falta" : ""}`, c > 0 ? `acordos: ${numFlex(Math.round(c))}` : "");
          const inp = h("input", { inputmode: "decimal", value: atual != null ? paraCampo(atual) : "", "aria-label": `${p.nome} em ${mesLongo(m)}`, disabled: !editavel,
            class: mudancas.has(k) ? "mudou" : null });
          inp.addEventListener("input", () => {
            const v = lerNumero(inp.value);
            if (v == null || Number.isNaN(v) || v < 0) { inp.setAttribute("aria-invalid", "true"); return; }
            inp.removeAttribute("aria-invalid");
            if (v === valor[k]) mudancas.delete(k); else mudancas.set(k, v);
            inp.classList.toggle("mudou", mudancas.has(k));
            nota.classList.toggle("falta", c > 0 && v < c);
            salvar.disabled = !mudancas.size;
            salvar.lastChild.textContent = mudancas.size ? `Salvar ${mudancas.size} alteração(ões)` : "Salvar previsão";
          });
          return h("td", inp, nota);
        }), h("td", h("button.botao.texto.pequeno", { type: "button", onclick: () => historico(fornecedorId, pid) }, "Histórico")));
      })))));
  }
  salvar.addEventListener("click", () => ocupado(salvar, async () => {
    try {
      const linhas = [...mudancas].map(([k, v]) => { const [pid, m] = k.split("|"); return { fornecedor_id: fornecedorId, produto_id: Number(pid), mes: m, quantidade: v }; });
      await q(() => de("previsoes").upsert(linhas, { onConflict: "fornecedor_id,produto_id,mes" }));
      linhas.forEach((l) => (valor[`${l.produto_id}|${l.mes}`] = l.quantidade));
      mudancas.clear();
      salvar.disabled = true; salvar.lastChild.textContent = "Salvar previsão";
      toast("Previsão salva", `${linhas.length} valor(es) atualizado(s). A coordenação já vê os números novos.`);
      faixa.replaceChildren(aviso("Previsão revista neste mês. Obrigado.", "verde", "check"));
      desenhar();
    } catch (x) { erro(x); }
  }));
  const faixa = h("div", atualizadaMes ? aviso(`Previsão revista neste mês, ${relativo(ultima)}.`, "verde", "check")
    : aviso(editavel ? "A previsão ainda não foi revista neste mês. Confira os números e salve, mesmo sem mudanças." : "O fornecedor ainda não revisou a previsão neste mês.", "", "relogio"));
  desenhar();
  area.append(faixa, h("div", { style: { height: "14px" } }),
    cartao("Oferta prevista por mês", "Abaixo de cada valor aparece o volume mensal dos acordos já fechados. Em vermelho, quando a previsão fica abaixo do comprometido.",
      tabelaEl, editavel ? h("div.acoes-form", { style: { marginTop: "14px", justifyContent: "space-between" } }, add,
        h("span", { style: { display: "flex", gap: "8px" } },
          h("button.botao.secundario", { type: "button", onclick: async (ev) => ocupado(ev.currentTarget, async () => {
            // Confirma sem mudar: regrava os valores do mês atual para marcar a revisão
            const linhas = [...produtos].map((pid) => ({ fornecedor_id: fornecedorId, produto_id: pid, mes: ms[0], quantidade: valor[`${pid}|${ms[0]}`] ?? 0 }));
            try { await q(() => de("previsoes").upsert(linhas.map((l) => ({ ...l, quantidade: l.quantidade })), { onConflict: "fornecedor_id,produto_id,mes" }));
              toast("Previsão confirmada sem mudanças"); faixa.replaceChildren(aviso("Previsão revista neste mês.", "verde", "check")); } catch (x) { erro(x); }
          }) }, "Confirmar sem mudanças"), salvar)) : null));
}

async function historico(fornecedorId, pid) {
  const p = estado.prod[pid];
  const hs = await q(() => de("previsoes_historico").select("*").eq("fornecedor_id", fornecedorId).eq("produto_id", pid).gte("mes", meses()[0]).order("mes").order("alterado_em"));
  modal(`Histórico da previsão: ${p.nome}`, h("div", h("p.fraco", { style: { marginBottom: "10px" } }, "Cada linha é uma revisão. Assim a coordenação vê se a oferta subiu ou caiu ao longo dos meses."),
    tabela([
      { t: "Mês previsto", v: (r) => mesLongo(r.mes) },
      { t: "Revisto em", v: (r) => dataHora(r.alterado_em) },
      { t: "Antes", dir: true, v: (r) => (r.quantidade_anterior != null ? qtd(r.quantidade_anterior, p.unidade) : "primeira") },
      { t: "Depois", dir: true, v: (r) => h("b", qtd(r.quantidade_nova, p.unidade)) },
    ], hs, { vazioTexto: "Sem revisões registradas." })), { largo: true });
}
