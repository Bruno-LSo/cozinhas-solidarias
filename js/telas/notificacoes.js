// Notificações do usuário: o mesmo aviso que chega por push, guardado para consulta.
import { de, q, estado } from "../api.js";
import { h, svg, cabecalho, vazio, relativo, dataHora, toast, erro, ocupado } from "../ui.js";
import { atualizarSino } from "../app.js";
import { situacaoPush } from "../push.js";

export async function render(corpo) {
  const lista = h("div");
  const marcar = h("button.botao.secundario", { type: "button" }, svg("check"), "Marcar todas como lidas");
  marcar.addEventListener("click", () => ocupado(marcar, async () => {
    try { await q(() => de("notificacoes").update({ lida: true }).eq("user_id", estado.usuario.id).eq("lida", false)); toast("Tudo lido"); atualizarSino(); desenhar(); } catch (x) { erro(x); }
  }));
  const push = await situacaoPush();
  corpo.append(cabecalho(null, "Notificações", push === "ativo" ? "Este aparelho também recebe estes avisos por push." : "Ative o push em Minha conta para receber estes avisos mesmo com o sistema fechado.", marcar), lista);
  async function desenhar() {
    const ns = await q(() => de("notificacoes").select("*").eq("user_id", estado.usuario.id).order("criada_em", { ascending: false }).limit(100));
    lista.replaceChildren(ns.length ? h("div.lista", ns.map((n) => h("a.item", { href: n.link || "#/notificacoes", style: { opacity: n.lida ? "0.72" : "1" },
      onclick: async () => { if (!n.lida) { await de("notificacoes").update({ lida: true }).eq("id", n.id); atualizarSino(); } } },
      h("span.marcador", { style: { background: n.lida ? null : "var(--verde-100)", color: n.lida ? null : "var(--verde-escuro)" } }, svg("sino")),
      h("span.principal-item", h("b", n.titulo), h("span.fraco", { style: { whiteSpace: "normal" } }, n.corpo)),
      h("span.lado.fraco", { title: dataHora(n.criada_em) }, relativo(n.criada_em)))))
      : vazio("Nenhuma notificação", "Entregas, alertas e pagamentos que envolvem você aparecem aqui."));
  }
  await desenhar();
  const ouvir = (ev) => { if (ev.detail.tabela === "notificacoes") desenhar(); };
  document.addEventListener("cozinhas:mudou", ouvir);
  return () => document.removeEventListener("cozinhas:mudou", ouvir);
}
