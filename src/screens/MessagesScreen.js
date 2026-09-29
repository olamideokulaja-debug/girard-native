// Ask Ada. Ada (the Girard assistant) answers first, from the tenant's own
// facts; "Talk to a person" hands the whole conversation to the Girard team
// (admin inbox, email to the office, push to staff phones) and the thread
// continues with a human in the same "messages" table the website uses:
// { id, tenant (email = thread key), sender ("tenant"|"girard"), body, created_at }.
import React, { useEffect, useState, useRef, useCallback } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet, FlatList, KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { supabase } from "../lib/supabase";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../theme";
import { askAda, escalate, tenantLinkMine, propertyById, markMessagesSeen } from "../lib/girard";

const AI = "Ada";

export default function MessagesScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState("");
  const [mode, setMode] = useState("ada");       // "ada" | "team"
  const [ada, setAda] = useState([]);            // this session's chat with Ada
  const [busy, setBusy] = useState(false);
  const [handing, setHanding] = useState(false);
  const [facts, setFacts] = useState("");
  const listRef = useRef(null);
  const adaRef = useRef(null);

  const load = useCallback(async (em) => {
    const e = em || email;
    if (!e) return;
    const { data } = await supabase.from("messages").select("*").eq("tenant", e).order("created_at", { ascending: true });
    if (data) setMsgs(data);
  }, [email]);

  useEffect(() => {
    let channel;
    supabase.auth.getUser().then(async ({ data }) => {
      const u = data && data.user;
      const e = (u && u.email) || "";
      const meta = (u && u.user_metadata) || {};
      setEmail(e); setName(meta.full_name || meta.name || (e ? e.split("@")[0] : "there")); load(e);
      // Facts Ada may use. Nothing else: she must not invent amounts or dates.
      try {
        const link = await tenantLinkMine(e);
        const home = link ? await propertyById(link.property_id) : null;
        setFacts("Tenant: " + (meta.full_name || e) + ". Home: " + (home ? (home.title || home.id) + (home.area ? ", " + home.area : "") + (link.status === "Confirmed" ? " (confirmed)" : " (link awaiting Girard confirmation)") : "no property linked yet") + ". Annual rent: " + (home && home.rent && link.status === "Confirmed" ? "₦" + Number(home.rent).toLocaleString() : "not set") + ".");
      } catch (x) { setFacts("Tenant: " + (meta.full_name || e) + "."); }
      channel = supabase.channel("msgs-" + e)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: "tenant=eq." + e }, (payload) => {
          setMsgs(prev => prev.some(m => m.id === payload.new.id) ? prev : [...prev, payload.new]);
          if (payload.new.sender !== "tenant") markMessagesSeen();
        }).subscribe();
    });
    return () => { if (channel) supabase.removeChannel(channel); };
  }, []);

  useEffect(() => { const un = navigation.addListener("focus", () => { load(); markMessagesSeen(); }); return un; }, [navigation, load]);

  const send = async () => {
    const body = text.trim();
    if (!body || !email) return;
    setText("");
    const row = { id: "MSG-" + Date.now(), tenant: email, sender: "tenant", body };
    setMsgs(prev => [...prev, { ...row, created_at: new Date().toISOString() }]);
    try { await supabase.from("messages").insert([row]); } catch (e) {}
    try { await supabase.from("notifications").insert([{ id: "NT-" + Date.now(), title: "New message from " + name, body: body.slice(0, 60), kind: "info", audience: "admin" }]); } catch (e) {}
  };

  const ask = async () => {
    const q = text.trim(); if (!q || busy) return;
    setText(""); setAda(a => [...a, { me: true, text: q }]); setBusy(true);
    const system = "You are " + AI + ", the assistant of Girard Property Limited, a Lagos property management company, talking to one of its tenants inside the Girard iPhone app. Use British English, be warm and brief (under 90 words), use figures. Only use the facts given; never invent amounts, dates or policies. Rent is paid on the Girard website (Pay rent, by card through Paystack or by bank transfer), repairs are reported on the website under Repairs, documents under Lease & documents; the app is for browsing, saved homes and messages. Office WhatsApp is +234 704 817 3866. If the question needs a human decision (rent disputes, refunds, complaints, legal matters, anything you cannot answer from the facts), say so plainly and tell them to tap “Talk to a person” so the Girard team takes over with the full conversation.";
    const history = ada.slice(-8).map(m => (m.me ? "Tenant: " : AI + ": ") + m.text).join("\n");
    const r = await askAda("Facts: " + facts + "\n\nConversation so far:\n" + history + "\nTenant: " + q + "\n\nReply as " + AI + ".", system);
    setAda(a => [...a, { me: false, text: r.ok ? r.text : "I cannot reach my brain right now. Tap “Talk to a person” and the Girard team will pick this up." }]);
    setBusy(false);
  };

  const handOver = async () => {
    if (handing || !email) return; setHanding(true);
    const first = name.split(" ")[0];
    const transcript = ada.length ? ada.map(m => (m.me ? first + ": " : AI + ": ") + m.text).join("\n") : "(no conversation with " + AI + " yet)";
    const body = "Handed over from Ask " + AI + ". Please take over.\n\n" + transcript;
    const row = { id: "MSG-" + Date.now(), tenant: email, sender: "tenant", body };
    setMsgs(prev => [...prev, { ...row, created_at: new Date().toISOString() }]);
    try { await supabase.from("messages").insert([row]); } catch (e) {}
    try { await supabase.from("notifications").insert([{ id: "NT-" + Date.now(), title: "Message handed over from " + AI + ": " + first, body: (ada.filter(m => m.me).slice(-1)[0] || { text: "Tenant asked for a person" }).text.slice(0, 80), kind: "info", audience: "admin" }]); } catch (e) {}
    await escalate({ email, name, property: (facts.match(/Home: ([^.(]+)/) || [])[1] || "", transcript });
    setMode("team"); setHanding(false);
  };

  const Bubble = ({ m }) => {
    const mine = m.sender === "tenant";
    return (
      <View style={[styles.row, { justifyContent: mine ? "flex-end" : "flex-start" }]}>
        <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
          {!mine ? <Text style={styles.who}>Girard</Text> : null}
          <Text style={[styles.body, mine && { color: "#fff" }]}>{m.body}</Text>
        </View>
      </View>
    );
  };

  const Chip = ({ k, label, icon }) => (
    <TouchableOpacity onPress={() => setMode(k)} style={[styles.chip, mode === k && styles.chipOn]}>
      <Ionicons name={icon} size={14} color={mode === k ? colors.deep : colors.gold} />
      <Text style={[styles.chipText, mode === k && { color: colors.deep }]}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.wrap}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.hTitle}>Ask {AI}</Text>
        <Text style={styles.hSub}>{mode === "ada" ? AI + " answers at once; the Girard team is one tap away" : "You are talking to the Girard team"}</Text>
        <View style={styles.chips}>
          <Chip k="ada" label={"Ask " + AI} icon="sparkles" />
          <Chip k="team" label={"Girard team" + (msgs.length ? " (" + msgs.length + ")" : "")} icon="chatbubble-ellipses" />
        </View>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={80}>
        {mode === "ada" ? (
          <>
            <ScrollView ref={adaRef} contentContainerStyle={{ padding: 14, paddingBottom: 20 }} onContentSizeChange={() => { if (adaRef.current && ada.length) adaRef.current.scrollToEnd({ animated: true }); }}>
              {ada.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Ionicons name="sparkles-outline" size={46} color={colors.gold} />
                  <Text style={styles.emptyTitle}>Hello {name.split(" ")[0]}, I am {AI}.</Text>
                  <Text style={styles.empty}>Ask about your rent, a repair, your documents or anything Girard. If I cannot sort it, the team takes over with our whole conversation.</Text>
                  <View style={styles.suggest}>{["When is my rent due?", "How do I report a repair?", "How do I pay by bank transfer?", "Where is my lease?"].map(x => <TouchableOpacity key={x} style={styles.suggestBtn} onPress={() => setText(x)}><Text style={styles.suggestText}>{x}</Text></TouchableOpacity>)}</View>
                </View>
              ) : ada.map((m, i) => (
                <View key={i} style={[styles.row, { justifyContent: m.me ? "flex-end" : "flex-start" }]}>
                  <View style={[styles.bubble, m.me ? styles.mine : styles.theirs]}>
                    {!m.me ? <Text style={styles.who}>{AI}</Text> : null}
                    <Text style={[styles.body, m.me && { color: "#fff" }]}>{m.text}</Text>
                  </View>
                </View>
              ))}
              {busy ? <Text style={{ color: colors.slate, fontSize: 13, marginLeft: 4 }}>{AI} is typing…</Text> : null}
            </ScrollView>
            <View style={styles.handRow}>
              <Text style={styles.handText}>Need a human? The team gets this whole conversation.</Text>
              <TouchableOpacity style={styles.handBtn} onPress={handOver} disabled={handing}><Ionicons name="person" size={14} color="#fff" /><Text style={styles.handBtnText}>{handing ? "Handing over…" : "Talk to a person"}</Text></TouchableOpacity>
            </View>
            <View style={[styles.inputBar, { paddingBottom: insets.bottom + 8 }]}>
              <TextInput style={styles.input} value={text} onChangeText={setText} placeholder={"Ask " + AI + " anything…"} placeholderTextColor={colors.slate} multiline onSubmitEditing={ask} />
              <TouchableOpacity style={styles.sendBtn} onPress={ask}><Text style={styles.sendText}>Ask</Text></TouchableOpacity>
            </View>
          </>
        ) : (
          <>
            <FlatList ref={listRef} data={msgs} keyExtractor={(m, i) => m.id || String(i)}
              renderItem={({ item }) => <Bubble m={item} />}
              contentContainerStyle={{ padding: 14, paddingBottom: 20 }}
              onContentSizeChange={() => { if (listRef.current && msgs.length) listRef.current.scrollToEnd({ animated: true }); }}
              ListEmptyComponent={<View style={styles.emptyBox}><Ionicons name="chatbubbles-outline" size={46} color={colors.slate} /><Text style={styles.emptyTitle}>No messages with the team yet</Text><Text style={styles.empty}>Write below, or ask {AI} first. We usually reply within a day.</Text></View>} />
            <View style={[styles.inputBar, { paddingBottom: insets.bottom + 8 }]}>
              <TextInput style={styles.input} value={text} onChangeText={setText} placeholder="Message the Girard team…" placeholderTextColor={colors.slate} multiline />
              <TouchableOpacity style={styles.sendBtn} onPress={send}><Text style={styles.sendText}>Send</Text></TouchableOpacity>
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.deep },
  header: { paddingHorizontal: 18, paddingBottom: 12, backgroundColor: colors.ink },
  hTitle: { color: "#fff", fontSize: 19, fontWeight: "800" },
  hSub: { color: colors.slate, fontSize: 12.5, marginTop: 2 },
  chips: { flexDirection: "row", gap: 8, marginTop: 10 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: "#22405E", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  chipText: { color: "#E7EEF5", fontSize: 13, fontWeight: "700" },
  row: { flexDirection: "row", marginBottom: 10 },
  bubble: { maxWidth: "82%", borderRadius: 14, paddingHorizontal: 13, paddingVertical: 9 },
  mine: { backgroundColor: colors.teal, borderBottomRightRadius: 4 },
  theirs: { backgroundColor: colors.ink, borderWidth: 1, borderColor: "#22405E", borderBottomLeftRadius: 4 },
  who: { color: colors.gold, fontSize: 11, fontWeight: "800", marginBottom: 3 },
  body: { color: "#E7EEF5", fontSize: 14.5, lineHeight: 20 },
  emptyBox: { alignItems: "center", marginTop: 40, paddingHorizontal: 22 },
  emptyTitle: { color: "#fff", fontSize: 17, fontWeight: "700", marginTop: 14, marginBottom: 6, textAlign: "center" },
  empty: { color: colors.slate, fontSize: 14, lineHeight: 21, textAlign: "center" },
  suggest: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8, marginTop: 16 },
  suggestBtn: { borderWidth: 1, borderColor: "#22405E", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: colors.ink },
  suggestText: { color: "#E7EEF5", fontSize: 12.5 },
  handRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.ink, borderTopWidth: 1, borderTopColor: "#22405E" },
  handText: { color: colors.slate, fontSize: 12, flex: 1 },
  handBtn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.teal, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8 },
  handBtnText: { color: "#fff", fontWeight: "800", fontSize: 12.5 },
  inputBar: { flexDirection: "row", alignItems: "flex-end", padding: 10, backgroundColor: colors.ink, borderTopWidth: 1, borderTopColor: "#22405E" },
  input: { flex: 1, color: "#fff", backgroundColor: colors.deep, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, maxHeight: 110, borderWidth: 1, borderColor: "#22405E", fontSize: 14.5 },
  sendBtn: { backgroundColor: colors.gold, borderRadius: 20, paddingHorizontal: 18, paddingVertical: 11, marginLeft: 8 },
  sendText: { color: colors.deep, fontWeight: "800", fontSize: 14 },
});
