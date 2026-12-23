// Football Dice push notifications (Supabase Edge Function named "notify").
// Paste this whole file into the function editor and deploy. No secrets to set: the signing keys
// are made the first time it runs and kept in the private "vapid" table.
//
// GET  -> { publicKey } for the app to subscribe a device.
// POST { game_id, kind } with the player's sign-in token -> notifies the other player in that game.
//      kind: "turn" | "challenge" | "accepted" | "declined" | "final" | "plan"

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const APP = "https://thegabster00.github.io/football-dice/";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

// ---------- database (REST, as the server) ----------
async function db(path: string, init: RequestInit = {}) {
  const r = await fetch(`${URL_}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers || {}) },
  });
  if (!r.ok) throw new Error(`db ${path}: ${r.status} ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

// ---------- base64url ----------
const b64u = (b: ArrayBuffer | Uint8Array) => {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = "";
  for (const x of u) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const unb64u = (s: string) => {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
const cat = (...a: Uint8Array[]) => {
  const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0));
  let i = 0;
  for (const x of a) { o.set(x, i); i += x.length; }
  return o;
};
const te = new TextEncoder();

// ---------- signing keys (VAPID) ----------
let keys: { pub: string; priv: CryptoKey } | null = null;
async function vapid() {
  if (keys) return keys;
  const rows = await db("vapid?id=eq.1&select=*");
  let pub: string, jwk: JsonWebKey;
  if (rows.length) { pub = rows[0].public_key; jwk = rows[0].private_jwk; }
  else {
    const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    pub = b64u(await crypto.subtle.exportKey("raw", k.publicKey));
    jwk = await crypto.subtle.exportKey("jwk", k.privateKey);
    await db("vapid", { method: "POST", body: JSON.stringify({ id: 1, public_key: pub, private_jwk: jwk }), headers: { Prefer: "resolution=ignore-duplicates" } });
    const again = await db("vapid?id=eq.1&select=*"); // another request may have made them first
    pub = again[0].public_key; jwk = again[0].private_jwk;
  }
  const priv = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  return (keys = { pub, priv });
}
async function vapidHeader(endpoint: string) {
  const { pub, priv } = await vapid();
  const aud = new URL(endpoint).origin;
  const head = b64u(te.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(te.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: APP })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, priv, te.encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${pub}`;
}

// ---------- message encryption (RFC 8291, aes128gcm) ----------
async function hmac(key: Uint8Array, data: Uint8Array) {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}
export async function encrypt(p256dh: string, auth: string, payload: Uint8Array, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const ua = unb64u(p256dh), secret = unb64u(auth);
  const as = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, as.privateKey, 256));
  const prkKey = await hmac(secret, shared);
  const ikm = await hmac(prkKey, cat(te.encode("WebPush: info\0"), ua, asPub, new Uint8Array([1])));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(te.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(te.encode("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(payload, new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // record size 4096
  return cat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}

async function push(sub: { endpoint: string; keys: { p256dh: string; auth: string } }, msg: unknown) {
  const body = await encrypt(sub.keys.p256dh, sub.keys.auth, te.encode(JSON.stringify(msg)));
  return fetch(sub.endpoint, {
    method: "POST",
    headers: { Authorization: await vapidHeader(sub.endpoint), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "high" },
    body,
  });
}

// ---------- what to say ----------
function words(kind: string, me: string, g: any) {
  const s = g.state, sc = s && s.score ? ` (${s.score[0]}–${s.score[1]})` : "";
  // The app writes a one-line summary of the possession that just ended, e.g. "Gabe: 79-yd TD drive, extra point good (Gabe 14–7 Luke)".
  const note = s && typeof s.note === "string" ? s.note.slice(0, 160) : "";
  switch (kind) {
    case "challenge": return [`${me} challenged you`, "Tap to accept or decline."];
    case "accepted": return [`${me} accepted your challenge`, "Game on!"];
    case "declined": return [`${me} declined your challenge`, ""];
    case "final": return ["Final whistle", note || `${me} finished the game${sc}.`];
    case "plan": return [`${me} updated their game plan`, ""];
    default: return ["Your ball", note ? `${note}. You're up!` : `${me} finished their turn${sc}. You're up!`];
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    if (req.method === "GET") return json({ publicKey: (await vapid()).pub });
    // Who is asking: check their sign-in token with the auth server.
    const auth = req.headers.get("Authorization") || "";
    const u = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: SERVICE, Authorization: auth } });
    if (!u.ok) return json({ error: "sign in first" }, 401);
    const user = await u.json();
    const { game_id, kind = "turn" } = await req.json();
    const g = (await db(`games?id=eq.${encodeURIComponent(game_id)}&select=*`))[0];
    if (!g || ![g.p0, g.p1].includes(user.id)) return json({ error: "not your game" }, 403);
    const to = g.p0 === user.id ? g.p1 : g.p0;
    const me = (await db(`profiles?id=eq.${user.id}&select=display`))[0]?.display || "Your opponent";
    const [title, body] = words(kind, me, g);
    const subs = await db(`push_subs?user_id=eq.${to}&select=id,sub`);
    let sent = 0;
    for (const s of subs) {
      const r = await push(s.sub, { title, body, url: `${APP}?online=1&game=${g.id}`, tag: `game-${g.id}` });
      if (r.ok) sent++;
      else if (r.status === 404 || r.status === 410) await db(`push_subs?id=eq.${s.id}`, { method: "DELETE" });
    }
    return json({ sent, devices: subs.length });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
