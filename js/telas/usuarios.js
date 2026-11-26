// Usuários: um login por pessoa, ligado a um perfil (coordenação, regional, cozinha ou fornecedor).
// Criar login e redefinir senha passam pela função de borda; a senha aparece uma vez só, para a coordenação repassar.
import { de, q, funcao, estado, ehGestor, papel } from "../api.js";
import { h, svg, cabecalho, chip, vazio, aviso, modal, campo, entrada, selecao, ocupado, toast, erro, tabela, esqueleto, confirmar, debounce, segmentado } from "../ui.js";
import { trocarBusca } from "../app.js";
import { UFS } from "./painel.js";

const PAPEL = { admin: ["Administração", "barro"], coordenacao: ["Coordenação geral", "azul"], regional: ["Regional", "azul"], cozinha: ["Cozinha", "verde"], fornecedor: ["Fornecedor", "ocre"] };

export async function render(corpo, params, busca) {
  let filtro = busca.get("papel") || "todos";
  const lista = h("div"), seg = h("div");
  corpo.append(cabecalho(null, "Usuários", "Cada pessoa entra com o próprio login. O perfil decide o que ela vê e faz. A senha nova aparece uma vez só: copie e envie à pessoa.",
    h("button.botao", { type: "button", onclick: () => criar(desenhar) }, svg("somar"), "Novo login…")), seg, h("div", { style: { height: "14px" } }), lista);
  async function desenhar() {
    seg.replaceChildren(segmentado([["todos", "Todos"], ["cozinha", "Cozinhas"], ["fornecedor", "Fornecedores"], ["gestao", "Coordenação"]], filtro,
      (v) => { filtro = v; trocarBusca({ papel: v === "todos" ? null : v }); desenhar(); }, "Perfil"));
    lista.replaceChildren(esqueleto(5));
    let c = de("perfis").select("*, cozinhas(nome, uf), fornecedores(nome, uf)").order("papel").order("login");
    if (filtro === "cozinha" || filtro === "fornecedor") c = c.eq("papel", filtro);
    if (filtro === "gestao") c = c.in("papel", ["admin", "coordenacao", "regional"]);
    const rs = await q(() => c);
    lista.replaceChildren(tabela([
      { t: "Login", v: (u) => h("b", u.login) },
      { t: "Nome", v: (u) => u.nome },
      { t: "Perfil", v: (u) => chip(PAPEL, u.papel) },
      { t: "Vínculo", v: (u) => u.cozinhas?.nome ?? u.fornecedores?.nome ?? (u.uf ? `UF ${u.uf}` : "Rede inteira") },
      { t: "Situação", v: (u) => (u.ativo ? h("span.chip.verde", "Ativo") : h("span.chip", "Inativo")) },
      { t: "", v: (u) => h("span", { style: { display: "flex", gap: "4px", justifyContent: "flex-end" } },
        u.user_id !== estado.usuario.id ? h("button.botao.texto.pequeno", { type: "button", onclick: () => redefinir(u) }, "Nova senha") : null,
        u.user_id !== estado.usuario.id && ehGestor() ? h("button.botao.texto.pequeno", { type: "button", onclick: async () => {
          if (!(await confirmar(u.ativo ? `Desativar ${u.login}?` : `Reativar ${u.login}?`, u.ativo ? "A pessoa perde o acesso na hora. O histórico fica guardado." : "A pessoa volta a entrar com a senha atual.", u.ativo ? "Desativar" : "Reativar", { perigo: u.ativo }))) return;
          try { await q(() => de("perfis").update({ ativo: !u.ativo }).eq("user_id", u.user_id)); toast(u.ativo ? "Login desativado" : "Login reativado"); desenhar(); } catch (x) { erro(x); }
        } }, u.ativo ? "Desativar" : "Reativar") : null) },
    ], rs, { vazioTexto: "Nenhum usuário." }));
  }
  await desenhar();
}

function mostrarSenha(login, senha) {
  const texto = `Login: ${login}\nSenha: ${senha}`;
  modal("Senha criada", h("div.form", aviso("Copie agora. Por segurança, a senha não aparece de novo.", "", "info"),
    h("pre", { style: { padding: "14px", borderRadius: "12px", background: "var(--fundo-2)", fontSize: "15px", whiteSpace: "pre-wrap", overflowWrap: "anywhere" } }, texto),
    h("div.acoes-form", h("button.botao", { type: "button", onclick: async (e) => {
      try { await navigator.clipboard.writeText(texto); e.currentTarget.lastChild.textContent = "Copiado"; } catch { toast("Selecione o texto e copie", "", "erro"); }
    } }, svg("copiar"), h("span", "Copiar login e senha")))));
}

