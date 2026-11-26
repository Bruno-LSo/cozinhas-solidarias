// Acesso ao Supabase: cliente, chamadas com nova tentativa em falha de rede e mensagens de erro legíveis.
import { SUPA_URL, SUPA_ANON, DOMINIO_LOGIN } from "./config.js";

export const sb = window.supabase.createClient(SUPA_URL, SUPA_ANON, {
  db: { schema: "cozinhas" },
  auth: { persistSession: true, autoRefreshToken: true, storageKey: "cozinhas-sessao" },
  realtime: { params: { eventsPerSecond: 5 } },
});

export const estado = { usuario: null, perfil: null, cozinha: null, fornecedor: null, produtos: [], prod: {}, config: {} };

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const ehRede = (e) => !e?.code && /fetch|network|Failed|Load failed|timeout/i.test(e?.message ?? "");

export function mensagemErro(e) {
  if (!e) return "Algo deu errado.";
  if (ehRede(e)) return "Sem conexão com o servidor. Verifique a internet e tente de novo.";
  if (e.code === "PGRST301" || /JWT/i.test(e.message)) return "Sua sessão expirou. Entre de novo.";
  if (e.code === "42501") return "Seu perfil não tem permissão para esta ação.";
  if (e.code === "23505") return "Esse registro já existe.";
  if (e.code === "23514") return "Algum valor está fora do permitido. Confira os campos.";
  return e.message || String(e);
}

// Executa uma consulta do supabase-js; repete até 2 vezes, com espera crescente, só quando a falha é de rede
export async function q(fazer) {
  let ultimo;
  for (let n = 0; n < 3; n++) {
    const { data, error, count } = await fazer();
    if (!error) return count != null && data == null ? count : data;
    ultimo = error;
    if (!ehRede(error)) break;
    await esperar(600 * (n + 1));
  }
  console.error("[cozinhas]", ultimo);
  const erro = new Error(mensagemErro(ultimo));
  erro.original = ultimo;
  throw erro;
}

export const rpc = (fn, args = {}) => q(() => sb.rpc(fn, args));
export const de = (tabela) => sb.from(tabela);

export async function funcao(rota, corpo = {}) {
  const { data: s } = await sb.auth.getSession();
  const r = await fetch(`${SUPA_URL}/functions/v1/cozinhas/${rota}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SUPA_ANON, Authorization: `Bearer ${s.session?.access_token}` },
    body: JSON.stringify(corpo),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || "A operação não foi concluída.");
  return j;
}

export function emailDoLogin(login) {
  const l = login.trim().toLowerCase();
  return l.includes("@") ? l : `${l}@${DOMINIO_LOGIN}`;
}

export async function carregarContexto() {
  const { data } = await sb.auth.getUser();
  if (!data.user) return false;
  estado.usuario = data.user;
  const perfil = await q(() => de("perfis").select("*").eq("user_id", data.user.id).maybeSingle());
  if (!perfil || !perfil.ativo) return "sem_perfil";
  estado.perfil = perfil;
  const [produtos, config] = await Promise.all([
    q(() => de("produtos").select("*").order("ordem")),
    q(() => de("config").select("chave, valor, descricao")),
  ]);
  estado.produtos = produtos;
  estado.prod = Object.fromEntries(produtos.map((p) => [p.id, p]));
  estado.config = Object.fromEntries(config.map((c) => [c.chave, Number(c.valor)]));
  if (perfil.cozinha_id) estado.cozinha = await q(() => de("cozinhas").select("*").eq("id", perfil.cozinha_id).single());
  if (perfil.fornecedor_id) estado.fornecedor = await q(() => de("fornecedores").select("*").eq("id", perfil.fornecedor_id).single());
  return true;
}

export const papel = () => estado.perfil?.papel;
export const ehGestor = () => ["admin", "coordenacao"].includes(papel());
export const ehGestao = () => ["admin", "coordenacao", "regional"].includes(papel());
export const ehCozinha = () => papel() === "cozinha";
export const ehFornecedor = () => papel() === "fornecedor";
