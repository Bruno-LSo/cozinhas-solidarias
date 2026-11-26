// Cozinhas da chamada: busca, prioridade e ficha completa (cadastro do MDS, demanda de 2025, estoque, entregas, acordos e alertas).
import { de, q, estado, ehGestor } from "../api.js";
import { h, svg, cabecalho, cartao, chip, vazio, aviso, selecao, entrada, tabela, num, numFlex, qtd, data, quandoDia, segmentado, esqueleto,
  debounce, ocupado, toast, lerNumero, campo, modal } from "../ui.js";
import { trocarBusca } from "../app.js";
import { UFS } from "./painel.js";
import { itemEntrega } from "./entregas.js";
import { itemAlerta } from "./comum.js";
import { render as estoque } from "./estoque.js";

const PRIORIDADE = { 1: ["Crítica", "perigo"], 2: ["Atenção", "ocre"], 3: ["Em dia", "verde"] };

export async function render(corpo, params, busca) {
  if (params[0]) return ficha(corpo, params[0]);
  let termo = busca.get("q") || "", uf = ehGestor() ? busca.get("uf") || "" : estado.perfil.uf, filtro = busca.get("situacao") || "todas";
  const lista = h("div"), seg = h("div");
  const campoBusca = entrada({ type: "search", placeholder: "Nome, código ou município", value: termo, "aria-label": "Buscar cozinha" });
  campoBusca.addEventListener("input", debounce(() => { termo = campoBusca.value.trim(); trocarBusca({ q: termo || null }); desenhar(); }, 300));
  const filtroUf = ehGestor() ? selecao([["", "Todas as UFs"], ...UFS.map((u) => [u, u])], uf, { "aria-label": "Filtrar por UF", style: { width: "auto" } }) : null;
  filtroUf?.addEventListener("change", () => { uf = filtroUf.value; trocarBusca({ uf: uf || null }); desenhar(); });
  corpo.append(cabecalho(null, "Cozinhas", "As cozinhas solidárias da chamada de 2025, com o cadastro do MDS, a demanda informada e a situação de abastecimento."),
    h("div", { style: { display: "flex", gap: "12px", flexWrap: "wrap", marginBottom: "16px", alignItems: "center" } }, seg, filtroUf, h("div", { style: { flex: "1", minWidth: "220px" } }, campoBusca)), lista);

  async function desenhar() {
    seg.replaceChildren(segmentado([["todas", "Todas"], ["1", "Críticas"], ["2", "Atenção"], ["operando", "Com estoque"]], filtro,
      (v) => { filtro = v; trocarBusca({ situacao: v === "todas" ? null : v }); desenhar(); }, "Situação"));
    lista.replaceChildren(esqueleto(6));
    let c = de("v_prioridade").select("*").order("uf").order("nome").limit(600);
    if (uf) c = c.eq("uf", uf);
    if (termo) c = c.or(`nome.ilike.%${termo}%,cozinha_id.ilike.%${termo}%,municipio.ilike.%${termo}%`);
    if (filtro === "1" || filtro === "2") c = c.eq("prioridade", Number(filtro));
    if (filtro === "operando") c = c.not("prioridade", "is", null);
    const rs = await q(() => c);
    lista.replaceChildren(h("p.fraco", { style: { marginBottom: "8px" } }, `${num(rs.length)} cozinha(s)`), tabela([
      { t: "Código", v: (k) => k.cozinha_id },
      { t: "Cozinha", v: (k) => h("a", { href: `#/cozinhas/${k.cozinha_id}` }, k.nome) },
      { t: "Local", v: (k) => `${k.municipio}/${k.uf}` },
      { t: "Refeições/dia", dir: true, v: (k) => num(k.porcoes_dia) },
      { t: "Situação", v: (k) => (k.prioridade == null ? h("span.chip", "Sem estoque registrado") : chip(PRIORIDADE, k.prioridade)) },
      { t: "Menor estoque", dir: true, v: (k) => (k.menor_cobertura_dias == null ? "" : `${numFlex(k.menor_cobertura_dias)} dias`) },
      { t: "Próxima entrega", v: (k) => (k.proxima_entrega ? data(k.proxima_entrega) : "") },
    ], rs, { aoClicar: (k) => (location.hash = `#/cozinhas/${k.cozinha_id}`), vazioTexto: "Nenhuma cozinha com esse filtro." }));
  }
  await desenhar();
}

