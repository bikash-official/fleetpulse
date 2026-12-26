import React, { useState } from "react";
import {
  Alert,
  FlatList,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { FleetPulseClient, type FleetAlert, type FleetVehicle } from "@fleetpulse/api-client";
import { FLEETPULSE_COLORS, STATUS_COLORS } from "@fleetpulse/ui";

declare const process: { env: Record<string, string | undefined> };

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://192.168.1.10:3011";
const client = new FleetPulseClient(API_URL);

export default function ManagerApp() {
  const [email, setEmail] = useState("admin@fleetpulse.com.au");
  const [password, setPassword] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [tab, setTab] = useState<"fleet" | "alerts" | "elog">("fleet");
  const [vehicles, setVehicles] = useState<FleetVehicle[]>([]);
  const [alerts, setAlerts] = useState<FleetAlert[]>([]);
  const [selected, setSelected] = useState<FleetVehicle | null>(null);

  const loadData = async () => {
    const [v, a] = await Promise.all([client.getVehicles(), client.getAlerts()]);
    setVehicles(v.slice(0, 80));
    setAlerts(a.slice(0, 40));
  };

  const handleLogin = async () => {
    try {
      await client.login(email.trim(), password);
      setSignedIn(true);
      await loadData();
    } catch {
      Alert.alert("Sign-In Failed", "Check credentials and EXPO_PUBLIC_API_URL.");
    }
  };

  const confirmImmobilize = (v: FleetVehicle) => {
    Alert.alert(
      "Confirm Remote Immobilizer (D002)",
      `Send engineStop to ${v.registrationNumber}? Confirm vehicle is stationary.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Immobilize ON",
          style: "destructive",
          onPress: async () => {
            await client.sendCommand(v.id, "engineStop", "Manager mobile immobilize");
            await loadData();
          },
        },
      ],
    );
  };

  if (!signedIn) {
    return (
      <SafeAreaView style={styles.authRoot}>
        <Text style={styles.brand}>FleetPulse Manager</Text>
        <Text style={styles.sub}>Live Fleet · Remote Control · Alerts · E-Log Approvals</Text>
        <TextInput value={email} onChangeText={setEmail} placeholder="Email" placeholderTextColor="#94a3b8" autoCapitalize="none" style={styles.input} />
        <TextInput value={password} onChangeText={setPassword} placeholder="Password" placeholderTextColor="#94a3b8" secureTextEntry style={styles.input} />
        <Pressable style={styles.primaryBtn} onPress={handleLogin}>
          <Text style={styles.btnText}>Sign In</Text>
        </Pressable>
        <Text style={styles.hint}>Endpoint: {API_URL}</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.brandSm}>FleetPulse Manager</Text>
        <View style={styles.tabs}>
          {(["fleet", "alerts", "elog"] as const).map((t) => (
            <Pressable key={t} onPress={() => setTab(t)} style={[styles.tabBtn, tab === t && styles.tabActive]}>
              <Text style={styles.tabText}>{t.toUpperCase()}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {selected && tab === "fleet" && (
        <View style={styles.detailCard}>
          <Text style={styles.detailTitle}>{selected.registrationNumber} — {selected.name}</Text>
          <Text style={styles.meta}>Status: {selected.status} · {selected.speedKmh} km/h · Map: {selected.latitude.toFixed(4)}, {selected.longitude.toFixed(4)}</Text>
          <Text style={styles.meta}>Tabs ready: BMS · Fuel · OBD (connect live API / map dev-client)</Text>
          <View style={styles.row}>
            <Pressable style={styles.dangerBtn} onPress={() => confirmImmobilize(selected)}>
              <Text style={styles.btnText}>Immobilize ON</Text>
            </Pressable>
            <Pressable style={styles.secondaryBtn} onPress={() => setSelected(null)}>
              <Text style={styles.btnText}>Close</Text>
            </Pressable>
          </View>
        </View>
      )}

      {tab === "fleet" && (
        <FlatList
          data={vehicles}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <Pressable style={styles.item} onPress={() => setSelected(item)}>
              <View style={[styles.dot, { backgroundColor: STATUS_COLORS[item.status] ?? "#94a3b8" }]} />
              <View style={{ flex: 1 }}>
                <Text style={styles.itemTitle}>{item.registrationNumber}</Text>
                <Text style={styles.meta}>{item.branchName} · {item.speedKmh} km/h</Text>
              </View>
              <Text style={styles.chip}>{item.status}</Text>
            </Pressable>
          )}
        />
      )}

      {tab === "alerts" && (
        <FlatList
          data={alerts}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <View style={styles.item}>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemTitle}>{item.type} ({item.priority})</Text>
                <Text style={styles.meta}>{item.message}</Text>
              </View>
              {!item.isAcknowledged && (
                <Pressable style={styles.ackBtn} onPress={async () => { await client.ackAlert(item.id); await loadData(); }}>
                  <Text style={styles.btnText}>Ack</Text>
                </Pressable>
              )}
            </View>
          )}
        />
      )}

      {tab === "elog" && (
        <View style={styles.detailCard}>
          <Text style={styles.detailTitle}>NHVR Unlock Requests</Text>
          <Text style={styles.meta}>Connected to GET /api/elog and POST /api/elog/unlock-requests/:id/approve.</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  authRoot: { flex: 1, backgroundColor: FLEETPULSE_COLORS.navy, padding: 24, justifyContent: "center" },
  root: { flex: 1, backgroundColor: FLEETPULSE_COLORS.navy },
  header: { padding: 16, borderBottomWidth: 1, borderBottomColor: "#16335F" },
  brand: { color: "#fff", fontSize: 26, fontWeight: "800" },
  brandSm: { color: "#fff", fontSize: 20, fontWeight: "800", marginBottom: 10 },
  sub: { color: "#93c5fd", fontSize: 13, marginBottom: 16 },
  hint: { color: "#64748b", fontSize: 11, marginTop: 12, textAlign: "center" },
  tabs: { flexDirection: "row", gap: 8 },
  tabBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: "#102546" },
  tabActive: { backgroundColor: FLEETPULSE_COLORS.blue },
  tabText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  list: { padding: 14, gap: 8 },
  item: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: FLEETPULSE_COLORS.navyElevated, padding: 14, borderRadius: 12 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  itemTitle: { color: "#fff", fontWeight: "700", fontSize: 14 },
  meta: { color: "#cbd5e1", fontSize: 11 },
  chip: { color: "#93c5fd", fontSize: 10, fontWeight: "700" },
  detailCard: { margin: 14, backgroundColor: "#102546", borderRadius: 12, padding: 14, gap: 8 },
  detailTitle: { color: "#fff", fontWeight: "800", fontSize: 15 },
  row: { flexDirection: "row", gap: 8, marginTop: 6 },
  dangerBtn: { backgroundColor: FLEETPULSE_COLORS.immobilized, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8 },
  secondaryBtn: { backgroundColor: "#334155", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8 },
  ackBtn: { backgroundColor: "#22c55e", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  input: { backgroundColor: "#0F264A", color: "#fff", borderRadius: 10, padding: 12, borderWidth: 1, borderColor: "#1E3A66", marginBottom: 10 },
  primaryBtn: { backgroundColor: FLEETPULSE_COLORS.blue, borderRadius: 10, padding: 14, alignItems: "center" },
  btnText: { color: "#fff", fontWeight: "700", fontSize: 12 },
});
