// Fornecedores: cooperativas, associações e agricultores. Cadastro, previsão de oferta e desempenho nas entregas.
import { de, q, estado, ehGestor, ehGestao } from "../api.js";
import { h, svg, cabecalho, cartao, vazio, aviso, selecao, entrada, tabela, num, numFlex, qtd, reais, segmentado, esqueleto, debounce, ocupado,
  toast, campo, modal, kpi, hojeISO } from "../ui.js";
import { trocarBusca } from "../app.js";
import { UFS } from "./painel.js";
import { itemEntrega } from "./entregas.js";
import { grade } from "./previsoes.js";

const TIPO = { cooperativa: "Cooperativa", associacao: "Associação", agricultor: "Agricultor familiar", empresa: "Empresa ou entidade" };

export async function render(corpo, params, busca) {
  if (params[0]) return ficha(corpo, params[0]);
  let termo = busca.get("q") || "", uf = ehGestor() ? busca.get("uf") || "" : estado.perfil.uf, origem = busca.get("origem") || "todos";
  const lista = h("div"), seg = h("div");
  const campoBusca = entrada({ type: "search", placeholder: "Nome ou CNPJ", value: termo, "aria-label": "Buscar fornecedor" });
  campoBusca.addEventListener("input", debounce(() => { termo = campoBusca.value.trim(); trocarBusca({ q: termo || null }); desenhar(); }, 300));
  const filtroUf = ehGestor() ? selecao([["", "Todas as UFs"], ...UFS.map((u) => [u, u])], uf, { "aria-label": "Filtrar por UF", style: { width: "auto" } }) : null;
  filtroUf?.addEventListener("change", () => { uf = filtroUf.value; trocarBusca({ uf: uf || null }); desenhar(); });
  corpo.append(cabecalho(null, "Fornecedores", "Organizações indicadas pelas cozinhas no levantamento de 2025 e as cadastradas pela coordenação. Fornecedores de teste levam o selo TESTE.",
    ehGestao() ? h("button.botao", { type: "button", onclick: () => editar(null, desenhar) }, svg("somar"), "Novo fornecedor…") : null),
  h("div", { style: { display: "flex", gap: "12px", flexWrap: "wrap", marginBottom: "16px" } }, seg, filtroUf, h("div", { style: { flex: "1", minWidth: "220px" } }, campoBusca)), lista);

  async function desenhar() {
    seg.replaceChildren(segmentado([["todos", "Todos"], ["acordos", "Com acordo"], ["indicados", "Indicados pelas cozinhas"], ["teste", "Teste"]], origem,
      (v) => { origem = v; trocarBusca({ origem: v === "todos" ? null : v }); desenhar(); }, "Origem"));
    lista.replaceChildren(esqueleto(6));
    let c = de("fornecedores").select("*, acordos(id)").order("nome").limit(500);
    if (uf) c = c.eq("uf", uf);
    if (termo) c = c.or(`nome.ilike.%${termo}%,cnpj.ilike.%${termo.replace(/\D/g, "") || termo}%`);
    if (origem === "indicados") c = c.eq("teste", false);
    if (origem === "teste") c = c.eq("teste", true);
    let rs = await q(() => c);
    if (origem === "acordos") rs = rs.filter((f) => f.acordos.length);
    lista.replaceChildren(tabela([
      { t: "Fornecedor", v: (f) => h("span", h("a", { href: `#/fornecedores/${f.id}` }, f.nome), f.teste ? h("span.selo-teste", { style: { marginLeft: "6px" } }, "TESTE") : null) },
      { t: "Tipo", v: (f) => TIPO[f.tipo] },
      { t: "Local", v: (f) => [f.municipio, f.uf].filter(Boolean).join("/") },
      { t: "CNPJ", v: (f) => (f.cnpj ? f.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : "") },
      { t: "Acordos", dir: true, v: (f) => num(f.acordos.length) },
      { t: "Origem", v: (f) => h("span.fraco", f.origem) },
    ], rs, { aoClicar: (f) => (location.hash = `#/fornecedores/${f.id}`), vazioTexto: "Nenhum fornecedor com esse filtro." }));
  }
  await desenhar();
}