async function ficha(corpo, id) {
  const [k, demanda, entregas, acordos, alertas, perfis] = await Promise.all([
    q(() => de("cozinhas").select("*").eq("id", id).maybeSingle()),
    q(() => de("cozinha_demanda").select("*").eq("cozinha_id", id)),
    q(() => de("v_entregas").select("*").eq("cozinha_id", id).order("data_prevista", { ascending: false }).limit(12)),
    q(() => de("acordos").select("*, fornecedores(nome)").eq("cozinha_id", id).eq("ativo", true)),
    q(() => de("alertas").select("*").eq("cozinha_id", id).in("status", ["aberto", "em_atendimento"]).order("criado_em", { ascending: false })),
    q(() => de("perfis").select("login, nome, ativo").eq("cozinha_id", id)),
  ]);
  if (!k) { corpo.append(vazio("Cozinha não encontrada")); return; }
  const porProd = {};
  demanda.forEach((d) => ((porProd[d.produto_id] ??= {})[d.frequencia] = d.quantidade));
  const estoqueArea = h("div");
  corpo.append(h("a.botao.texto.pequeno", { href: "#/cozinhas" }, svg("voltar"), "Cozinhas"),
    cabecalho(`${k.id} · ${k.situacao_mds ?? ""}`, k.nome, `${[k.endereco, k.bairro].filter(Boolean).join(", ")} · ${k.municipio}/${k.uf}`,
      ehGestor() || estado.perfil.papel === "regional" ? h("button.botao.secundario", { type: "button", onclick: () => editar(k) }, svg("editar"), "Editar dados…") : null),
    h("div.grade.g3",
      cartao("Contato", null, h("p", h("b", k.representante ?? "Representante não informado")), h("p.fraco", [k.telefone, k.email].filter(Boolean).join(" · ") || "Sem telefone ou e-mail"),
        perfis.length ? h("p.fraco", { style: { marginTop: "8px" } }, `Login(s) no sistema: ${perfis.map((p) => p.login + (p.ativo ? "" : " (inativo)")).join(", ")}`) : aviso("A cozinha ainda não tem login no sistema.", "", "info")),
      cartao("Funcionamento (MDS)", "Dados do cadastro do MDS de maio de 2025.",
        h("p", `${num(k.porcoes_dia)} refeições por dia de trabalho${k.porcoes_fonte === "padrão" ? " (valor padrão; o cadastro não informa)" : ""}`),
        h("p.fraco", [k.refeicoes_ofertadas, k.dias_funcionamento].filter(Boolean).join(" · "))),
      cartao("Armazenamento (MDS)", "Usado para avaliar justificativas de recebimento acima do confirmado.",
        h("p", k.armazenamento_frio ?? "Não informado"), h("p.fraco", k.espaco_armazenamento ? `Espaço para armazenar: ${k.espaco_armazenamento}` : ""),
        k.local_entrega ? h("p.fraco", `Local de entrega: ${k.local_entrega}`) : null)),
    h("div", { style: { height: "18px" } }),
    alertas.length ? cartao("Alertas abertos", null, h("div.lista", alertas.map((a) => itemAlerta(a, { [k.id]: k.nome })))) : null,
    alertas.length ? h("div", { style: { height: "18px" } }) : null,
    cartao("Estoque e cobertura", "Saldo por produto e dias de consumo previsto.", estoqueArea),
    h("div", { style: { height: "18px" } }),
    h("div.grade.g2",
      cartao("Entregas recentes e próximas", null, entregas.length ? h("div.lista", entregas.map(itemEntrega)) : vazio("Nenhuma entrega registrada")),
      cartao("Acordos ativos", null, tabela([
        { t: "Produto", v: (a) => estado.prod[a.produto_id].nome }, { t: "Fornecedor", v: (a) => a.fornecedores?.nome },
        { t: "Por entrega", dir: true, v: (a) => qtd(a.quantidade_por_entrega, estado.prod[a.produto_id].unidade) }, { t: "Frequência", v: (a) => a.frequencia },
      ], acordos, { vazioTexto: "Sem acordos ativos." }))),
    h("div", { style: { height: "18px" } }),
    cartao("Demanda informada no levantamento de 2025", "O que a cozinha pediu no formulário da chamada, por frequência. Base da demanda estimada quando ainda não há cardápio.",
      tabela([
        { t: "Produto", v: (r) => estado.prod[r.pid].nome },
        { t: "Quinzenal", dir: true, v: (r) => (r.d.quinzenal ? qtd(r.d.quinzenal, estado.prod[r.pid].unidade) : "") },
        { t: "Mensal", dir: true, v: (r) => (r.d.mensal ? qtd(r.d.mensal, estado.prod[r.pid].unidade) : "") },
        { t: "Bimestral", dir: true, v: (r) => (r.d.bimestral ? qtd(r.d.bimestral, estado.prod[r.pid].unidade) : "") },
      ], Object.entries(porProd).map(([pid, d]) => ({ pid, d })).sort((a, b) => estado.prod[a.pid].ordem - estado.prod[b.pid].ordem), { vazioTexto: "Sem demanda registrada." }),
      k.demanda_extra ? h("p.fraco", { style: { marginTop: "10px" } }, `Fora da lista: ${k.demanda_extra}`) : null,
      k.sugestoes ? h("p.fraco", `Sugestão da cozinha: ${k.sugestoes}`) : null));
  await estoque(estoqueArea, [], new URLSearchParams(), id);
}

function editar(k) {
  const porc = entrada({ inputmode: "numeric", value: String(k.porcoes_dia) });
  const cap = entrada({ inputmode: "decimal", value: k.capacidade_estoque_kg ?? "" });
  const tel = entrada({ value: k.telefone ?? "", inputmode: "tel" });
  const rep = entrada({ value: k.representante ?? "" });
  const erroEl = h("p.erro", { role: "alert" });
  const btn = h("button.botao", { type: "submit" }, "Salvar");
  const d = modal(`Editar ${k.nome}`, h("form.form", { onsubmit: async (ev) => {
    ev.preventDefault();
    const n = lerNumero(porc.value), c = lerNumero(cap.value);
    if (!n || n <= 0 || !Number.isInteger(n)) { erroEl.textContent = "Informe as refeições por dia, um número inteiro."; porc.focus(); return; }
    await ocupado(btn, async () => {
      try {
        await q(() => de("cozinhas").update({ porcoes_dia: n, porcoes_fonte: n !== k.porcoes_dia ? "cozinha" : k.porcoes_fonte, capacidade_estoque_kg: c || null,
          telefone: tel.value.trim() || null, representante: rep.value.trim() || null }).eq("id", k.id));
        d.close(); toast("Dados da cozinha salvos"); location.reload();
      } catch (x) { erroEl.textContent = x.message; }
    });
  } }, h("div.linha-form", campo("Refeições por dia", porc), campo("Capacidade de estoque (kg)", cap)), h("div.linha-form", campo("Representante", rep), campo("Telefone", tel)), erroEl, h("div.acoes-form", btn)));
}
