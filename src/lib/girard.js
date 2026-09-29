// Shared helpers for the 29 September 2026 round of staff suggestions:
// the workspace chosen on the role screen, the tenant's property link, the
// announcements feed, Ask Ada, and the app icon badge.
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { supabase } from "./supabase";

export const SITE = "https://www.girardpropertylimited.com";
export const WS_KEY = "girard_workspace";
export const LINK_KEY = "girard_pending_link";
export const SEEN_KEY = "girard_msgs_seen";

/* The 4 cards from the staff document. Agent shares the landlord tools in the
   app (listings, enquiries, earnings) because that is what an agent does here. */
export const ROLES = [
  { key: "Landlord", title: "Owner / Landlord", blurb: "List and manage rentals, collect rent and track income.", icon: "home", meta: "owner" },
  { key: "Tenant", title: "Tenant", blurb: "Find a home, apply, pay rent and request repairs.", icon: "key", meta: "tenant" },
  { key: "Agent", title: "Agent", blurb: "Run instructions, applications and offers in one pipeline.", icon: "people", meta: "agent" },
  { key: "Investor", title: "Subscriber", blurb: "Track what you have committed to, with progress reports and updates.", icon: "briefcase", meta: "investor" },
];

export async function wsGet() { try { return (await AsyncStorage.getItem(WS_KEY)) || null; } catch (e) { return null; } }
export async function wsSet(w) { try { if (w) await AsyncStorage.setItem(WS_KEY, w); } catch (e) {} }

/* A property is occupied when a tenant lives there: the listing's own
   availability flag, or a lease signed on the platform. Same rule as the site. */
export function rowToProp(r) { return { ...(r.data || {}), id: r.id, ownerEmail: r.owner_email || "", status: r.status }; }
export function availabilityOf(p) {
  if (p.availability) return p.availability;
  if (p.status === "Leased" || p.status === "Awaiting signatures") return "Occupied";
  if (p.condition === "Under construction") return "In development";
  return "Available";
}
export async function occupiedListings() {
  try {
    const { data } = await supabase.from("properties").select("id,status,owner_email,data").neq("status", "Deleted");
    return (data || []).map(rowToProp).filter(p => availabilityOf(p) === "Occupied").sort((a, b) => String(a.title || "").localeCompare(String(b.title || "")));
  } catch (e) { return []; }
}
export async function propertyById(id) {
  if (!id) return null;
  try { const { data } = await supabase.from("properties").select("id,status,owner_email,data").eq("id", id).maybeSingle(); return data ? rowToProp(data) : null; } catch (e) { return null; }
}

/* Tenant links: the tenant's pick is Pending until a staff member confirms
   it in the admin portal (Tenant links). */
export async function tenantLinkRequest(email, propertyId) {
  if (!email || !propertyId) return null;
  const row = { id: "TL-" + Date.now(), tenant_email: String(email).toLowerCase().trim(), property_id: propertyId, status: "Pending" };
  try { const { error } = await supabase.from("tenant_links").insert([row]); if (error) return null; } catch (e) { return null; }
  try { await supabase.from("notifications").insert([{ id: "NT-" + Date.now(), title: "Tenant link to confirm", body: row.tenant_email + " · " + propertyId, kind: "info", audience: "admin" }]); } catch (e) {}
  return row;
}
export async function tenantLinkMine(email) {
  if (!email) return null;
  try { const { data } = await supabase.from("tenant_links").select("*").eq("tenant_email", String(email).toLowerCase().trim()).order("requested_at", { ascending: false }).limit(1); return (data && data[0]) || null; } catch (e) { return null; }
}
export async function linkStash(propertyId) { try { if (propertyId) await AsyncStorage.setItem(LINK_KEY, propertyId); } catch (e) {} }
// After any successful sign-in: send the property picked at sign-up if the
// account had no session then (Girard requires email confirmation first).
export async function tenantLinkFlush(email) {
  let pid = null; try { pid = await AsyncStorage.getItem(LINK_KEY); } catch (e) {}
  if (!pid || !email) return;
  const mine = await tenantLinkMine(email);
  if (!mine || mine.property_id !== pid) await tenantLinkRequest(email, pid);
  try { await AsyncStorage.removeItem(LINK_KEY); } catch (e) {}
}

/* Announcements: only rows that are live right now come back to the app. */
export async function annFetch() {
  try { const { data } = await supabase.from("announcements").select("*").order("publish_at", { ascending: false }).limit(20); const now = Date.now(); return (data || []).filter(a => new Date(a.publish_at).getTime() <= now && (!a.expire_at || new Date(a.expire_at).getTime() > now)); } catch (e) { return []; }
}

/* Ask Ada goes through the website's AI route, so the key never ships in the app. */
export async function askAda(prompt, system) {
  try {
    const r = await fetch(SITE + "/api/anthropic", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt, system, max_tokens: 320 }) });
    if (!r.ok) throw new Error("proxy");
    const d = await r.json(); const text = String(d.text || d.content || "").trim();
    if (!text) throw new Error("empty");
    return { ok: true, text };
  } catch (e) { return { ok: false, text: "" }; }
}
export async function escalate({ email, name, property, transcript }) {
  try { await fetch(SITE + "/api/escalate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, name, property, transcript }) }); } catch (e) {}
}

/* App icon badge: unread messages from Girard since the tenant last opened
   the Ask Ada tab, plus unread notifications. iOS shows it only after the
   notification permission is granted (asked at first sign-in). */
export async function refreshBadge(email) {
  try {
    if (!email) { await Notifications.setBadgeCountAsync(0); return 0; }
    let seen = null; try { seen = await AsyncStorage.getItem(SEEN_KEY); } catch (e) {}
    let q = supabase.from("messages").select("id,created_at").eq("tenant", email).eq("sender", "girard");
    if (seen) q = q.gt("created_at", seen);
    const { data } = await q;
    const n = (data || []).length;
    await Notifications.setBadgeCountAsync(n);
    return n;
  } catch (e) { return 0; }
}
export async function markMessagesSeen() {
  try { await AsyncStorage.setItem(SEEN_KEY, new Date().toISOString()); await Notifications.setBadgeCountAsync(0); } catch (e) {}
}
