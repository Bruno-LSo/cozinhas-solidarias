// Entrada, estrutura da tela, menu por perfil, rotas e avisos em tempo real.
import { sb, de, q, estado, carregarContexto, emailDoLogin, papel, ehGestao } from "./api.js";
import { h, toast, erro, ocupado, num, relativo } from "./ui.js";
import { icone, MARCA } from "./icones.js";
import { montarRede } from "./efeitos.js";
import { TOTAIS } from "./pontos.js";
import { registrarSW, revincularPush } from "./push.js";

const NAV = {
  cozinha: [["inicio", "Início", "inicio"], ["entregas", "Entregas", "caminhao"], ["estoque", "Estoque", "estoque"],
    ["cardapio", "Cardápio", "cardapio"], ["receitas", "Receitas", "receita"], ["alertas", "Alertas", "alerta"], ["pagamentos", "Pagamentos", "pagamento"]],
  fornecedor: [["inicio", "Início", "inicio"], ["entregas", "Entregas", "caminhao"], ["previsoes", "Previsões", "previsao"],
    ["alertas", "Alertas", "alerta"], ["pagamentos", "Pagamentos", "pagamento"], ["acordos", "Acordos", "acordo"]],
  gestao: [["painel", "Painel", "painel"], ["cozinhas", "Cozinhas", "cozinha"], ["fornecedores", "Fornecedores", "fornecedor"],
    ["entregas", "Entregas", "caminhao"], ["alertas", "Alertas", "alerta"], ["oferta-demanda", "Oferta e demanda", "previsao"],
    ["acordos", "Acordos", "acordo"], ["pagamentos", "Pagamentos", "pagamento"], ["receitas", "Receitas", "receita"],
    ["usuarios", "Usuários", "usuarios"], ["parametros", "Parâmetros", "config"]],
};
const MODULOS = {
  inicio: () => (papel() === "fornecedor" ? import("./telas/inicio-fornecedor.js") : import("./telas/inicio-cozinha.js")),
  painel: () => import("./telas/painel.js"), entregas: () => import("./telas/entregas.js"), estoque: () => import("./telas/estoque.js"),
  cardapio: () => import("./telas/cardapio.js"), receitas: () => import("./telas/receitas.js"), alertas: () => import("./telas/alertas.js"),
  pagamentos: () => import("./telas/pagamentos.js"), previsoes: () => import("./telas/previsoes.js"), acordos: () => import("./telas/acordos.js"),
  cozinhas: () => import("./telas/cozinhas.js"), fornecedores: () => import("./telas/fornecedores.js"),
  "oferta-demanda": () => import("./telas/oferta-demanda.js"), usuarios: () => import("./telas/usuarios.js"),
  parametros: () => import("./telas/parametros.js"), notificacoes: () => import("./telas/notificacoes.js"), conta: () => import("./telas/conta.js"),
};
const PAPEL_TEXTO = { admin: "Administração", coordenacao: "Coordenação geral", regional: "Superintendência regional", cozinha: "Cozinha", fornecedor: "Fornecedor" };

const raiz = document.getElementById("app");
let desmontarTela = null, desmontarArte = null, canal = null, naoLidas = 0;

export const navDoPapel = () => (ehGestao() ? NAV.gestao.filter(([r]) => r !== "parametros" || papel() !== "regional") : NAV[papel()]);
const rotaInicial = () => (ehGestao() ? "painel" : "inicio");

