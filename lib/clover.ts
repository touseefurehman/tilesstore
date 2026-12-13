import "server-only";
import { recordSale } from "./activity";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { getStore } from "./store";
import type { CardPayment } from "./types";

/**
 * Clover REST Pay Display over the cloud: this server asks the card machine to take a payment.
 *
 * The rules that keep money safe:
 *  - The payment is saved in our database, with its own id, BEFORE the machine is asked. That id is sent to Clover as
 *    externalPaymentId and Idempotency-Key, so the same request can never charge twice.
 *  - A sale is recorded only when Clover itself says SUCCESS for the full amount.
 *  - If we don't get a clear answer, the payment is "unknown". It is never treated as paid or unpaid until Clover
 *    (or a person looking at the machine) says so.
 */
const env = () => {
  const live = process.env.CLOVER_ENV !== "sandbox";
  return {
    appId: process.env.CLOVER_APP_ID ?? "", secret: process.env.CLOVER_APP_SECRET ?? "", merchant: process.env.CLOVER_MERCHANT_ID ?? "",
    posId: process.env.CLOVER_POS_ID || "TileTrack", live,
    web: process.env.CLOVER_WEB_URL || (live ? "https://www.clover.com" : "https://sandbox.dev.clover.com"),
    api: process.env.CLOVER_API_URL || (live ? "https://api.clover.com" : "https://apisandbox.dev.clover.com"),
  };
};

export class CloverError extends Error {}

/* ------------------------------ connection ------------------------------ */
type Token = { access: string; accessExp: number; refresh: string };
const KEY = "clover-token";
const cipherKey = () => createHash("sha256").update(`clover:${process.env.AUTH_SECRET}`).digest();

async function saveToken(t: Token | null) {
  if (!t) return getStore().kvSet(KEY, null);
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", cipherKey(), iv);
  const data = Buffer.concat([c.update(JSON.stringify(t)), c.final()]);
  await getStore().kvSet(KEY, Buffer.concat([iv, c.getAuthTag(), data]).toString("base64"));
}
async function loadToken(): Promise<Token | null> {
  const v = await getStore().kvGet(KEY);
  if (!v) return null;
  try {
    const b = Buffer.from(v, "base64"), d = createDecipheriv("aes-256-gcm", cipherKey(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString());
  } catch { return null; } // AUTH_SECRET changed: connect again
}

const json = (url: string, body: unknown) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(20_000) });
type TokenReply = { access_token?: string; access_token_expiration?: number; refresh_token?: string };
const toToken = (r: TokenReply): Token => {
  if (!r.access_token || !r.refresh_token) throw new CloverError("Clover did not return a token.");
  return { access: r.access_token, accessExp: r.access_token_expiration ?? 0, refresh: r.refresh_token };
};

export const cloverConfigured = () => { const e = env(); return Boolean(e.appId && e.secret && e.merchant); };
export const authorizeUrl = (redirectUri: string) => `${env().web}/oauth/v2/authorize?${new URLSearchParams({ client_id: env().appId, redirect_uri: redirectUri })}`;

