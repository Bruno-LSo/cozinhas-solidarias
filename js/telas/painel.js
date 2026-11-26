// Painel da coordenação: a rede inteira numa tela. Prioridade é nunca faltar alimento para a produção do dia.
import { de, q, rpc, estado, ehGestor } from "../api.js";
import { h, svg, cabecalho, cartao, kpi, reais, num, numFlex, data, quandoDia, vazio, selecao, tabela, chip, esqueleto } from "../ui.js";
import { trocarBusca } from "../app.js";
import { itemAlerta, nomesCozinhas } from "./comum.js";

export const UFS = ["AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA", "PB", "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO"];
const PRIORIDADE = { 1: ["Crítica", "perigo"], 2: ["Atenção", "ocre"], 3: ["Em dia", "verde"] };

// Espalha um pouco as cozinhas do mesmo município para não se sobreporem no mapa (só na tela)
function deslocar(id, lat, lon) {
  let s = 0; for (const c of id) s = (s * 31 + c.charCodeAt(0)) % 100000;
  const ang = (s % 360) * (Math.PI / 180), r = 0.006 + ((s % 97) / 97) * 0.03;
  return [lat + Math.sin(ang) * r, lon + Math.cos(ang) * r];
}

export async function esperarLeaflet() {
  for (let n = 0; n < 50 && !window.L; n++) await new Promise((r) => setTimeout(r, 100));
  return window.L;
}

export function camadaBase(L, mapa) {
  const escuro = document.documentElement.dataset.tema === "escuro" || (!document.documentElement.dataset.tema && matchMedia("(prefers-color-scheme: dark)").matches);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18, className: escuro ? "mapa-escuro" : "",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
  }).addTo(mapa);
}

