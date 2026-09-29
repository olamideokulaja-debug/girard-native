// "Which best describes you?" The first thing anyone sees when they sign up
// or sign in, as the staff document asks. The card they tap becomes their
// workspace, so nobody has to switch after signing in.
import React from "react";
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Image } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../theme";
import { ROLES } from "../lib/girard";

export default function RoleScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const mode = (route.params && route.params.mode) || "signin";
  const signin = mode === "signin";
  const pick = (r) => navigation.navigate(signin ? "SignIn" : "SignUp", { role: r.key });
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.deep }} contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 30, paddingHorizontal: 20 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 22 }}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.back}><Ionicons name="chevron-back" size={18} color="#fff" /><Text style={{ color: "#fff", fontWeight: "700" }}>Back</Text></TouchableOpacity>
        <Image source={require("../../assets/logo.png")} style={{ width: 40, height: 40 }} resizeMode="contain" />
      </View>
      <Text style={styles.eyebrow}>{signin ? "WELCOME BACK" : "WELCOME TO GIRARD"}</Text>
      <Text style={styles.h1}>Which best describes you?</Text>
      <Text style={styles.sub}>{signin ? "Choose the workspace you want to open, then sign in. Girard opens straight into it." : "Choose your role and Girard tailors the app to you. You can change this later."}</Text>
      {ROLES.map(r => (
        <TouchableOpacity key={r.key} style={styles.card} onPress={() => pick(r)} activeOpacity={0.85}>
          <View style={styles.cardTop}>
            <View style={styles.iconBox}><Ionicons name={r.icon} size={22} color={colors.deep} /></View>
            <Ionicons name="chevron-forward" size={18} color={colors.gold} />
          </View>
          <Text style={styles.cardTitle}>{r.title}</Text>
          <Text style={styles.cardBlurb}>{r.blurb}</Text>
        </TouchableOpacity>
      ))}
      <TouchableOpacity onPress={() => navigation.setParams({ mode: signin ? "signup" : "signin" })} style={{ marginTop: 14 }}>
        <Text style={styles.link}>{signin ? "New to Girard? " : "Have an account? "}<Text style={{ color: colors.gold, fontWeight: "800" }}>{signin ? "Create an account" : "Sign in"}</Text></Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 2, borderWidth: 1, borderColor: "rgba(255,255,255,.28)", borderRadius: 8, paddingVertical: 6, paddingHorizontal: 10 },
  eyebrow: { color: colors.gold, fontSize: 11, fontWeight: "800", letterSpacing: 2, marginBottom: 10 },
  h1: { color: "#fff", fontSize: 30, fontWeight: "800", marginBottom: 8, letterSpacing: -0.5 },
  sub: { color: "rgba(255,255,255,.7)", fontSize: 14.5, lineHeight: 21, marginBottom: 22 },
  card: { backgroundColor: colors.ink, borderWidth: 1, borderColor: "#22405E", borderRadius: 14, padding: 18, marginBottom: 12 },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  iconBox: { width: 44, height: 44, borderRadius: 10, backgroundColor: colors.gold, alignItems: "center", justifyContent: "center" },
  cardTitle: { color: "#fff", fontSize: 19, fontWeight: "800", marginBottom: 5 },
  cardBlurb: { color: "rgba(255,255,255,.68)", fontSize: 13.5, lineHeight: 19 },
  link: { color: "#C7D3E0", fontSize: 14, textAlign: "center" },
});