/** Finishes connecting. Refuses any Clover account except CLOVER_MERCHANT_ID, so payments can't be pointed at someone else's. */
export async function connect(code: string) {
  const e = env();
  const r = await json(`${e.api}/oauth/v2/token`, { client_id: e.appId, client_secret: e.secret, code });
  if (!r.ok) throw new CloverError(`Clover refused the connection (${r.status}).`);
  const t = toToken(await r.json());
  const m = await fetch(`${e.api}/v3/merchants/${encodeURIComponent(e.merchant)}`, { headers: { Authorization: `Bearer ${t.access}` }, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  if (!m.ok || (await m.json()).id !== e.merchant) throw new CloverError("That Clover account is not this store's merchant account.");
  await saveToken(t);
}
export const disconnect = () => saveToken(null);

/** A refresh token works only once, so just one server at a time may use it. */
async function accessToken(force?: string): Promise<string> {
  const store = getStore();
  for (let i = 0; i < 15; i++) {
    const t = await loadToken();
    if (!t) throw new CloverError("The card machine isn't connected. Connect it in Settings.");
    if (t.access !== force && t.accessExp * 1000 > Date.now() + 5 * 60_000) return t.access;
    if (!(await store.lock("clover-refresh", 30))) { await new Promise((r) => setTimeout(r, 1000)); continue; }
    try {
      const now = await loadToken(); // another server may have refreshed it just before we got the lock
      if (now && now.refresh !== t.refresh) continue;
      const r = await json(`${env().api}/oauth/v2/refresh`, { client_id: env().appId, refresh_token: t.refresh });
      if (!r.ok) throw new CloverError("The Clover connection has expired. Connect it again in Settings.");
      const next = toToken(await r.json());
      await saveToken(next);
      return next.access;
    } finally { await store.unlock("clover-refresh"); }
  }
  throw new CloverError("Could not reach Clover. Try again.");
}

export async function cloverStatus() {
  const [token, s] = await Promise.all([loadToken(), getStore().getSettings()]);
  const connected = Boolean(cloverConfigured() && token);
  return { configured: cloverConfigured(), connected, device: s.cloverDevice, ready: connected && Boolean(s.cloverDevice), live: env().live };
}

async function call(method: "GET" | "POST", path: string, opts: { body?: unknown; key?: string; seconds?: number } = {}): Promise<Response> {
  const { cloverDevice } = await getStore().getSettings();
  if (!cloverDevice) throw new CloverError("Enter the card machine's serial number in Settings.");
  const seconds = opts.seconds ?? 30;
  const send = (token: string) => fetch(`${env().api}/connect${path}`, {
    method, cache: "no-store", signal: AbortSignal.timeout((seconds + 20) * 1000),
    headers: {
      Authorization: `Bearer ${token}`, Accept: "application/json", "Content-Type": "application/json", "User-Agent": "TileTrack/1.0 POS",
      "X-Clover-Device-Id": cloverDevice, "X-POS-Id": env().posId, "X-Clover-Timeout": String(seconds), ...(opts.key ? { "Idempotency-Key": opts.key } : {}),
    },
    body: method === "POST" ? JSON.stringify(opts.body ?? {}) : undefined,
  });
  const token = await accessToken();
  const r = await send(token);
  return r.status === 401 ? send(await accessToken(token)) : r; // 401 = not processed, safe to repeat
}

/** Throws a readable error unless the machine answers. */
export async function pingMachine() {
  let r: Response;
  try { r = await call("POST", "/v1/device/ping"); } catch (e) { if (e instanceof CloverError) throw e; throw new CloverError("Could not reach Clover. Check the internet connection."); }
  if (r.status === 503) throw new CloverError("The card machine is busy. Finish or cancel what is on its screen.");
  if (r.status === 401) throw new CloverError("Clover rejected the connection. Connect it again in Settings.");
  const body = await r.json().catch(() => null);
  if (r.status !== 200 || body?.connected !== true) throw new CloverError("The card machine isn't answering. Check it is on, online, and showing Cloud Pay Display.");
}

/* ------------------------------ payments ------------------------------ */
type Payment = { id?: string; externalPaymentId?: string; amount?: number; result?: string; offline?: boolean; cardTransaction?: { cardType?: string; last4?: string; authCode?: string } };
export type CardResult = { status: "done" | "failed" | "unknown"; saleId?: number; note?: string };

const UNSURE = "We don't know yet whether the card was charged. Look at the machine, then press Check again.";

/** Everything the app does with a Clover payment once Clover has told us about it. */
async function settle(c: CardPayment, p: Payment | undefined): Promise<CardResult> {
  const store = getStore();
  if (!p || p.externalPaymentId !== c.id) return unsure(c);
  if (p.result === "FAIL" || p.result === "VOIDED") return failed(c, "The card was declined. Nothing was charged.");
  if (p.result !== "SUCCESS" || !p.id) return unsure(c);
  if (p.amount !== c.amountCents || p.offline) {
    // part-payment (e.g. a gift card with too little on it) or not really approved yet: give it back
    const r = await call("POST", `/v1/payments/${encodeURIComponent(p.id)}/void`, { body: { voidReason: "REJECT_PARTIAL_AUTH" }, key: `v${c.id.slice(1)}`, seconds: 60 }).catch(() => null);
    const v = r?.status === 200 ? await r.json().catch(() => null) : null;
    if (v?.voidStatus) return failed(c, "The card could not cover the full amount, so the payment was cancelled. Use another card.");
    return unsure(c, `The machine took $${((p.amount ?? 0) / 100).toFixed(2)} instead of the full amount and it could not be cancelled. Cancel payment ${p.id} on the machine.`);
  }
  const t = p.cardTransaction;
  const ref = [[t?.cardType, t?.last4].filter(Boolean).join(" "), t?.authCode && `Auth ${t.authCode}`, p.id].filter(Boolean).join(" · ");
  await store.setCard(c.id, "approved", { cloverId: p.id });
  try {
    const sale = await store.createSale({ ...c.input, paymentMethod: "card", paymentRef: ref }, { id: c.id, priced: c.priced });
    await store.setCard(c.id, "done", { saleId: sale.id });
    await recordSale(sale);
    return { status: "done", saleId: sale.id };
  } catch (e) {
    console.error("card approved but sale not saved", c.id, e);
    return { status: "unknown", note: "The card WAS charged but the sale isn't saved yet. Press Check again. Do not charge the card twice." };
  }
}
async function failed(c: CardPayment, note: string): Promise<CardResult> {
  await getStore().setCard(c.id, "failed", { note });
  return { status: "failed", note };
}
async function unsure(c: CardPayment, note = UNSURE): Promise<CardResult> {
  await getStore().setCard(c.id, "unknown", { note });
  return { status: "unknown", note };
}
async function current(id: string): Promise<CardPayment> {
  const c = await getStore().getCard(id);
  if (!c) throw new CloverError("Payment not found.");
  return c;
}
const finished = (c: CardPayment): CardResult | null => (c.status === "done" ? { status: "done", saleId: c.saleId } : c.status === "failed" ? { status: "failed", note: c.note } : null);

/** Asks the machine for the money and waits for the customer. */
export async function pay(id: string): Promise<CardResult> {
  const c = await current(id);
  if (!(await getStore().claimCard(id))) return finished(c) ?? { status: "unknown", note: UNSURE };
  try { await pingMachine(); await accessToken(); } catch (e) { return failed(c, e instanceof CloverError ? e.message : "Could not reach Clover."); }
  let r: Response;
  try {
    r = await call("POST", "/v1/payments", { body: { amount: c.amountCents, externalPaymentId: c.id, final: true, capture: true }, key: c.id, seconds: 120 });
  } catch (e) { console.error("clover pay", e); return check(id); }
  if (r.status === 200) return settle(c, (await r.json().catch(() => null))?.payment);
  if (r.status === 209) return failed(c, "Cancelled on the machine. Nothing was charged.");
  if (r.status === 503) return failed(c, "The card machine is busy. Finish or cancel what is on its screen, then try again.");
  if ([400, 401, 403, 415, 429, 501].includes(r.status)) { console.error("clover pay", r.status, await r.text().catch(() => "")); return failed(c, `The card machine refused the request (${r.status}). Nothing was charged.`); }
  return check(id); // 500, 504 and anything else: the machine may or may not have charged the card
}

/** Asks Clover what happened to a payment. */
export async function check(id: string): Promise<CardResult> {
  const c = await current(id), end = finished(c);
  if (end) return end;
  try {
    const r = await call("GET", `/v1/payments/external/${c.id}`, { seconds: 30 });
    if (r.status === 200) return await settle(c, (await r.json().catch(() => null))?.payment);
    if (r.status === 404) return unsure(c, "Clover has no record of this payment yet. If the machine shows it wasn't approved, press Not charged.");
  } catch (e) { console.error("clover check", e); }
  return c.status === "approved" ? { status: "unknown", note: UNSURE } : unsure(c);
}

/** Asks the machine to stop. The answer arrives through pay(). */
export async function cancel(id: string) {
  await current(id);
  await call("POST", "/v1/device/cancel");
}

/** The cashier says the card was not charged. Clover gets the last word. */
export async function dismiss(id: string): Promise<CardResult> {
  const r = await check(id);
  if (r.status !== "unknown") return r;
  const c = await current(id);
  if (c.status === "approved") return r;
  return failed(c, "Marked as not charged.");
}