async function redefinir(u) {
  if (!(await confirmar(`Gerar nova senha para ${u.login}?`, "A senha atual deixa de funcionar na hora.", "Gerar nova senha"))) return;
  try { const r = await funcao("usuarios", { acao: "redefinir", user_id: u.user_id }); mostrarSenha(r.login, r.senha); } catch (x) { erro(x); }
}

function criar(recarregar) {
  const opcoes = ehGestor() ? [["cozinha", "Cozinha"], ["fornecedor", "Fornecedor"], ["regional", "Superintendência regional"], ["coordenacao", "Coordenação geral"], ...(papel() === "admin" ? [["admin", "Administração"]] : [])]
    : [["cozinha", "Cozinha"], ["fornecedor", "Fornecedor"]];
  const perfil = selecao(opcoes, "cozinha");
  const login = entrada({ autocapitalize: "none", spellcheck: "false", placeholder: "ex.: cozinha.cs014668" });
  const nome = entrada({ placeholder: "Nome da pessoa ou da equipe" });
  const tel = entrada({ inputmode: "tel" });
  const uf = selecao([["", "UF"], ...UFS.map((x) => [x, x])], "");
  const busca = entrada({ placeholder: "Busque pelo nome ou código", autocomplete: "off" });
  const achados = h("div.lista", { style: { maxHeight: "200px", overflowY: "auto" } });
  let vinculo = null;
  const blocoUf = campo("UF da regional", uf), blocoVinc = h("div.campo", h("label", { for: "vinc" }, "Vínculo"), Object.assign(busca, { id: "vinc" }), achados);
  const ajustar = () => { blocoUf.hidden = perfil.value !== "regional"; blocoVinc.hidden = !["cozinha", "fornecedor"].includes(perfil.value); vinculo = null; busca.value = ""; achados.replaceChildren(); };
  perfil.addEventListener("change", ajustar); ajustar();
  busca.addEventListener("input", debounce(async () => {
    vinculo = null;
    const t = busca.value.trim();
    if (t.length < 2) { achados.replaceChildren(); return; }
    const rs = perfil.value === "cozinha"
      ? await q(() => de("cozinhas").select("id, nome, municipio, uf").or(`nome.ilike.%${t}%,id.ilike.%${t}%`).limit(10))
      : await q(() => de("fornecedores").select("id, nome, municipio, uf").ilike("nome", `%${t}%`).limit(10));
    achados.replaceChildren(...rs.map((r) => h("button.item", { type: "button", style: { border: "0", textAlign: "left", cursor: "pointer" }, onclick: () => {
      vinculo = r; busca.value = r.nome; achados.replaceChildren();
      if (!login.value) login.value = perfil.value === "cozinha" ? `cozinha.${r.id.toLowerCase()}` : "";
    } }, h("span.principal-item", h("b", r.nome), h("span.fraco", `${perfil.value === "cozinha" ? r.id + " · " : ""}${[r.municipio, r.uf].filter(Boolean).join("/")}`)))));
  }, 250));
  const erroEl = h("p.erro", { role: "alert" });
  const btn = h("button.botao", { type: "submit" }, "Criar login");
  const d = modal("Novo login", h("form.form", { onsubmit: async (ev) => {
    ev.preventDefault();
    erroEl.textContent = "";
    if (["cozinha", "fornecedor"].includes(perfil.value) && !vinculo) { erroEl.textContent = "Escolha o vínculo na lista."; busca.focus(); return; }
    if (perfil.value === "regional" && !uf.value) { erroEl.textContent = "Escolha a UF."; uf.focus(); return; }
    await ocupado(btn, async () => {
      try {
        const r = await funcao("usuarios", { acao: "criar", login: login.value, nome: nome.value, papel: perfil.value, uf: uf.value || null, telefone: tel.value.trim() || null,
          cozinha_id: perfil.value === "cozinha" ? vinculo.id : null, fornecedor_id: perfil.value === "fornecedor" ? vinculo.id : null });
        d.close(); mostrarSenha(r.login, r.senha); recarregar();
      } catch (x) { erroEl.textContent = x.message; }
    });
  } }, campo("Perfil", perfil), blocoVinc, blocoUf, h("div.linha-form", campo("Login", login, "Letras minúsculas, números, ponto ou hífen."), campo("Nome", nome)),
    campo("Telefone", tel), erroEl, h("div.acoes-form", btn)));
}
