import React, { useState, useEffect } from "react";
import {
  View, Text, Image, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ActivityIndicator, ScrollView, Modal, FlatList
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../lib/supabase";
import { colors } from "../theme";
import { ROLES, wsSet, occupiedListings, tenantLinkRequest, linkStash } from "../lib/girard";

export default function SignUpScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const roleKey = (route.params && route.params.role) || "Tenant";
  const role = ROLES.find(r => r.key === roleKey) || ROLES[1];
  // Tenants choose the Girard property they live in. Only occupied listings
  // are offered; the pick waits for a staff member to confirm it.
  const [homes, setHomes] = useState(null); const [home, setHome] = useState(null); const [pickOpen, setPickOpen] = useState(false);
  const [showPw, setShowPw] = useState(false);
  useEffect(() => { if (roleKey === "Tenant") occupiedListings().then(setHomes); }, [roleKey]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const signUp = async () => {
    setError(""); setNotice("");
    if (!name || !email || !password) { setError("Please fill in every field."); return; }
    if (password.length < 6) { setError("Password must be at least 6 characters."); return; }
    setLoading(true);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { full_name: name.trim(), role: role.meta } },
    });
    setLoading(false);
    if (error) { setError(error.message); return; }
    await wsSet(roleKey);
    if (roleKey === "Tenant" && home) {
      // Keep the pick on the device; a sign-up that still needs email
      // confirmation has no session, and it is sent at first sign-in.
      await linkStash(home.id);
      if (data.session) { const sent = await tenantLinkRequest(email.trim(), home.id); if (sent) { try { await AsyncStorage.removeItem("girard_pending_link"); } catch (e) {} } }
    }
    if (data.session) return; // logged straight in -> App.js shows Home
    setNotice("Account created. Please check your email to confirm, then sign in." + (home ? " Girard will confirm " + home.title + " as your home." : ""));
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.deep }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={[styles.wrap, { paddingTop: insets.top + 30 }]} keyboardShouldPersistTaps="handled">
        <Image source={require("../../assets/logo.png")} style={styles.logo} resizeMode="contain" />
        <Text style={styles.brand}>GIRARD PROPERTY</Text>
        <Text style={styles.brandSub}>ESTATE LIMITED</Text>
        <Text style={styles.h1}>Create your account</Text>
        <Text style={styles.sub}>Joining as <Text style={{ color: colors.gold, fontWeight: "700" }}>{role.title}</Text>.</Text>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}

        <Text style={styles.label}>Full name</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName}
          placeholder="Your name" placeholderTextColor={colors.slate} />

        <Text style={styles.label}>Email</Text>
        <TextInput style={styles.input} value={email} onChangeText={setEmail}
          autoCapitalize="none" keyboardType="email-address" placeholder="you@example.com"
          placeholderTextColor={colors.slate} />

        <Text style={styles.label}>Password</Text>
        <View style={{ position: "relative" }}>
          <TextInput style={[styles.input, { paddingRight: 46 }]} value={password} onChangeText={setPassword}
            secureTextEntry={!showPw} placeholder="At least 6 characters" placeholderTextColor={colors.slate} />
          <TouchableOpacity onPress={() => setShowPw(v => !v)} style={styles.eye} accessibilityLabel={showPw ? "Hide password" : "Show password"}>
            <Ionicons name={showPw ? "eye-off-outline" : "eye-outline"} size={20} color={colors.slate} />
          </TouchableOpacity>
        </View>

        {roleKey === "Tenant" ? (
          <>
            <Text style={styles.label}>Your Girard property</Text>
            <TouchableOpacity style={[styles.input, { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }]} onPress={() => setPickOpen(true)}>
              <Text style={{ color: home ? "#fff" : colors.slate, fontSize: 15, flex: 1 }} numberOfLines={1}>{home ? home.title + (home.area ? " \u00b7 " + home.area : "") : homes === null ? "Loading Girard properties\u2026" : "I am looking for a home (no property yet)"}</Text>
              <Ionicons name="chevron-down" size={18} color={colors.slate} />
            </TouchableOpacity>
            <Text style={styles.hint}>Choose the property you live in. Girard confirms the link before rent and repairs attach to it.</Text>
          </>
        ) : null}

        <TouchableOpacity style={styles.btn} onPress={signUp} disabled={loading}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Create account</Text>}
        </TouchableOpacity>

        <TouchableOpacity onPress={() => navigation.navigate("Role", { mode: "signin" })} style={{ marginTop: 22 }}>
          <Text style={styles.link}>Already have an account? <Text style={{ color: colors.gold }}>Sign in</Text></Text>
        </TouchableOpacity>
      </ScrollView>
      <Modal visible={pickOpen} transparent animationType="slide" onRequestClose={() => setPickOpen(false)}>
        <TouchableOpacity style={styles.mOverlay} activeOpacity={1} onPress={() => setPickOpen(false)}>
          <View style={[styles.mSheet, { paddingBottom: insets.bottom + 16, maxHeight: "70%" }]}>
            <Text style={styles.mTitle}>Which property do you live in?</Text>
            <FlatList data={[{ id: "", title: "I am looking for a home (no property yet)" }].concat(homes || [])} keyExtractor={h => h.id || "none"}
              renderItem={({ item }) => (
                <TouchableOpacity style={styles.mRow} onPress={() => { setHome(item.id ? item : null); setPickOpen(false); }}>
                  <View style={{ flex: 1 }}><Text style={styles.mRowText}>{item.title}</Text>{item.area ? <Text style={styles.mRowSub}>{item.area}</Text> : null}</View>
                  {(home ? home.id : "") === item.id ? <Ionicons name="checkmark" size={20} color={colors.gold} /> : null}
                </TouchableOpacity>
              )}
              ListEmptyComponent={<Text style={styles.mRowSub}>No occupied Girard listings yet.</Text>} />
          </View>
        </TouchableOpacity>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 26, paddingBottom: 60 },
  logo: { width: 120, height: 120, alignSelf: "center", marginBottom: 14 },
  brand: { color: colors.gold, fontSize: 20, fontWeight: "800", letterSpacing: 3, textAlign: "center" },
  brandSub: { color: colors.gold, fontSize: 11, letterSpacing: 5, marginBottom: 30, textAlign: "center", opacity: 0.9 },
  h1: { color: "#fff", fontSize: 28, fontWeight: "800", marginBottom: 6 },
  sub: { color: colors.slate, fontSize: 14, marginBottom: 20 },
  label: { color: "#C7D3E0", fontSize: 13, marginBottom: 7, marginTop: 12, fontWeight: "600" },
  input: { backgroundColor: "#16324F", color: "#fff", borderRadius: 11, paddingHorizontal: 15, paddingVertical: 14, fontSize: 15, borderWidth: 1, borderColor: "#22405E" },
  btn: { backgroundColor: colors.teal, borderRadius: 11, paddingVertical: 15, alignItems: "center", marginTop: 26 },
  btnText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  link: { color: "#C7D3E0", fontSize: 14, textAlign: "center" },
  error: { color: "#FF8A80", fontSize: 13, marginBottom: 8 },
  notice: { color: colors.gold, fontSize: 13, marginBottom: 8 },
  hint: { color: colors.slate, fontSize: 12, lineHeight: 17, marginTop: 6 },
  eye: { position: "absolute", right: 12, top: 0, bottom: 0, justifyContent: "center", paddingHorizontal: 4 },
  mOverlay: { flex: 1, backgroundColor: "rgba(6,14,24,0.6)", justifyContent: "flex-end" },
  mSheet: { backgroundColor: colors.deep, borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 20, borderTopWidth: 1, borderColor: "#22405E" },
  mTitle: { color: "#fff", fontSize: 17, fontWeight: "800", marginBottom: 10 },
  mRow: { flexDirection: "row", alignItems: "center", paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: "#1B3550" },
  mRowText: { color: "#E7EEF5", fontSize: 15.5 },
  mRowSub: { color: colors.slate, fontSize: 12.5, marginTop: 2 },
});