export function irPara(rota) { location.hash = "#/" + rota; }
export function lerRota() {
  const [caminho, busca = ""] = location.hash.replace(/^#\/?/, "").split("?");
  const [nome, ...resto] = caminho.split("/");
  return { nome: nome || rotaInicial(), params: resto.map(decodeURIComponent), busca: new URLSearchParams(busca) };
}
// Atualiza a busca na URL sem recarregar a tela (filtros e abas)
export function trocarBusca(mudancas) {
  const { nome, params, busca } = lerRota();
  for (const [k, v] of Object.entries(mudancas)) (v == null || v === "" ? busca.delete(k) : busca.set(k, v));
  const s = busca.toString();
  history.replaceState(null, "", `#/${[nome, ...params].join("/")}${s ? "?" + s : ""}`);
}

// ---------- Entrada ----------
function telaEntrada(mensagem) {
  desmontarTela?.(); desmontarArte?.();
  const canvas = h("canvas", { "aria-hidden": "true" });
  const usuario = h("input.entrada#login-usuario", { autocomplete: "username", required: true, autocapitalize: "none", spellcheck: "false" });
  const senha = h("input.entrada#login-senha", { type: "password", autocomplete: "current-password", required: true });
  const erroEl = h("p.erro", { role: "alert", style: { color: "#b3261e", fontWeight: "600" } }, mensagem ?? "");
  const botao = h("button.botao", { type: "submit" }, "Entrar");
  const form = h("form", { novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    erroEl.textContent = "";
    if (!usuario.value.trim() || !senha.value) { erroEl.textContent = "Informe o usuário e a senha."; (usuario.value ? senha : usuario).focus(); return; }
    await ocupado(botao, async () => {
      const { error } = await sb.auth.signInWithPassword({ email: emailDoLogin(usuario.value), password: senha.value });
      if (error) { erroEl.textContent = /Invalid/i.test(error.message) ? "Usuário ou senha não conferem." : "Não foi possível entrar agora. Tente de novo."; senha.select(); return; }
      await iniciar();
    });
  } },
    h("div", h("span.sobretitulo", "Acesso restrito"), h("h2", { style: { fontSize: "30px", marginTop: "8px" } }, "Entrar no sistema")),
    h("div.campo", h("label", { for: "login-usuario" }, "Usuário"), usuario, h("span.dica", "O login que a coordenação enviou, por exemplo cozinha.cs014668")),
    h("div.campo", h("label", { for: "login-senha" }, "Senha"), senha),
    erroEl, botao,
    h("div.perfis-teste", h("b", "Ambiente de teste. "), "Há um login para cada perfil: admin, coordenacao, regional.ce, cozinha, cozinha.vizinha e fornecedor. As senhas estão com a coordenação do projeto."));
  raiz.replaceChildren(h("main.login", canvas,
    h("section.lado-arte",
      h("div", h("div.marca", { html: MARCA + "<span><b>Cozinhas Solidárias</b><small>Rede de abastecimento</small></span>" }),
        h("h1", { style: { marginTop: "48px" }, html: "Nenhuma cozinha <em>sem comida</em> no fogão." }),
        h("p", "Fornecedores, cozinhas e coordenação no mesmo fluxo: previsão de 6 meses, entrega acompanhada dia a dia, recebimento conferido e estoque que se ajusta ao cardápio.")),
      h("div.numeros", h("div", h("b", num(TOTAIS.cozinhas)), h("span", "cozinhas na chamada")),
        h("div", h("b", num(TOTAIS.municipios)), h("span", "municípios")), h("div", h("b", num(TOTAIS.ufs)), h("span", "estados e DF")))),
    h("section.lado-form", form)));
  desmontarArte = montarRede(canvas);
  usuario.focus();
}

// ---------- Estrutura ----------
function linkNav([rota, texto, ic], atual) {
  return h("a", { href: "#/" + rota, "aria-current": rota === atual ? "page" : null, dados: { rota } }, h("span", { html: icone(ic) }).firstElementChild, h("span", texto));
}

