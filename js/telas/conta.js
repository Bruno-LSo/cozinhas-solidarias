// Minha conta: perfil, notificações push neste aparelho, troca de senha e saída.
import { sb, estado } from "../api.js";
import { h, svg, cabecalho, cartao, aviso, campo, entrada, ocupado, toast, erro } from "../ui.js";
import { situacaoPush, ativarPush, desativarPush, pushSuportado } from "../push.js";
import { VERSAO } from "../config.js";

const PAPEL = { admin: "Administração", coordenacao: "Coordenação geral", regional: "Superintendência regional", cozinha: "Cozinha", fornecedor: "Fornecedor" };

export async function render(corpo) {
  const p = estado.perfil;
  const areaPush = h("div");
  async function desenharPush() {
    const s = await situacaoPush();
    const btn = h(`button.botao${s === "ativo" ? ".secundario" : ".verde"}`, { type: "button" }, svg("sino"), s === "ativo" ? "Desativar neste aparelho" : "Ativar notificações neste aparelho");
    btn.addEventListener("click", () => ocupado(btn, async () => {
      try {
        if (s === "ativo") { await desativarPush(); toast("Notificações desativadas neste aparelho"); }
        else { const r = await ativarPush(); toast("Notificações ativadas", r.enviados ? "Enviamos um aviso de teste para este aparelho." : "Inscrição feita. O aviso de teste pode levar alguns segundos."); }
        desenharPush();
      } catch (x) { erro(x); }
    }));
    areaPush.replaceChildren(
      s === "sem_suporte" ? aviso(pushSuportado() ? "" : "Este navegador não recebe notificações. No iPhone, toque em Compartilhar e em Adicionar à Tela de Início, abra o sistema por lá e volte aqui.", "", "info")
        : s === "bloqueado" ? aviso("As notificações estão bloqueadas para este site. Libere nas configurações do navegador e volte aqui.", "perigo", "alerta")
          : s === "ativo" ? aviso("Este aparelho recebe os avisos de entregas, alertas e pagamentos.", "verde", "check")
            : aviso("Ative para receber os avisos mesmo com o sistema fechado: remessa saindo, pedido de ajuda, diferença no recebimento, pagamento informado.", "azul"),
      s !== "sem_suporte" && s !== "bloqueado" ? h("div.acoes-form", { style: { marginTop: "12px" } }, btn) : null);
  }
  const nova = entrada({ type: "password", autocomplete: "new-password", minlength: "24" });
  const repete = entrada({ type: "password", autocomplete: "new-password" });
  const erroEl = h("p.erro", { role: "alert" });
  const btnSenha = h("button.botao", { type: "submit" }, "Trocar senha");
  corpo.append(cabecalho(null, "Minha conta", `${PAPEL[p.papel]}${p.uf ? " · " + p.uf : ""}`),
    h("div.grade.g2",
      cartao("Perfil", null, h("p", h("b", p.nome)), h("p.fraco", `Login: ${p.login}`),
        estado.cozinha ? h("p.fraco", `Cozinha: ${estado.cozinha.nome} (${estado.cozinha.id})`) : null,
        estado.fornecedor ? h("p.fraco", `Fornecedor: ${estado.fornecedor.nome}`) : null,
        h("p.fraco", { style: { marginTop: "10px" } }, `Versão do sistema: ${VERSAO}`)),
      cartao("Notificações push", "O aviso chega no celular ou no computador mesmo com o sistema fechado.", areaPush),
      cartao("Trocar senha", "A senha precisa ter pelo menos 24 caracteres. Uma frase longa é mais fácil de lembrar e mais segura.",
        h("form.form", { onsubmit: async (ev) => {
          ev.preventDefault();
          erroEl.textContent = "";
          if (nova.value.length < 24) { erroEl.textContent = "Use pelo menos 24 caracteres."; nova.focus(); return; }
          if (nova.value !== repete.value) { erroEl.textContent = "As duas senhas não conferem."; repete.focus(); return; }
          await ocupado(btnSenha, async () => {
            const { error } = await sb.auth.updateUser({ password: nova.value });
            if (error) { erroEl.textContent = error.message; return; }
            nova.value = repete.value = ""; toast("Senha trocada");
          });
        } }, campo("Nova senha", nova), campo("Repita a nova senha", repete), erroEl, h("div.acoes-form", btnSenha)))));
  await desenharPush();
}
