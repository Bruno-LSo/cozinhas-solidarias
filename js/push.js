// Inscrição do aparelho para receber notificações push (Web Push com VAPID).
import { de, q, estado, funcao } from "./api.js";
import { VAPID_PUBLICA } from "./config.js";

export const pushSuportado = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function chaveBytes(b64) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const bruto = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bruto, (c) => c.charCodeAt(0));
}

export async function situacaoPush() {
  if (!pushSuportado()) return "sem_suporte";
  if (Notification.permission === "denied") return "bloqueado";
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? "ativo" : "inativo";
}

export async function ativarPush() {
  if (!pushSuportado()) throw new Error("Este navegador não recebe notificações. No iPhone, adicione o sistema à tela de início primeiro.");
  const permissao = await Notification.requestPermission();
  if (permissao !== "granted") throw new Error("A permissão de notificação foi negada. Libere nas configurações do navegador.");
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveBytes(VAPID_PUBLICA) }));
  const j = sub.toJSON();
  await q(() => de("push_inscricoes").upsert({ user_id: estado.usuario.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth,
    user_agent: navigator.userAgent.slice(0, 200) }, { onConflict: "endpoint" }));
  return funcao("teste");
}

export async function desativarPush() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await q(() => de("push_inscricoes").delete().eq("endpoint", sub.endpoint));
    await sub.unsubscribe();
  }
}

export async function registrarSW() {
  if (!("serviceWorker" in navigator)) return;
  try { await navigator.serviceWorker.register("./sw.js", { scope: "./" }); } catch (e) { console.warn("[cozinhas] service worker", e); }
}

// Mantém o vínculo da inscrição com o usuário atual depois de trocar de login no mesmo aparelho
export async function revincularPush() {
  if (!pushSuportado() || Notification.permission !== "granted") return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  const j = sub.toJSON();
  await de("push_inscricoes").upsert({ user_id: estado.usuario.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth },
    { onConflict: "endpoint" });
}
