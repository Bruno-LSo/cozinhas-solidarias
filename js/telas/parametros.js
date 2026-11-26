// Parâmetros da rede (coordenação geral): margem de excesso, limites de estoque, raio dos alertas, horizonte e prazos.
import { de, q, rpc, estado, papel } from "../api.js";
import { h, svg, cabecalho, cartao, aviso, entrada, ocupado, toast, erro, lerNumero, paraCampo, confirmar, dataHora } from "../ui.js";

const LIMITES = { margem_excesso_pct: [0, 50], cobertura_critica_dias: [0.5, 30], cobertura_alerta_dias: [1, 60], raio_alerta_km: [5, 500],
  horizonte_previsao_meses: [1, 12], janela_atualizacao_diaria_dias: [1, 14], prazo_pagamento_padrao_dias: [0, 120] };
const ROTULO = { margem_excesso_pct: "Margem de excesso no recebimento (%)", cobertura_critica_dias: "Estoque crítico abaixo de (dias)",
  cobertura_alerta_dias: "Estoque em atenção abaixo de (dias)", raio_alerta_km: "Raio padrão dos pedidos de ajuda (km)",
  horizonte_previsao_meses: "Meses da previsão de oferta", janela_atualizacao_diaria_dias: "Atualização diária começa (dias antes da entrega)",
  prazo_pagamento_padrao_dias: "Prazo de pagamento padrão (dias)" };

export async function render(corpo) {
  const cfg = await q(() => de("config").select("*").order("chave"));
  const campos = cfg.map((c) => ({ c, inp: entrada({ inputmode: "decimal", value: paraCampo(Number(c.valor)), id: `p-${c.chave}` }) }));
  const erroEl = h("p.erro", { role: "alert" });
  const btn = h("button.botao", { type: "submit" }, "Salvar parâmetros");
  corpo.append(cabecalho("Coordenação geral", "Parâmetros da rede", "Regras que valem para todas as cozinhas e fornecedores. Toda mudança fica na auditoria."),
    h("div.grade.g-lado",
      cartao("Regras", null, h("form.form", { onsubmit: async (ev) => {
        ev.preventDefault();
        erroEl.textContent = "";
        const mud = [];
        for (const { c, inp } of campos) {
          const v = lerNumero(inp.value), [mi, ma] = LIMITES[c.chave] ?? [0, 1e9];
          if (v == null || Number.isNaN(v) || v < mi || v > ma) { erroEl.textContent = `${ROTULO[c.chave] ?? c.chave}: use um valor entre ${mi} e ${ma}.`; inp.focus(); return; }
          if (v !== Number(c.valor)) mud.push([c.chave, v]);
        }
        const v = Object.fromEntries(campos.map(({ c, inp }) => [c.chave, lerNumero(inp.value)]));
        if (v.cobertura_critica_dias >= v.cobertura_alerta_dias) { erroEl.textContent = "O limite crítico precisa ser menor que o de atenção."; return; }
        if (!mud.length) { toast("Nada mudou"); return; }
        await ocupado(btn, async () => {
          try {
            for (const [k, val] of mud) await q(() => de("config").update({ valor: val, atualizado_em: new Date().toISOString() }).eq("chave", k));
            mud.forEach(([k, val]) => { estado.config[k] = val; campos.find((x) => x.c.chave === k).c.valor = val; });
            toast("Parâmetros salvos", `${mud.length} regra(s) alterada(s).`);
          } catch (x) { erroEl.textContent = x.message; }
        });
      } }, campos.map(({ c, inp }) => h("div.campo", h("label", { for: inp.id }, ROTULO[c.chave] ?? c.chave), inp, h("span.dica", c.descricao))),
        erroEl, h("div.acoes-form", btn))),
      h("div.grade",
        cartao("Como as regras agem", null, h("ul", { style: { margin: "0", paddingLeft: "18px", display: "grid", gap: "8px" } },
          h("li", "A margem de excesso limita quanto a cozinha aceita acima do confirmado, sempre com justificativa de como vai estocar e usar."),
          h("li", "Os limites de dias definem a cor da cobertura e a fila de prioridade. A rotina das 6h abre alerta para todo produto essencial em nível crítico."),
          h("li", "O raio decide quem recebe um pedido de ajuda: fornecedores que preveem o produto no mês e cozinhas com saldo."),
          h("li", "A atualização diária do fornecedor abre alguns dias antes de cada entrega; a rotina lembra quem não confirmou."))),
        papel() === "admin" ? cartao("Dados simulados", "Para testes: acordos, entregas, estoque, cardápio, pagamentos e alertas gerados com a marca de simulação.",
          aviso("Apaga só o que tem a marca de simulação. Cozinhas, fornecedores, receitas e logins ficam.", "", "alerta"),
          h("div.acoes-form", { style: { marginTop: "12px" } }, h("button.botao.perigo", { type: "button", onclick: async (ev) => {
            if (!(await confirmar("Apagar a operação simulada?", "Somem os acordos, entregas, pagamentos, estoque, cardápio e alertas simulados. Isso não pode ser desfeito.", "Apagar simulação", { perigo: true }))) return;
            const b = ev.target.closest("button");
            await ocupado(b, async () => { try { await rpc("limpar_simulacao"); toast("Simulação apagada"); } catch (x) { erro(x); } });
          } }, svg("lixo"), "Apagar simulação…"))) : null)));
}
