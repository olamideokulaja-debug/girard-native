// Home / Dashboard. The workspace comes from the role card tapped before
// sign-in (Tenant / Landlord / Agent / Investor / Admin) and reshapes the
// screen: tenants get their home and rent as 2 swipeable cards on the cover
// photo of their property; every workspace gets Girard's announcements in
// place of the old Market Insights charts; the menu (three lines) gives quick
// access to the tenant tools.
import React, { useEffect, useState, useCallback } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, RefreshControl, Modal, Image, Dimensions, Linking } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as WebBrowser from "expo-web-browser";
import { supabase } from "../lib/supabase";
import { loadFavs } from "../lib/favourites";
import { BarChart, SegmentBar, CountUp, FadeInUp, ProgressBar } from "../components/Charts";
import { DonutChart, LineChart } from "../components/SvgCharts";
import { colors } from "../theme";
import { SITE, WS_KEY, ROLES, tenantLinkMine, propertyById, annFetch, refreshBadge } from "../lib/girard";

const ADMIN_DOMAIN = "girardpropertylimited.com";
const CARD_W = Dimensions.get("window").width - 32;
const TOWERS = SITE + "/img/bourdillon_tower.jpg";   // Girard's own skyline, shown until the tenant's home is confirmed
const openSite = (path) => WebBrowser.openBrowserAsync(SITE + (path || "/")).catch(() => Linking.openURL(SITE + (path || "/")));

/* The side menu from the staff document. Rent, invoices, support and the
   privacy pages live on the website, so those open it in an in-app browser
   with the same login. */
const MENU = [
  { label: "Pay Rent", icon: "card", go: () => openSite("/?open=trent") },
  { label: "Ask Ada", icon: "sparkles", go: (n) => n.navigate("Messages") },
  { label: "Find a Home", icon: "search", go: (n) => n.navigate("Browse") },
  { label: "Saved Properties", icon: "heart", go: (n) => n.navigate("Browse", { showSaved: true }) },
  { label: "Rent Invoices", icon: "receipt", go: () => openSite("/?open=trent") },
  { label: "Support Services", icon: "construct", go: () => openSite("/services") },
  { label: "Security", icon: "lock-closed", go: (n) => n.navigate("Account") },
  { label: "Data & Privacy", icon: "shield-checkmark", go: () => openSite("/privacy") },
];

const ACTIONS = {
  Tenant: [
    { key: "Rent", label: "Pay rent", sub: "Card or bank transfer, on the website", icon: "card", go: () => openSite("/?open=trent") },
    { key: "Repair", label: "Report a repair", sub: "Girard sends a vetted vendor", icon: "construct", go: () => openSite("/?open=trepairs") },
    { key: "Ada", label: "Ask Ada", sub: "Answers now, the team one tap away", icon: "sparkles", go: (n) => n.navigate("Messages") },
    { key: "Browse", label: "Find a home", sub: "Browse Girard's portfolio", icon: "search", go: (n) => n.navigate("Browse") },
    { key: "Saved", label: "Saved properties", sub: "Your shortlist", icon: "heart", go: (n) => n.navigate("Browse", { showSaved: true }) },
  ],
  Landlord: [
    { key: "Mine", label: "My listings", sub: "Manage your properties", icon: "business", go: (n) => n.navigate("MyListings") },
    { key: "Add", label: "Add a property", sub: "List a new property", icon: "add-circle", go: (n) => n.navigate("AddProperty") },
    { key: "Enq", label: "Enquiries", sub: "Leads on your listings", icon: "mail", go: (n) => n.navigate("Enquiries") },
    { key: "Earn", label: "Earnings", sub: "Received + payout account", icon: "cash", go: (n) => n.navigate("Earnings") },
  ],
  Agent: [
    { key: "Mine", label: "My listings", sub: "Manage your instructions", icon: "business", go: (n) => n.navigate("MyListings") },
    { key: "Add", label: "Add a property", sub: "List a new instruction", icon: "add-circle", go: (n) => n.navigate("AddProperty") },
    { key: "Enq", label: "Enquiries", sub: "Leads on your listings", icon: "mail", go: (n) => n.navigate("Enquiries") },
    { key: "Earn", label: "Earnings", sub: "Commission and payout account", icon: "cash", go: (n) => n.navigate("Earnings") },
  ],
  Investor: [
    { key: "Deals", label: "Investor deals", sub: "For-sale opportunities", icon: "trending-up", go: (n) => n.navigate("Browse", { initialIntent: "For sale" }) },
    { key: "Swap", label: "Property swap", sub: "Swap across cities & countries", icon: "swap-horizontal", go: (n) => n.navigate("Swap") },
    { key: "Saved", label: "Saved", sub: "Your shortlist", icon: "heart", go: (n) => n.navigate("Browse", { showSaved: true }) },
  ],
  Admin: [
    { key: "Verify", label: "Verify listings", sub: "Approve pending", icon: "shield-checkmark", go: (n) => n.navigate("MyListings") },
    { key: "Enq", label: "Enquiries", sub: "All leads", icon: "mail", go: (n) => n.navigate("Enquiries") },
    { key: "Add", label: "Add a property", sub: "List a new property", icon: "add-circle", go: (n) => n.navigate("AddProperty") },
    { key: "Earn", label: "Earnings", sub: "Payments overview", icon: "cash", go: (n) => n.navigate("Earnings") },
  ],
};