function montarEstrutura() {
  const nav = navDoPapel();
  const nome = estado.cozinha?.nome ?? estado.fornecedor?.nome ?? estado.perfil.nome;
  const sino = h("a.icone-botao#sino", { href: "#/notificacoes", "aria-label": "Notificações", html: icone("sino") });
  const tema = h("button.icone-botao", { type: "button", "aria-label": "Trocar tema claro ou escuro", onclick: trocarTema, html: icone(temaAtual() === "escuro" ? "sol" : "lua") });
  const movel = nav.slice(0, 4).map((n) => linkNav(n));
  raiz.replaceChildren(
    h("a.pular", { href: "#conteudo" }, "Pular para o conteúdo"),
    h("div.app",
      h("aside.lateral", { "aria-label": "Menu principal" },
        h("a.marca", { href: "#/" + rotaInicial(), html: MARCA + "<span><b>Cozinhas Solidárias</b><small>Rede de abastecimento</small></span>" }),
        h("nav.nav#nav", nav.map((n) => linkNav(n))),
        h("div.rodape", h("b", nome), h("span", PAPEL_TEXTO[papel()] + (estado.perfil.uf ? ` · ${estado.perfil.uf}` : "")),
          h("div", { style: { display: "flex", gap: "4px", marginTop: "10px" } },
            h("a.botao.texto.pequeno", { href: "#/conta", style: { color: "#c8d3fa" } }, "Minha conta"),
            h("button.botao.texto.pequeno", { type: "button", style: { color: "#c8d3fa" }, onclick: sair }, "Sair")))),
      h("div.principal",
        h("header.topo", h("span.titulo-pagina#titulo-pagina"), h("div.acoes", tema, sino,
          h("a.icone-botao", { href: "#/conta", "aria-label": "Minha conta", html: icone("usuarios") }))),
        h("div.cordel", { "aria-hidden": "true" }),
        h("main.conteudo#conteudo", { tabindex: "-1" }))),
    h("nav.abas-movel#abas", { "aria-label": "Menu" }, movel,
      h("a", { href: "#/mais", dados: { rota: "mais" }, html: icone("mais") + "<span>Mais</span>" })));
  atualizarSino();
}

function marcarNav(rota) {
  document.querySelectorAll("#nav a, #abas a").forEach((a) => a.setAttribute("aria-current", a.dataset.rota === rota ? "page" : "false"));
  document.querySelectorAll('[aria-current="false"]').forEach((a) => a.removeAttribute("aria-current"));
}

function telaMais(main) {
  const nav = navDoPapel();
  main.replaceChildren(h("div.entra", h("h1", { style: { marginBottom: "16px" } }, "Menu"),
    h("div.lista", [...nav, ["notificacoes", "Notificações", "sino"], ["conta", "Minha conta", "usuarios"]].map(([r, t, ic]) =>
      h("a.item", { href: "#/" + r }, h("span.marcador", { html: icone(ic) }), h("span.principal-item", h("b", t)), h("span", { html: icone("seta") })))),
    h("button.botao.secundario", { type: "button", style: { marginTop: "16px", width: "100%" }, onclick: sair }, "Sair")));
}

async function rotear() {
  if (!estado.perfil) return;
  const { nome, params, busca } = lerRota();
  const main = document.getElementById("conteudo");
  if (!main) return;
  desmontarTela?.(); desmontarTela = null;
  marcarNav(nome);
  const titulo = navDoPapel().find(([r]) => r === nome)?.[1] ?? { notificacoes: "Notificações", conta: "Minha conta", mais: "Menu" }[nome] ?? "";
  document.getElementById("titulo-pagina").textContent = titulo;
  document.title = `${titulo ? titulo + " · " : ""}Cozinhas Solidárias`;
  if (nome === "mais") { telaMais(main); return; }
  const permitido = [...navDoPapel().map(([r]) => r), "notificacoes", "conta"].includes(nome);
  if (!permitido || !MODULOS[nome]) { irPara(rotaInicial()); return; }
  main.replaceChildren(h("div.esqueleto", { style: { height: "48px", width: "40%", marginBottom: "20px" } }), h("div.esqueleto", { style: { height: "320px" } }));
  try {
    const mod = await MODULOS[nome]();
    const corpo = h("div.entra");
    const r = await mod.render(corpo, params, busca);
    if (lerRota().nome !== nome) return;
    main.replaceChildren(corpo);
    desmontarTela = typeof r === "function" ? r : null;
    main.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  } catch (e) {
    console.error(e);
    main.replaceChildren(h("div.vazio", h("b", "Não foi possível abrir esta tela"), h("p", e.message),
      h("button.botao", { type: "button", onclick: rotear }, "Tentar de novo")));
  }
}

