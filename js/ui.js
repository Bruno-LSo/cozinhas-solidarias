// Componentes de interface e formatação no padrão brasileiro.
import { icone } from "./icones.js";

// Cria elemento: h("div.classe#id", {atributos}, filhos...). Texto vira nó de texto (sem HTML).
export function h(seletor, attrs, ...filhos) {
  const [tag, ...partes] = seletor.split(/(?=[.#])/);
  const el = document.createElement(tag || "div");
  for (const p of partes) p[0] === "." ? el.classList.add(p.slice(1)) : (el.id = p.slice(1));
  if (attrs && (typeof attrs !== "object" || attrs instanceof Node || Array.isArray(attrs))) { filhos.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "html") el.innerHTML = v;
    else if (k === "style" && typeof v === "object") for (const [pk, pv] of Object.entries(v)) { if (pk.startsWith("--")) el.style.setProperty(pk, pv); else el.style[pk] = pv; }
    else if (k === "dados") Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  const por = (f) => { if (f == null || f === false) return; if (Array.isArray(f)) f.forEach(por); else el.append(f instanceof Node ? f : document.createTextNode(String(f))); };
  filhos.forEach(por);
  return el;
}
export const svg = (nome, rotulo) => { const s = h("span", { html: icone(nome, rotulo) }); return s.firstElementChild; };

// append e replaceChildren ignoram nulo e false, como o h(): evita "null" escrito na tela em blocos condicionais
for (const nome of ["append", "replaceChildren", "prepend"]) {
  const original = Element.prototype[nome];
  Element.prototype[nome] = function (...nos) { return original.apply(this, nos.filter((n) => n != null && n !== false)); };
}

// ---------- Formatação ----------
const NUM = new Map();
export function num(v, casas = 0) {
  const k = casas;
  if (!NUM.has(k)) NUM.set(k, new Intl.NumberFormat("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas }));
  return NUM.get(k).format(Number(v ?? 0));
}
export function numFlex(v) { const n = Number(v ?? 0); return num(n, Number.isInteger(n) ? 0 : (Math.abs(n) < 10 ? 2 : 1)); }
const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const reais = (v) => REAIS.format(Number(v ?? 0));
export function qtd(v, unidade) { return `${numFlex(v)} ${unidade === "dúzia" ? (Math.abs(Number(v)) === 1 ? "dúzia" : "dúzias") : unidade}`; }
const DATA = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" });
const DATA_CURTA = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
const HORA = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const MES = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" });
const MES_LONGO = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
const soData = (d) => (typeof d === "string" && d.length === 10 ? new Date(d + "T12:00:00-03:00") : new Date(d));
export const data = (d) => (d ? DATA.format(soData(d)) : "");
export const dataCurta = (d) => (d ? DATA_CURTA.format(soData(d)).replace(".", "") : "");
export const hora = (d) => (d ? HORA.format(new Date(d)).replace(":", "h") : "");
export const dataHora = (d) => (d ? `${data(d)} às ${hora(d)}` : "");
export const mes = (d) => MES.format(new Date(d + "T00:00:00Z")).replace(".", "").replace(" de ", "/");
export const mesLongo = (d) => MES_LONGO.format(new Date(d + "T00:00:00Z"));
export function hojeISO(desloc = 0) {
  const d = new Date(Date.now() + desloc * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
}
export function relativo(d) {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "agora";
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  const dias = Math.floor(s / 86400);
  return dias === 1 ? "ontem" : `há ${dias} dias`;
}
export function diasAte(iso) {
  const a = new Date(hojeISO() + "T12:00:00Z"), b = new Date(iso + "T12:00:00Z");
  return Math.round((b - a) / 86400000);
}
export function quandoDia(iso) {
  const n = diasAte(iso);
  if (n === 0) return "hoje";
  if (n === 1) return "amanhã";
  if (n === -1) return "ontem";
  return n > 0 ? `em ${n} dias` : `há ${-n} dias`;
}

// ---------- Status ----------
export const STATUS_ENTREGA = {
  programada: ["Programada", "azul"], em_transito: ["Em trânsito", "verde vivo"], recebida: ["Recebida", "verde"],
  recebida_com_diferenca: ["Recebida com diferença", "ocre"], cancelada: ["Cancelada", "perigo"],
};
export const STATUS_PAGAMENTO = {
  pendente: ["A pagar", "azul"], pago_informado: ["Pago, aguardando confirmação", "ocre"], confirmado: ["Confirmado", "verde"], contestado: ["Contestado", "perigo"],
};
export const STATUS_ALERTA = { aberto: ["Aberto", "perigo vivo"], em_atendimento: ["Em atendimento", "ocre"], resolvido: ["Resolvido", "verde"], cancelado: ["Cancelado", ""] };
export const URGENCIA = { critica: ["Crítica", "perigo vivo"], alta: ["Alta", "barro"], media: ["Média", "ocre"] };
export const NIVEL = { critico: ["Crítico", "perigo"], atencao: ["Atenção", "ocre"], ok: ["Em dia", "verde"], sem_consumo: ["Sem consumo previsto", ""] };
export const TIPO_ALERTA = {
  necessidade: "Pedido de ajuda", estoque_critico: "Estoque crítico", entrega_atrasada: "Entrega atrasada",
  divergencia: "Diferença no recebimento", previsao_desatualizada: "Previsão desatualizada", pagamento_atrasado: "Pagamento vencido",
};
export function chip(mapa, chave, extra) {
  const [rotulo, cor] = mapa[chave] ?? [chave, ""];
  return h(`span.chip${cor ? "." + cor.split(" ").join(".") : ""}`, rotulo + (extra ? ` ${extra}` : ""));
}

// ---------- Avisos ----------
let caixaToast;
export function toast(titulo, texto = "", tipo = "ok", duracao = 5200) {
  caixaToast ??= document.body.appendChild(h("div.toasts", { role: "status", "aria-live": "polite" }));
  const t = h(`div.toast.${tipo}`, h("div", h("b", titulo), texto ? h("span", texto) : null),
    h("button", { type: "button", "aria-label": "Fechar aviso", onclick: () => t.remove(), html: icone("fechar") }));
  caixaToast.append(t);
  if (tipo !== "erro" && duracao) setTimeout(() => t.remove(), duracao);
  return t;
}
export const erro = (e, titulo = "Não deu certo") => toast(titulo, e?.message ?? String(e), "erro", 0);

// ---------- Modal ----------
export function modal(titulo, conteudo, { largo = false, aoFechar } = {}) {
  const gatilho = document.activeElement;
  const d = h(`dialog.modal${largo ? ".largo" : ""}`, { "aria-labelledby": "titulo-modal" },
    h("div.cab-modal", h("h2#titulo-modal", titulo),
      h("button.icone-botao", { type: "button", "aria-label": "Fechar", onclick: () => d.close(), html: icone("fechar") })),
    h("div.corpo-modal", conteudo));
  d.addEventListener("close", () => { d.remove(); gatilho?.focus?.(); aoFechar?.(); });
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  document.body.append(d);
  d.showModal();
  return d;
}
export function confirmar(titulo, texto, rotuloAcao, { perigo = false } = {}) {
  return new Promise((ok) => {
    let resposta = false;
    const d = modal(titulo, h("div.form", h("p", texto), h("div.acoes-form",
      h("button.botao.secundario", { type: "button", onclick: () => d.close() }, "Cancelar"),
      h(`button.botao${perigo ? ".perigo" : ""}`, { type: "button", onclick: () => { resposta = true; d.close(); } }, rotuloAcao))),
      { aoFechar: () => ok(resposta) });
  });
}

// Botão que mostra giro e evita duplo envio
export async function ocupado(botao, acao) {
  if (botao.getAttribute("aria-busy") === "true") return;
  botao.setAttribute("aria-busy", "true");
  const giro = h("span.giro", { "aria-hidden": "true" });
  botao.prepend(giro);
  try { return await acao(); } finally { giro.remove(); botao.removeAttribute("aria-busy"); }
}

// Ajuda "?" com balão acessível
export function ajuda(texto) {
  const b = h("button.ajuda", { type: "button", "aria-label": "Ajuda sobre esta seção", "aria-expanded": "false" }, "?");
  let balao;
  const fechar = () => { balao?.remove(); balao = null; b.setAttribute("aria-expanded", "false"); document.removeEventListener("click", fora, true); };
  const fora = (e) => { if (e.target !== b && !balao?.contains(e.target)) fechar(); };
  b.addEventListener("click", () => {
    if (balao) return fechar();
    balao = h("div.balao", { role: "note" }, texto);
    document.body.append(balao);
    const r = b.getBoundingClientRect();
    const x = Math.min(window.innerWidth - balao.offsetWidth - 12, Math.max(12, r.left - 140));
    balao.style.left = `${x + window.scrollX}px`;
    balao.style.top = `${r.bottom + window.scrollY + 8}px`;
    b.setAttribute("aria-expanded", "true");
    setTimeout(() => document.addEventListener("click", fora, true));
  });
  b.addEventListener("keydown", (e) => { if (e.key === "Escape") fechar(); });
  return b;
}

export function vazio(titulo, texto, acao) {
  return h("div.vazio", h("span", { html: icone("receita") }), h("b", titulo), texto ? h("p", texto) : null, acao ?? null);
}
export function esqueleto(linhas = 4, altura = 56) {
  return h("div.lista", Array.from({ length: linhas }, () => h("div.esqueleto", { style: { height: `${altura}px` } })));
}
export function aviso(texto, tipo = "", nomeIcone = "info") {
  return h(`div.aviso${tipo ? "." + tipo : ""}`, h("span", { html: icone(nomeIcone) }).firstElementChild, h("div", texto));
}

export function cabecalho(sobre, titulo, texto, ...direita) {
  return h("div.cabecalho", h("div", sobre ? h("span.sobretitulo", sobre) : null, h("h1", titulo), texto ? h("p.sobre", texto) : null),
    direita.length ? h("div.direita", direita) : null);
}
export function cartao(titulo, ajudaTexto, ...conteudo) {
  return h("section.cartao.brilho", titulo ? h("header", h("h2", titulo), ajudaTexto ? ajuda(ajudaTexto) : null) : null, conteudo);
}
export function kpi(rotulo, valor, detalhe, tipo = "", formatar = (v) => num(v)) {
  const v = h("span.valor", formatar(0));
  contarAte(v, Number(valor) || 0, formatar);
  return h(`div.cartao.kpi${tipo ? "." + tipo : ""}`, h("i.marca-kpi"), h("span.rotulo", rotulo), v, detalhe ? h("span.detalhe", detalhe) : null);
}

// Número que sobe até o valor (respeita movimento reduzido)
export function contarAte(el, alvo, formatar = (v) => num(v)) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !alvo) { el.textContent = formatar(alvo); return; }
  const ini = performance.now(), dur = 900;
  const passo = (t) => {
    const p = Math.min(1, (t - ini) / dur), e = 1 - Math.pow(1 - p, 3);
    el.textContent = formatar(alvo * e);
    if (p < 1) requestAnimationFrame(passo); else el.textContent = formatar(alvo);
  };
  requestAnimationFrame(passo);
}

export function barra(dias, nivel, maxDias = 21) {
  const pct = Math.max(2, Math.min(100, ((Number(dias) || 0) / maxDias) * 100));
  const b = h(`div.barra.${nivel}`, { role: "img", "aria-label": `${numFlex(dias)} dias de cobertura` }, h("i", { style: { width: "0%" } }));
  requestAnimationFrame(() => requestAnimationFrame(() => (b.firstChild.style.width = pct + "%")));
  return b;
}

export function tabela(colunas, linhas, { aoClicar, vazioTexto = "Nada por aqui." } = {}) {
  if (!linhas.length) return vazio(vazioTexto);
  return h("div.tabela-envolve", h("table.tabela",
    h("thead", h("tr", colunas.map((c) => h("th", { class: c.dir ? "dir" : null, scope: "col" }, c.t)))),
    h("tbody", linhas.map((l) => {
      const tr = h(`tr${aoClicar ? ".clicavel" : ""}`, colunas.map((c) => h("td", { class: c.dir ? "dir" : null }, c.v(l))));
      if (aoClicar) tr.addEventListener("click", (e) => { if (!e.target.closest("a,button")) aoClicar(l); });
      return tr;
    }))));
}

export function segmentado(opcoes, atual, aoMudar, rotulo) {
  const g = h("div.segmentado", { role: "group", "aria-label": rotulo });
  for (const [valor, texto] of opcoes) {
    g.append(h("button", { type: "button", "aria-pressed": String(valor === atual), onclick: () => aoMudar(valor) }, texto));
  }
  return g;
}

export function campo(rotulo, entrada, dica, id) {
  const ident = id || "c" + Math.random().toString(36).slice(2, 8);
  entrada.id = ident;
  if (dica) entrada.setAttribute("aria-describedby", ident + "-d");
  return h("div.campo", h("label", { for: ident }, rotulo), entrada, dica ? h("span.dica", { id: ident + "-d" }, dica) : null);
}
export const entrada = (attrs = {}) => h("input.entrada", attrs);
export function selecao(opcoes, valor, attrs = {}) {
  const s = h("select.entrada", attrs);
  for (const [v, t] of opcoes) s.append(h("option", { value: v, selected: String(v) === String(valor) ? true : null }, t));
  return s;
}
export const areaTexto = (attrs = {}) => h("textarea.entrada", attrs);

// Número digitado em pt-BR ("1.234,5") para número
export function lerNumero(texto) {
  if (texto == null || String(texto).trim() === "") return null;
  const s = String(texto).trim().replace(/\s/g, "");
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(n) ? n : NaN;
}
export const paraCampo = (v) => (v == null ? "" : String(Number(v)).replace(".", ","));

// Brilho que segue o mouse nos cartões
document.addEventListener("pointermove", (e) => {
  const c = e.target.closest?.(".brilho");
  if (!c) return;
  const r = c.getBoundingClientRect();
  c.style.setProperty("--mx", `${e.clientX - r.left}px`);
  c.style.setProperty("--my", `${e.clientY - r.top}px`);
}, { passive: true });

export function debounce(f, ms = 250) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; }