export default function DashboardScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [name, setName] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [ownsListings, setOwnsListings] = useState(false);
  const [workspace, setWorkspace] = useState("Tenant");
  const [stats, setStats] = useState({ saved: 0, payments: 0, mine: 0, pending: 0 });
  const [chart, setChart] = useState({ avail: 0, pend: 0, leased: 0, areas: [], toLet: 0, forSale: 0 });
  const [refreshing, setRefreshing] = useState(false);
  const [wsOpen, setWsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [link, setLink] = useState(null); const [home, setHome] = useState(null);
  const [anns, setAnns] = useState([]);
  const [page, setPage] = useState(0);

  const load = useCallback(async () => {
    const { data: u } = await supabase.auth.getUser();
    const user = u && u.user;
    const email = (user && user.email) || "";
    const meta = (user && user.user_metadata) || {};
    setName(meta.full_name || meta.name || (email ? email.split("@")[0] : "there"));
    const admin = email.toLowerCase().endsWith("@" + ADMIN_DOMAIN);
    setIsAdmin(admin);

    let mine = 0, pending = 0, payments = 0, saved = 0;
    let avail = 0, pend = 0, leased = 0, toLet = 0, forSale = 0; const areaMap = {};
    try {
      const { data: props } = await supabase.from("properties").select("owner_email,status,data");
      (props || []).forEach(p => {
        if ((p.owner_email || "").toLowerCase() === email.toLowerCase()) mine++;
        if (admin && p.status === "Pending Verification") pending++;
        const d = p.data || {};
        if (p.status === "Available") {
          avail++;
          if (d.area) areaMap[d.area] = (areaMap[d.area] || 0) + 1;
          if (d.intent === "For sale") forSale++; else toLet++;
        } else if (p.status === "Pending Verification") pend++;
        // A lease has been issued but not yet signed by both parties. Counted
        // with leased so the chart still totals, but it is not income yet.
        else if (p.status === "Leased" || p.status === "Awaiting signatures") leased++;
      });
    } catch (e) {}
    const areas = Object.keys(areaMap).map(k => ({ label: k, value: areaMap[k] })).sort((a, b) => b.value - a.value).slice(0, 5);
    setChart({ avail, pend, leased, areas, toLet, forSale });
    try { const { data: pays } = await supabase.from("payments").select("id"); payments = (pays || []).length; } catch (e) {}
    try { saved = (await loadFavs()).length; } catch (e) {}
    setOwnsListings(mine > 0);
    setStats({ saved, payments, mine, pending });

    const savedWs = await AsyncStorage.getItem(WS_KEY);
    setWorkspace(savedWs || (admin ? "Admin" : mine > 0 ? "Landlord" : "Tenant"));

    // The tenant's home (confirmed by staff), Girard's announcements, and the
    // unread count for the app icon.
    try { const l = await tenantLinkMine(email); setLink(l); setHome(l ? await propertyById(l.property_id) : null); } catch (e) {}
    try { setAnns(await annFetch()); } catch (e) {}
    try { refreshBadge(email); } catch (e) {}
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { const un = navigation.addListener("focus", load); return un; }, [navigation, load]);
  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const chooseWs = async (w) => { setWorkspace(w); setWsOpen(false); try { await AsyncStorage.setItem(WS_KEY, w); } catch (e) {} };
  const available = ["Tenant", "Landlord", "Agent", "Investor"].concat(isAdmin ? ["Admin"] : []);
  const wsTitle = (ROLES.find(r => r.key === workspace) || {}).title || workspace;
  const confirmed = !!(link && link.status === "Confirmed" && home);
  const cover = confirmed ? (home.img || (home.photos || [])[0] || null) : null;
  const first = String(name || "there").split(" ")[0];
  const money = (n) => "\u20a6" + String(Math.round(Number(n || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const actions = ACTIONS[workspace] || ACTIONS.Tenant;
  const statList = workspace === "Admin"
    ? [["To verify", stats.pending], ["Payments", stats.payments], ["Listings", stats.mine]]
    : workspace === "Landlord"
      ? [["Listings", stats.mine], ["Payments", stats.payments], ["Saved", stats.saved]]
      : [["Saved", stats.saved], ["Payments", stats.payments], ["Listings", stats.mine]];

  return (
    <View style={styles.wrap}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: 24 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} />}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => setMenuOpen(true)} style={styles.burger} accessibilityLabel="Menu"><Ionicons name="menu" size={26} color="#fff" /></TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.hello}>Hello, {first}</Text>
            <Text style={styles.sub}>{confirmed ? (home.title || "Your home") : "Welcome back to Girard"}</Text>
          </View>
          <Image source={require("../../assets/logo.png")} style={styles.logo} resizeMode="contain" />
        </View>

        <TouchableOpacity style={styles.wsPill} onPress={() => setWsOpen(true)}>
          <Ionicons name="grid-outline" size={15} color={colors.gold} />
          <Text style={styles.wsText}>Workspace: <Text style={{ color: "#fff" }}>{wsTitle}</Text></Text>
          <Ionicons name="chevron-down" size={16} color={colors.slate} />
        </TouchableOpacity>

        {workspace === "Tenant" ? (
          <View style={{ marginBottom: 6 }}>
            {/* 2 cards, swipe between them: the home, then the rent. */}
            <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} snapToInterval={CARD_W + 12} decelerationRate="fast" contentContainerStyle={{ paddingHorizontal: 16 }}
              onMomentumScrollEnd={e => setPage(Math.round(e.nativeEvent.contentOffset.x / (CARD_W + 12)))}>
              <View style={[styles.hero, { width: CARD_W, marginRight: 12 }]}>
                <Image source={{ uri: cover || TOWERS }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                <View style={[StyleSheet.absoluteFill, { backgroundColor: cover ? "rgba(7,22,46,0.42)" : "rgba(7,22,46,0.55)" }]} />
                <View style={styles.heroBody}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={styles.heroEyebrow}>{confirmed ? "YOUR HOME" : link && link.status === "Pending" ? "AWAITING CONFIRMATION" : "WELCOME TO GIRARD"}</Text>
                    {confirmed ? <View style={styles.pillOk}><Text style={styles.pillOkText}>CONFIRMED</Text></View> : link && link.status === "Pending" ? <View style={styles.pillWait}><Text style={styles.pillWaitText}>PENDING</Text></View> : null}
                  </View>
                  <View>
                    <Text style={styles.heroTitle}>{confirmed ? "Welcome back, " + first : "Good day, " + first}</Text>
                    <Text style={styles.heroSub}>{confirmed ? (home.title || home.id) + (home.area && !String(home.title || "").toLowerCase().includes(String(home.area).toLowerCase()) ? " \u00b7 " + home.area : "") : link && link.status === "Pending" && home ? (home.title || home.id) + " \u00b7 Girard is confirming this is your home" : "Sign up as a tenant to link your home, or ask Ada."}</Text>
                  </View>
                </View>
              </View>
              <View style={[styles.rentCard, { width: CARD_W }]}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={styles.rentLabel}>RENT</Text>
                  <View style={styles.rentIcon}><Ionicons name="card" size={16} color={colors.gold} /></View>
                </View>
                <Text style={styles.rentValue}>{confirmed && home.rent ? money(home.rent) : "\u2014"}</Text>
                <Text style={styles.rentSub}>{confirmed && home.rent ? "per year" : confirmed ? "Rent to be set by Girard" : "Shown once your home is confirmed"}</Text>
                <TouchableOpacity style={styles.rentBtn} onPress={() => openSite("/?open=trent")}><Ionicons name="card" size={15} color={colors.deep} /><Text style={styles.rentBtnText}>Pay rent</Text></TouchableOpacity>
              </View>
            </ScrollView>
            <View style={styles.dots}>{[0, 1].map(i => <View key={i} style={[styles.dot, page === i && styles.dotOn]} />)}</View>
          </View>
        ) : null}

        {workspace !== "Tenant" ? <View style={styles.statsRow}>
          {statList.map(([label, value]) => (
            <View key={label} style={styles.stat}>
              <CountUp value={value} style={styles.statValue} />
              <Text style={styles.statLabel}>{label}</Text>
            </View>
          ))}
        </View> : null}

        {anns.length > 0 ? (
          <>
            <Text style={styles.section}>FROM GIRARD</Text>
            <View style={{ paddingHorizontal: 16 }}>
              {anns.slice(0, 5).map((a, i) => (
                <FadeInUp key={a.id} delay={i * 60} style={styles.annCard}>
                  {a.image_url ? <Image source={{ uri: a.image_url }} style={styles.annImg} resizeMode="cover" /> : null}
                  <View style={{ padding: 14 }}>
                    <Text style={styles.annTitle}>{a.title}</Text>
                    {a.body ? <Text style={styles.annBody}>{a.body}</Text> : null}
                    <Text style={styles.annDate}>{new Date(a.publish_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</Text>
                  </View>
                </FadeInUp>
              ))}
            </View>
          </>
        ) : null}

        {(workspace === "Admin" || workspace === "Landlord" || workspace === "Agent") ? <>
        <Text style={styles.section}>PORTFOLIO</Text>
        <View style={{ paddingHorizontal: 16 }}>
          {chart.areas.length > 0 ? (
            <FadeInUp style={styles.chartCard}>
              <Text style={styles.chartTitle}>Available by area</Text>
              <BarChart data={chart.areas} height={150} />
            </FadeInUp>
          ) : null}
          <FadeInUp delay={80} style={styles.chartCard}>
            <Text style={styles.chartTitle}>Listings by status</Text>
            <DonutChart centerLabel="listings" segments={[
              { label: "Available", value: chart.avail, color: colors.gold },
              { label: "Pending", value: chart.pend, color: "#E9A23B" },
              { label: "Leased", value: chart.leased, color: colors.teal },
            ]} />
          </FadeInUp>
          {(chart.toLet + chart.forSale) > 0 ? (
            <FadeInUp delay={140} style={styles.chartCard}>
              <Text style={styles.chartTitle}>Available: to let vs for sale</Text>
              <SegmentBar segments={[
                { label: "To let", value: chart.toLet, color: colors.teal },
                { label: "For sale", value: chart.forSale, color: "#6E59C7" },
              ]} />
            </FadeInUp>
          ) : null}
        </View>
        </> : null}

        <Text style={styles.section}>{wsTitle.toUpperCase()} TOOLS</Text>
        <View style={{ paddingHorizontal: 16 }}>
          {actions.map(a => (
            <TouchableOpacity key={a.key} style={styles.action} onPress={() => a.go(navigation)}>
              <View style={styles.actionIcon}><Ionicons name={a.icon} size={20} color={colors.gold} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.actionLabel}>{a.label}</Text>
                <Text style={styles.actionSub}>{a.sub}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.slate} />
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <View style={{ flex: 1, flexDirection: "row" }}>
          <View style={[styles.drawer, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
              <Image source={require("../../assets/logo.png")} style={{ width: 40, height: 40 }} resizeMode="contain" />
              <TouchableOpacity onPress={() => setMenuOpen(false)} accessibilityLabel="Close menu"><Ionicons name="close" size={24} color="#fff" /></TouchableOpacity>
            </View>
            <Text style={styles.drawerName}>{name}</Text>
            <Text style={styles.drawerWs}>{wsTitle}</Text>
            {MENU.map(m => (
              <TouchableOpacity key={m.label} style={styles.drawerRow} onPress={() => { setMenuOpen(false); m.go(navigation); }}>
                <Ionicons name={m.icon} size={19} color={colors.gold} style={{ width: 26 }} />
                <Text style={styles.drawerText}>{m.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity style={{ flex: 1, backgroundColor: "rgba(6,14,24,0.55)" }} activeOpacity={1} onPress={() => setMenuOpen(false)} />
        </View>
      </Modal>

      <Modal visible={wsOpen} transparent animationType="slide" onRequestClose={() => setWsOpen(false)}>
        <TouchableOpacity style={styles.mOverlay} activeOpacity={1} onPress={() => setWsOpen(false)}>
          <View style={[styles.mSheet, { paddingBottom: insets.bottom + 16 }]}>
            <Text style={styles.mTitle}>Switch workspace</Text>
            {available.map(w => (
              <TouchableOpacity key={w} style={styles.wsRow} onPress={() => chooseWs(w)}>
                <Text style={[styles.wsRowText, workspace === w && { color: colors.gold, fontWeight: "800" }]}>{(ROLES.find(r => r.key === w) || {}).title || w}</Text>
                {workspace === w ? <Ionicons name="checkmark" size={20} color={colors.gold} /> : null}
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.deep },
  headerRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 18, marginBottom: 14 },
  hello: { color: "#fff", fontSize: 25, fontWeight: "800" },
  sub: { color: colors.slate, fontSize: 14, marginTop: 3 },
  logo: { width: 46, height: 46 },
  wsPill: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start", marginHorizontal: 18, backgroundColor: colors.ink, borderWidth: 1, borderColor: "#22405E", borderRadius: 22, paddingHorizontal: 14, paddingVertical: 9, marginBottom: 18 },
  wsText: { color: colors.slate, fontSize: 13.5, fontWeight: "700" },
  statsRow: { flexDirection: "row", gap: 10, paddingHorizontal: 16, marginBottom: 8 },
  stat: { flex: 1, backgroundColor: colors.ink, borderRadius: 14, borderWidth: 1, borderColor: "#22405E", paddingVertical: 16, alignItems: "center" },
  statValue: { color: colors.gold, fontSize: 24, fontWeight: "800" },
  statLabel: { color: colors.slate, fontSize: 12, marginTop: 4 },
  section: { color: colors.slate, fontSize: 12, fontWeight: "700", letterSpacing: 1, marginTop: 22, marginBottom: 12, marginLeft: 18 },
  chartCard: { backgroundColor: colors.ink, borderRadius: 14, borderWidth: 1, borderColor: "#22405E", padding: 16, marginBottom: 12 },
  chartTitle: { color: "#fff", fontSize: 14.5, fontWeight: "700", marginBottom: 16 },
  action: { flexDirection: "row", alignItems: "center", backgroundColor: colors.ink, borderRadius: 14, borderWidth: 1, borderColor: "#22405E", padding: 14, marginBottom: 11 },
  actionIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: "rgba(201,162,75,0.12)", alignItems: "center", justifyContent: "center", marginRight: 14 },
  actionLabel: { color: "#fff", fontSize: 15.5, fontWeight: "700" },
  actionSub: { color: colors.slate, fontSize: 13, marginTop: 3 },
  mOverlay: { flex: 1, backgroundColor: "rgba(6,14,24,0.6)", justifyContent: "flex-end" },
  mSheet: { backgroundColor: colors.deep, borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 20, borderTopWidth: 1, borderColor: "#22405E" },
  mTitle: { color: "#fff", fontSize: 17, fontWeight: "800", marginBottom: 10 },
  wsRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#1B3550" },
  wsRowText: { color: "#E7EEF5", fontSize: 16 },
  burger: { width: 40, height: 40, alignItems: "center", justifyContent: "center", marginLeft: -8, marginRight: 4 },
  hero: { height: 210, borderRadius: 18, overflow: "hidden", backgroundColor: colors.ink, borderWidth: 1, borderColor: "#22405E" },
  heroBody: { flex: 1, padding: 18, justifyContent: "space-between" },
  heroEyebrow: { color: colors.gold, fontSize: 10.5, fontWeight: "800", letterSpacing: 1.5 },
  heroTitle: { color: "#fff", fontSize: 24, fontWeight: "800" },
  heroSub: { color: "rgba(255,255,255,.88)", fontSize: 14, marginTop: 5, lineHeight: 19 },
  pillOk: { backgroundColor: "rgba(31,157,87,.28)", borderWidth: 1, borderColor: "rgba(124,217,160,.5)", borderRadius: 20, paddingHorizontal: 9, paddingVertical: 3 },
  pillOkText: { color: "#7CD9A0", fontSize: 10, fontWeight: "800" },
  pillWait: { backgroundColor: "rgba(201,162,75,.22)", borderWidth: 1, borderColor: "rgba(201,162,75,.5)", borderRadius: 20, paddingHorizontal: 9, paddingVertical: 3 },
  pillWaitText: { color: colors.gold, fontSize: 10, fontWeight: "800" },
  rentCard: { height: 210, borderRadius: 18, backgroundColor: colors.ink, borderWidth: 1, borderColor: "#22405E", padding: 18, justifyContent: "space-between" },
  rentLabel: { color: colors.slate, fontSize: 11, fontWeight: "800", letterSpacing: 1.5 },
  rentIcon: { width: 34, height: 34, borderRadius: 9, backgroundColor: "rgba(201,162,75,0.14)", alignItems: "center", justifyContent: "center" },
  rentValue: { color: "#fff", fontSize: 32, fontWeight: "800" },
  rentSub: { color: colors.slate, fontSize: 13, marginTop: -6 },
  rentBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: colors.gold, borderRadius: 12, paddingVertical: 12 },
  rentBtnText: { color: colors.deep, fontWeight: "800", fontSize: 15 },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 10 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#2A4867" },
  dotOn: { backgroundColor: colors.gold, width: 18 },
  annCard: { backgroundColor: colors.ink, borderRadius: 14, borderWidth: 1, borderColor: "#22405E", marginBottom: 12, overflow: "hidden" },
  annImg: { width: "100%", height: 150 },
  annTitle: { color: "#fff", fontSize: 15.5, fontWeight: "800" },
  annBody: { color: "#C7D3E0", fontSize: 13.5, lineHeight: 19, marginTop: 5 },
  annDate: { color: colors.slate, fontSize: 11.5, marginTop: 8 },
  drawer: { width: 290, backgroundColor: colors.deep, paddingHorizontal: 20, borderRightWidth: 1, borderRightColor: "#22405E" },
  drawerName: { color: "#fff", fontSize: 17, fontWeight: "800" },
  drawerWs: { color: colors.gold, fontSize: 12.5, fontWeight: "700", marginBottom: 16 },
  drawerRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#1B3550" },
  drawerText: { color: "#E7EEF5", fontSize: 15.5, fontWeight: "600" },
});