// ---------- Notificações em tempo real ----------
async function atualizarSino() {
  try {
    const { count } = await de("notificacoes").select("id", { count: "exact", head: true }).eq("lida", false);
    naoLidas = count ?? 0;
  } catch { naoLidas = 0; }
  const sino = document.getElementById("sino");
  if (!sino) return;
  sino.querySelector(".ponto")?.remove();
  if (naoLidas) sino.append(h("span.ponto.num", naoLidas > 99 ? "99+" : String(naoLidas)));
  sino.setAttribute("aria-label", naoLidas ? `Notificações, ${naoLidas} não lidas` : "Notificações");
}

function ouvirTempoReal() {
  canal?.unsubscribe();
  canal = sb.channel("cozinhas-" + estado.usuario.id)
    .on("postgres_changes", { event: "INSERT", schema: "cozinhas", table: "notificacoes", filter: `user_id=eq.${estado.usuario.id}` }, (p) => {
      const n = p.new;
      const t = toast(n.titulo, n.corpo, "ok", 8000);
      if (n.link) { t.style.cursor = "pointer"; t.addEventListener("click", (e) => { if (!e.target.closest("button")) { location.hash = n.link; t.remove(); } }); }
      atualizarSino();
      document.dispatchEvent(new CustomEvent("cozinhas:mudou", { detail: { tabela: "notificacoes" } }));
    })
    .on("postgres_changes", { event: "*", schema: "cozinhas", table: "entregas" }, () => document.dispatchEvent(new CustomEvent("cozinhas:mudou", { detail: { tabela: "entregas" } })))
    .on("postgres_changes", { event: "*", schema: "cozinhas", table: "alertas" }, () => document.dispatchEvent(new CustomEvent("cozinhas:mudou", { detail: { tabela: "alertas" } })))
    .subscribe();
}
export { atualizarSino };

// ---------- Tema ----------
const temaAtual = () => document.documentElement.dataset.tema || (matchMedia("(prefers-color-scheme: dark)").matches ? "escuro" : "claro");
function aplicarTema() { try { const t = localStorage.getItem("cozinhas-tema"); if (t) document.documentElement.dataset.tema = t; } catch { /* sem armazenamento */ } }
function trocarTema(e) {
  const novo = temaAtual() === "escuro" ? "claro" : "escuro";
  document.documentElement.dataset.tema = novo;
  try { localStorage.setItem("cozinhas-tema", novo); } catch { /* sem armazenamento */ }
  e.currentTarget.innerHTML = icone(novo === "escuro" ? "sol" : "lua");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", novo === "escuro" ? "#070f2b" : "#061847");
}

async function sair() {
  canal?.unsubscribe();
  await sb.auth.signOut();
  Object.assign(estado, { usuario: null, perfil: null, cozinha: null, fornecedor: null });
  history.replaceState(null, "", location.pathname);
  telaEntrada();
}

async function iniciar() {
  let ok;
  try { ok = await carregarContexto(); } catch (e) { telaEntrada(e.message); return; }
  if (ok === "sem_perfil") { await sb.auth.signOut(); telaEntrada("Este usuário não tem acesso ao sistema das cozinhas."); return; }
  if (!ok) { telaEntrada(); return; }
  desmontarArte?.(); desmontarArte = null;
  montarEstrutura();
  ouvirTempoReal();
  revincularPush().catch(() => {});
  if (!location.hash || location.hash === "#" || location.hash === "#/") history.replaceState(null, "", "#/" + rotaInicial());
  rotear();
}

aplicarTema();
registrarSW();
window.addEventListener("hashchange", rotear);
sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT" && estado.perfil) { estado.perfil = null; telaEntrada("Sua sessão terminou. Entre de novo."); } });
window.addEventListener("unhandledrejection", (e) => { console.error(e.reason); });
iniciar().catch((e) => erro(e));