export async function render(corpo, params, busca) {
  let uf = ehGestor() ? busca.get("uf") || "" : estado.perfil.uf;
  const area = h("div");
  const filtro = ehGestor() ? selecao([["", "Brasil inteiro"], ...UFS.map((u) => [u, u])], uf, { "aria-label": "Filtrar por UF", style: { width: "auto", minWidth: "170px" } }) : h("span.chip.azul.semponto", `UF ${uf}`);
  if (ehGestor()) filtro.addEventListener("change", () => { uf = filtro.value; trocarBusca({ uf: uf || null }); desenhar(); });
  corpo.append(cabecalho(ehGestor() ? "Coordenação geral" : "Superintendência regional", "Painel da rede",
    "Onde falta comida agora, o que está a caminho e o que precisa de decisão. A fila de prioridade ordena as cozinhas pelo menor estoque em dias.", filtro), area);
  let mapa = null, timer = 0, observador = null;

  async function desenhar() {
    area.replaceChildren(esqueleto(2, 120));
    let cp = de("v_prioridade").select("*").order("prioridade").order("menor_cobertura_dias", { ascending: true, nullsFirst: false }).limit(1000);
    let ca = de("alertas").select("*").in("status", ["aberto", "em_atendimento"]).order("criado_em", { ascending: false }).limit(60);
    let cf = de("fornecedores").select("id, nome, lat, lon, uf, teste").eq("ativo", true).not("lat", "is", null);
    if (uf) { cp = cp.eq("uf", uf); ca = ca.eq("uf", uf); cf = cf.eq("uf", uf); }
    const [p, prio, alertas, forns] = await Promise.all([rpc("painel", { p_uf: uf || null }), q(() => cp), q(() => ca), q(() => cf)]);
    const operando = prio.filter((c) => c.prioridade != null);
    const fila = operando.filter((c) => c.prioridade && c.prioridade < 3).slice(0, 30);
    const nomes = await nomesCozinhas(alertas.map((a) => a.cozinha_id));
    const ordemU = { critica: 0, alta: 1, media: 2 };
    alertas.sort((a, b) => ordemU[a.urgencia] - ordemU[b.urgencia]);

    const mapaEl = h("div.mapa", { role: "region", "aria-label": "Mapa das cozinhas por prioridade" });
    area.replaceChildren(
      h("div.grade.g4",
        kpi("Cozinhas na chamada", p.cozinhas, `${num(p.cozinhas_operando)} com estoque registrado · ${num(p.porcoes_dia)} refeições por dia`),
        kpi("Cozinhas em situação crítica", p.criticas, `${num(p.atencao)} pedem atenção`, p.criticas ? "alerta" : "bom"),
        kpi("Entregas hoje", p.entregas_hoje, `${num(p.em_transito)} em trânsito agora · ${num(p.atrasadas)} atrasadas`, p.atrasadas ? "alerta" : ""),
        kpi("Alertas abertos", p.alertas.total, `${num(p.alertas.critica)} críticos · ${num(p.alertas.alta)} altos`, p.alertas.critica ? "alerta" : ""),
        kpi("A pagar", p.pagamentos.pendente_valor, `${num(p.pagamentos.pendente_qtd)} entrega(s)`, "", reais),
        kpi("Pagamentos vencidos", p.pagamentos.vencido_valor, `${num(p.pagamentos.vencido_qtd)} entrega(s) · ${num(p.pagamentos.contestado_qtd)} contestado(s)`, p.pagamentos.vencido_qtd ? "alerta" : "bom", reais),
        kpi("Recebimentos em 30 dias", p.recebidas_30d, `${num(p.divergencias_30d)} com diferença (${p.recebidas_30d ? numFlex((p.divergencias_30d / p.recebidas_30d) * 100) : 0}%)`),
        kpi("Fornecedores ativos", p.fornecedores, "com acordos ou previsão")),
      h("div", { style: { height: "18px" } }),
      h("div.grade.g-lado",
        cartao("Mapa da rede", "Cada ponto é uma cozinha com estoque registrado, pela cor da prioridade: vermelho crítico, ocre atenção, verde em dia. Quadrados azuis são fornecedores.",
          mapaEl, h("div.legenda", { style: { marginTop: "10px" } }, h("span", { style: { "--c": "var(--perigo)" } }, "Crítica"), h("span", { style: { "--c": "var(--ocre)" } }, "Atenção"),
            h("span", { style: { "--c": "#2a9d00" } }, "Em dia"), h("span", { style: { "--c": "var(--azul)" } }, "Fornecedor"))),
        cartao("Alertas que pedem decisão", "Primeiro os críticos. Abra para ver ofertas, contatos e encerrar.",
          alertas.length ? h("div.lista", alertas.slice(0, 7).map((a) => itemAlerta(a, nomes))) : vazio("Nenhum alerta aberto"),
          h("div.acoes-form", { style: { marginTop: "12px" } }, h("a.botao.secundario.pequeno", { href: "#/alertas" }, "Todos os alertas")))),
      h("div", { style: { height: "18px" } }),
      cartao("Fila de prioridade", "Cozinhas com produto essencial (arroz, feijão, proteínas, farinhas) abaixo do limite de dias de estoque. A primeira da lista é a que acaba antes.",
        tabela([
          { t: "Cozinha", v: (c) => h("a", { href: `#/cozinhas/${c.cozinha_id}` }, c.nome) },
          { t: "Local", v: (c) => `${c.municipio}/${c.uf}` },
          { t: "Prioridade", v: (c) => chip(PRIORIDADE, c.prioridade) },
          { t: "Menor estoque", dir: true, v: (c) => h("b", { style: { color: c.menor_cobertura_dias < (estado.config.cobertura_critica_dias ?? 2) ? "var(--perigo)" : null } }, `${numFlex(c.menor_cobertura_dias ?? 0)} dias`) },
          { t: "Produtos críticos", dir: true, v: (c) => num(c.produtos_criticos) },
          { t: "Próxima entrega", v: (c) => (c.proxima_entrega ? `${data(c.proxima_entrega)} (${quandoDia(c.proxima_entrega)})` : h("span", { style: { color: "var(--perigo)", fontWeight: "700" } }, "nenhuma programada")) },
          { t: "Alertas", dir: true, v: (c) => num(c.alertas_abertos) },
        ], fila, { aoClicar: (c) => (location.hash = `#/cozinhas/${c.cozinha_id}`), vazioTexto: "Nenhuma cozinha abaixo do limite. A rede está abastecida." })),
      !uf && ehGestor() ? h("div", { style: { height: "18px" } }) : null,
      !uf && ehGestor() ? cartao("Situação por UF", "Cozinhas da chamada em cada UF, separando as que estão em situação crítica ou de atenção.",
        h("p.fraco", { style: { marginBottom: "10px" } }, "A barra mostra a parte das cozinhas da UF em situação crítica (vermelho) ou de atenção (ocre). Cozinha sem estoque registrado não entra na conta de críticas."),
        h("div.barras", p.por_uf.filter((x) => x.cozinhas).sort((a, b) => b.criticas - a.criticas || b.cozinhas - a.cozinhas).map((x) => h("div.linha",
          h("a", { href: `#/painel?uf=${x.uf}`, onclick: (e) => { e.preventDefault(); filtro.value = x.uf; filtro.dispatchEvent(new Event("change")); } }, x.uf),
          h("div", { style: { display: "flex", height: "12px", borderRadius: "6px", overflow: "hidden", background: "var(--fundo-2)" } },
            h("i", { style: { width: `${(x.criticas / x.cozinhas) * 100}%`, background: "var(--perigo)" } }),
            h("i", { style: { width: `${(x.atencao / x.cozinhas) * 100}%`, background: "var(--ocre)" } })),
          h("span.fraco.num", `${num(x.cozinhas)} cozinhas · ${num(x.criticas)} críticas`))))) : null);

    const L = await esperarLeaflet();
    if (!L) { mapaEl.replaceChildren(vazio("Mapa indisponível", "Não foi possível carregar o mapa. O restante do painel continua valendo.")); return; }
    observador?.disconnect(); clearTimeout(timer);
    mapa?.remove();
    mapa = L.map(mapaEl, { zoomControl: true, attributionControl: true, scrollWheelZoom: false });
    camadaBase(L, mapa);
    const pontos = [];
    for (const c of operando) {
      if (c.lat == null) continue;
      const pos = deslocar(c.cozinha_id, Number(c.lat), Number(c.lon));
      pontos.push(pos);
      L.marker(pos, { icon: L.divIcon({ className: "", html: `<span class="marcador-mapa p${c.prioridade}"></span>`, iconSize: [14, 14] }), title: c.nome, keyboard: false })
        .bindPopup(`<b>${c.nome.replace(/</g, "&lt;")}</b><br>${c.municipio}/${c.uf}<br>Menor estoque: ${numFlex(c.menor_cobertura_dias ?? 0)} dias<br><a href="#/cozinhas/${c.cozinha_id}">Abrir a cozinha</a>`)
        .addTo(mapa);
    }
    for (const f of forns) {
      const pos = [Number(f.lat), Number(f.lon)];
      pontos.push(pos);
      L.marker(pos, { icon: L.divIcon({ className: "", html: '<span class="marcador-mapa f"></span>', iconSize: [14, 14] }), title: f.nome, keyboard: false })
        .bindPopup(`<b>${f.nome.replace(/</g, "&lt;")}</b><br>Fornecedor<br><a href="#/fornecedores/${f.id}">Abrir o fornecedor</a>`).addTo(mapa);
    }
    const este = mapa;
    const enquadrar = () => {
      if (mapa !== este || !mapaEl.isConnected) return;
      este.invalidateSize();
      if (pontos.length) este.fitBounds(pontos, { padding: [24, 24], maxZoom: 10 }); else este.setView([-14.5, -51], 4);
    };
    enquadrar();
    clearTimeout(timer); timer = setTimeout(enquadrar, 350);
    observador?.disconnect();
    observador = new ResizeObserver(() => { if (mapa === este && mapaEl.isConnected) este.invalidateSize(); });
    observador.observe(mapaEl);
  }
  await desenhar();
  return () => { observador?.disconnect(); clearTimeout(timer); const m = mapa; mapa = null; m?.remove(); };
}
