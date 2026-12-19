// Netlify adapter for the existing Vercel-style API handlers.
// Keeps business logic in /api unchanged and maps /api/* to this function.
const routes = {
  "auth/login": () => import("../../api/auth/login.js"),
  "auth/logout": () => import("../../api/auth/logout.js"),
  "auth/set-pin": () => import("../../api/auth/set-pin.js"),
  "auth/register": () => import("../../api/auth/register.js"),
  "auth/device-check": () => import("../../api/auth/device-check.js"),
  "social/friends": () => import("../../api/social/friends.js"),
  "social/blocks": () => import("../../api/social/blocks.js"),
  "social/profile": () => import("../../api/social/profile.js"),
  "moderation/report": () => import("../../api/moderation/report.js"),
  "support/messages": () => import("../../api/support/messages.js"),
  "chat/conversations": () => import("../../api/chat/conversations.js"),
  "chat/create": () => import("../../api/chat/create.js"),
  "chat/search": () => import("../../api/chat/search.js"),
  "chat/messages": () => import("../../api/chat/messages.js")
};

export default async (event) => {
  // Netlify may invoke functions with either the legacy Lambda event
  // or the newer Request-based event shape. Never assume event.path exists.
  const requestObject = event?.request;
  const rawUrl = event?.rawUrl || event?.url || requestObject?.url || "https://localhost/";
  let pathname = event?.path || requestObject?.url && new URL(requestObject.url).pathname;
  if (!pathname) pathname = new URL(rawUrl).pathname;
  const prefix = "/.netlify/functions/api/";
  let route = pathname.startsWith(prefix)
    ? pathname.slice(prefix.length)
    : pathname.replace(/^\/api\/?/, "");
  route = route.replace(/\/$/, "");
  const load = routes[route];
  if (!load) return reply(404, { error: "مسار API غير موجود." });

  let body = {};
  try {
    let raw = event?.body;
    if (requestObject && typeof requestObject.text === "function") raw = await requestObject.text();
    if (raw) {
      if (event?.isBase64Encoded) raw = Buffer.from(raw, "base64").toString("utf8");
      body = JSON.parse(raw);
    }
  } catch {
    return reply(400, { error: "صيغة الطلب غير صالحة." });
  }

  const url = new URL(rawUrl);
  const query = Object.fromEntries(url.searchParams.entries());
  const headerSource = requestObject?.headers || event?.headers || {};
  const headers = typeof headerSource.entries === "function"
    ? Object.fromEntries([...headerSource.entries()].map(([k,v]) => [k.toLowerCase(), v]))
    : Object.fromEntries(Object.entries(headerSource).map(([k,v]) => [k.toLowerCase(), v]));
  const req = { method: event?.httpMethod || event?.method || requestObject?.method || "GET", headers, body, query, url: url.pathname + url.search };
  let statusCode = 200;
  const responseHeaders = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
  let responseBody = "";
  const res = {
    status(code) { statusCode = code; return this; },
    setHeader(name, value) { responseHeaders[String(name).toLowerCase()] = value; return this; },
    end(value = "") { responseBody = value == null ? "" : String(value); return this; }
  };

  try {
    const mod = await load();
    await mod.default(req, res);
    return { statusCode, headers: responseHeaders, body: responseBody || JSON.stringify({ error: "لم يُرجع الخادم استجابة." }) };
  } catch (error) {
    console.error("Netlify API adapter:", route, error);
    return reply(500, { error: "حدث خطأ داخلي في الخادم." });
  }
};

function reply(statusCode, data) {
  return { statusCode, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }, body: JSON.stringify(data) };
}