async function ficha(corpo, id) {
  const desde = hojeISO(-60);
  const [f, entregas, acordos] = await Promise.all([
    q(() => de("fornecedores").select("*").eq("id", id).maybeSingle()),
    q(() => de("v_entregas").select("*").eq("fornecedor_id", id).gte("data_prevista", desde).order("data_prevista", { ascending: false }).limit(400)),
    q(() => de("acordos").select("*, cozinhas(nome, municipio, uf)").eq("fornecedor_id", id).eq("ativo", true)),
  ]);
  if (!f) { corpo.append(vazio("Fornecedor não encontrado")); return; }
  const passadas = entregas.filter((e) => e.data_prevista < hojeISO());
  const recebidas = passadas.filter((e) => e.status.startsWith("recebida"));
  const comDif = recebidas.filter((e) => e.status === "recebida_com_diferenca");
  const canceladas = passadas.filter((e) => e.status === "cancelada");
  const pct = (a, b) => (b ? `${numFlex(Math.round((a / b) * 1000) / 10)}%` : "sem dados");
  const prevArea = h("div");
  corpo.append(h("a.botao.texto.pequeno", { href: "#/fornecedores" }, svg("voltar"), "Fornecedores"),
    cabecalho(`${TIPO[f.tipo]}${f.teste ? " · TESTE" : ""}`, f.nome, [f.municipio, f.uf].filter(Boolean).join("/") + (f.cnpj ? ` · CNPJ ${f.cnpj}` : "") + ` · ${f.origem}`,
      ehGestao() ? h("button.botao.secundario", { type: "button", onclick: () => editar(f, () => location.reload()) }, svg("editar"), "Editar…") : null),
    h("div.grade.g4",
      kpi("Entregas em 60 dias", passadas.length, `${num(entregas.length - passadas.length)} programadas à frente`),
      kpi("Recebidas sem diferença", recebidas.length - comDif.length, pct(recebidas.length - comDif.length, passadas.length) + " das entregas", "bom"),
      kpi("Com diferença", comDif.length, pct(comDif.length, recebidas.length) + " das recebidas", comDif.length ? "alerta" : ""),
      kpi("Canceladas", canceladas.length, pct(canceladas.length, passadas.length) + " das entregas", canceladas.length ? "alerta" : "")),
    h("div", { style: { height: "18px" } }), prevArea, h("div", { style: { height: "18px" } }),
    h("div.grade.g2",
      cartao("Acordos ativos", null, tabela([
        { t: "Cozinha", v: (a) => h("a", { href: `#/cozinhas/${a.cozinha_id}` }, a.cozinhas?.nome) }, { t: "Produto", v: (a) => estado.prod[a.produto_id].nome },
        { t: "Por entrega", dir: true, v: (a) => qtd(a.quantidade_por_entrega, estado.prod[a.produto_id].unidade) }, { t: "Preço", dir: true, v: (a) => reais(a.preco_unitario) },
      ], acordos, { vazioTexto: "Sem acordos ativos." })),
      cartao("Entregas recentes", null, entregas.length ? h("div.lista", entregas.slice(0, 8).map(itemEntrega)) : vazio("Sem entregas nos últimos 60 dias"))));
  await grade(prevArea, id, false);
}

function editar(f, recarregar) {
  const nome = entrada({ value: f?.nome ?? "", required: true });
  const tipo = selecao(Object.entries(TIPO), f?.tipo ?? "cooperativa");
  const cnpj = entrada({ value: f?.cnpj ?? "", inputmode: "numeric", placeholder: "Só números" });
  const mun = entrada({ value: f?.municipio ?? "" });
  const uf = selecao([["", "UF"], ...UFS.map((u) => [u, u])], f?.uf ?? estado.perfil.uf ?? "");
  const tel = entrada({ value: f?.telefone ?? "", inputmode: "tel" });
  const email = entrada({ value: f?.email ?? "", type: "email" });
  const erroEl = h("p.erro", { role: "alert" });
  const btn = h("button.botao", { type: "submit" }, "Salvar fornecedor");
  const d = modal(f ? "Editar fornecedor" : "Novo fornecedor", h("form.form", { onsubmit: async (ev) => {
    ev.preventDefault();
    const doc = cnpj.value.replace(/\D/g, "");
    if (!nome.value.trim()) { erroEl.textContent = "Informe o nome."; nome.focus(); return; }
    if (doc && doc.length !== 14) { erroEl.textContent = "O CNPJ tem 14 dígitos."; cnpj.focus(); return; }
    if (!uf.value) { erroEl.textContent = "Informe a UF."; uf.focus(); return; }
    await ocupado(btn, async () => {
      try {
        // Coordenada do município: reaproveita a de uma cozinha do mesmo município (base do IBGE)
        const ref = mun.value.trim() ? await q(() => de("cozinhas").select("lat, lon, cod_ibge").eq("uf", uf.value).ilike("municipio", mun.value.trim()).limit(1)) : [];
        const dados = { nome: nome.value.trim(), tipo: tipo.value, cnpj: doc || null, municipio: mun.value.trim() || null, uf: uf.value, telefone: tel.value.trim() || null,
          email: email.value.trim() || null, ...(ref[0] ? { lat: ref[0].lat, lon: ref[0].lon, cod_ibge: ref[0].cod_ibge } : {}) };
        if (f) await q(() => de("fornecedores").update(dados).eq("id", f.id));
        else await q(() => de("fornecedores").insert({ ...dados, origem: "cadastrado pela coordenação" }));
        d.close(); toast("Fornecedor salvo", ref[0] || !mun.value.trim() ? "" : "Sem coordenada do município: alertas usam a UF para avisar este fornecedor."); recarregar();
      } catch (x) { erroEl.textContent = x.message; }
    });
  } }, h("div.linha-form", campo("Nome", nome), campo("Tipo", tipo)), h("div.linha-form", campo("CNPJ", cnpj), campo("Município", mun), campo("UF", uf)),
    h("div.linha-form", campo("Telefone", tel), campo("E-mail", email)), erroEl, h("div.acoes-form", btn)));
}
