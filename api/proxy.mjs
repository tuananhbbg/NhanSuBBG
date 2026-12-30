// Vercel function: same-origin API proxy to the persistent BBG Node.js backend.
// Configure BBG_API_ORIGIN and BBG_PROXY_SECRET in Vercel Project Environment Variables.
const PASS_REQUEST = ["accept", "content-type", "cookie", "origin"];
const PASS_RESPONSE = [
  "cache-control",
  "content-type",
  "content-security-policy",
  "referrer-policy",
  "strict-transport-security",
  "x-content-type-options",
];

export default async function handler(req, res) {
  const backend = process.env.BBG_API_ORIGIN;
  const secret = process.env.BBG_PROXY_SECRET;

  if (!backend || !secret) {
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify({
      ok: false,
      message: "BBG chưa kết nối Backend. Cần cấu hình VPS và biến BBG_API_ORIGIN trên Vercel.",
    }));
    return;
  }

  let base;
  try {
    base = new URL(backend);
    if (base.protocol !== "https:" || base.username || base.password) {
      throw new Error("BBG_API_ORIGIN phải là URL HTTPS hợp lệ.");
    }
  } catch {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ ok: false, message: "Cấu hình BBG_API_ORIGIN không hợp lệ." }));
    return;
  }

  const incoming = new URL(req.url, "https://vercel.invalid");
  const apiPath = incoming.searchParams.get("path") || "";
  if (!/^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/i.test(apiPath)) {
    res.statusCode = 400;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ ok: false, message: "Đường dẫn API không hợp lệ." }));
    return;
  }

  const target = new URL(base);
  target.pathname = `/api/${apiPath}`;
  target.search = incoming.searchParams.toString();
  target.searchParams.delete("path");

  const headers = new Headers();
  for (const key of PASS_REQUEST) {
    const value = req.headers[key];
    if (typeof value === "string") headers.set(key, value);
  }

  const clientHost = String(req.headers["x-forwarded-host"] || req.headers.host || "");
  const clientProto = String(req.headers["x-forwarded-proto"] || "https");
  const clientIp = String(req.headers["x-forwarded-for"] || req.headers["x-real-ip"] || "");
  headers.set("x-bbg-trusted-proxy", secret);
  headers.set("x-forwarded-host", clientHost);
  headers.set("x-forwarded-proto", clientProto);
  if (clientIp) headers.set("x-forwarded-for", clientIp);

  try {
    let body;
    if (req.method !== "GET" && req.method !== "HEAD") {
      if (Buffer.isBuffer(req.body) || typeof req.body === "string") {
        body = req.body;
      } else if (req.body !== undefined) {
        body = JSON.stringify(req.body);
      } else {
        const chunks = [];
        for await (const chunk of req) chunks.push(Buffer.from(chunk));
        body = Buffer.concat(chunks);
      }
    }

    const upstream = await fetch(target, {
      method: req.method,
      headers,
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(28000),
    });

    res.statusCode = upstream.status;
    for (const key of PASS_RESPONSE) {
      const value = upstream.headers.get(key);
      if (value) res.setHeader(key, value);
    }
    const cookies = upstream.headers.getSetCookie?.() ?? [];
    if (cookies.length) res.setHeader("Set-Cookie", cookies);
    res.setHeader("Cache-Control", "no-store");

    const bytes = Buffer.from(await upstream.arrayBuffer());
    res.end(bytes);
  } catch {
    res.statusCode = 502;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify({ ok: false, message: "Không kết nối được Backend BBG trên VPS." }));
  }
}

export const config = { api: { bodyParser: { sizeLimit: "1mb" } } };
