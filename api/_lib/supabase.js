import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = process.env.SUPABASE_ANON_KEY;

if (!url || !serviceKey || !anonKey) {
  throw new Error("Server environment is incomplete.");
}

export const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false }
});

export const publicClient = createClient(url, anonKey, {
  auth: { autoRefreshToken: false, persistSession: false }
});

export function json(res, status, body) {
  res.status(status).setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  return res.end(JSON.stringify(body));
}

export function getDevice(req) {
  const value = req.headers["x-device-id"];
  return typeof value === "string" && value.length >= 20 && value.length <= 200 ? value : null;
}

export function cleanUsername(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function validUsername(value) {
  return /^[a-z0-9_]{3,20}$/.test(value);
}

export function syntheticEmail(username) {
  return `${username}@users.nasser-social.invalid`;
}

export async function sha256(value) {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join("");
}
