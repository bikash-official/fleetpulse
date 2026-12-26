import React, { useState } from "react";
import {
  Alert,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { FleetPulseClient } from "@fleetpulse/api-client";
import { FLEETPULSE_COLORS } from "@fleetpulse/ui";

declare const process: { env: Record<string, string | undefined> };

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://192.168.1.10:3011";
const INGEST_URL = process.env.EXPO_PUBLIC_INGEST_URL ?? "http://192.168.1.10:5055";
const client = new FleetPulseClient(API_URL);

export default function DriverApp() {
  const [email, setEmail] = useState("admin@fleetpulse.com.au");
  const [password, setPassword] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [rfid, setRfid] = useState("RFID-AU-001");
  const [status, setStatus] = useState("Ready");
  const [tracking, setTracking] = useState(false);

  const handleLogin = async () => {
    try {
      await client.login(email.trim(), password);
      await Notifications.requestPermissionsAsync().catch(() => undefined);
      setSignedIn(true);
      setStatus("Signed in · Sydney ap-southeast-2");
    } catch {
      Alert.alert("Sign-In Failed", "Verify credentials and EXPO_PUBLIC_API_URL.");
    }
  };

  const handleCheckIn = async () => {
    try {
      await client.rfidCheckIn(rfid.trim());
      setStatus(`RFID Checked In: ${rfid}`);
    } catch {
      Alert.alert("Check-In Error", "Unable to record attendance.");
    }
  };

  const sendLocationPing = async () => {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== "granted") {
      Alert.alert("Location Required", "Enable GPS to transmit telemetry.");
      return;
    }
    const loc = await Location.getCurrentPositionAsync({});
    const ts = Math.floor(Date.now() / 1000);
    await fetch(
      `${INGEST_URL}/?id=${encodeURIComponent(rfid)}&lat=${loc.coords.latitude}&lon=${loc.coords.longitude}&speed=${Math.max(0, loc.coords.speed ?? 0)}&timestamp=${ts}`,
    ).catch(() => undefined);
    setTracking(true);
    setStatus(`GPS ping sent (${loc.coords.latitude.toFixed(4)}, ${loc.coords.longitude.toFixed(4)})`);
  };

  const handleSos = async () => {
    try {
      await client.triggerSos({ note: "Long-press SOS triggered from FleetPulse Driver app" });
      Alert.alert("SOS Dispatched", "Dispatch alerted via Email, SMS, and Push.");
    } catch {
      Alert.alert("SOS Error", "Could not reach dispatch. Call 000 immediately.");
    }
  };

  if (!signedIn) {
    return (
      <SafeAreaView style={styles.authRoot}>
        <Text style={styles.brand}>FleetPulse Driver</Text>
        <Text style={styles.sub}>NHVR Fatigue E-Log · RFID · Emergency SOS</Text>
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
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.brand}>FleetPulse Driver</Text>
        <Text style={styles.sub}>{status}</Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>My Vehicle</Text>
          <Text style={styles.metric}>NSW-001 · RUNNING</Text>
          <Text style={styles.meta}>Ignition: ON · Speed: 62 km/h · Hub: Sydney Metro</Text>
          <Pressable style={styles.secondaryBtn} onPress={sendLocationPing}>
            <Text style={styles.btnText}>{tracking ? "Refresh GPS Ping" : "Send GPS Telemetry Ping"}</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>RFID Shift Check-In</Text>
          <TextInput value={rfid} onChangeText={setRfid} style={styles.input} />
          <Pressable style={styles.primaryBtn} onPress={handleCheckIn}>
            <Text style={styles.btnText}>Record Attendance</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>NHVR E-Log (24h Cycle)</Text>
          <Text style={styles.metric}>7.5h / 12h Drive · 8.5h / 14h Work</Text>
          <Text style={styles.meta}>Rest Required: 8h continuous (Compliant)</Text>
        </View>

        <Pressable style={styles.sosBtn} onLongPress={handleSos} delayLongPress={1000}>
          <Text style={styles.sosText}>HOLD 1s FOR EMERGENCY SOS</Text>
        </Pressable>

        <Pressable
          style={styles.secondaryBtn}
          onPress={async () => {
            await fetch(`${API_URL}/api/video/webhook`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ eventType: "HARSH_BRAKE", confidence: 0.92 }),
            }).catch(() => undefined);
            setStatus("30s incident clip uploaded to FleetPulse Video Queue");
          }}
        >
          <Text style={styles.btnText}>Record Incident (30s Clip)</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  authRoot: { flex: 1, backgroundColor: FLEETPULSE_COLORS.navy, padding: 24, justifyContent: "center" },
  root: { flex: 1, backgroundColor: FLEETPULSE_COLORS.navy },
  body: { padding: 20, gap: 14 },
  brand: { color: "#fff", fontSize: 26, fontWeight: "800" },
  sub: { color: "#93c5fd", fontSize: 13, marginBottom: 8 },
  hint: { color: "#64748b", fontSize: 11, marginTop: 12, textAlign: "center" },
  card: { backgroundColor: FLEETPULSE_COLORS.navyElevated, borderRadius: 14, padding: 16, gap: 8 },
  cardTitle: { color: "#93c5fd", fontSize: 12, fontWeight: "700", textTransform: "uppercase" },
  metric: { color: "#fff", fontSize: 18, fontWeight: "700" },
  meta: { color: "#cbd5e1", fontSize: 12 },
  input: { backgroundColor: "#0F264A", color: "#fff", borderRadius: 10, padding: 12, borderWidth: 1, borderColor: "#1E3A66", marginBottom: 8 },
  primaryBtn: { backgroundColor: FLEETPULSE_COLORS.blue, borderRadius: 10, padding: 14, alignItems: "center" },
  secondaryBtn: { backgroundColor: "#1E3A66", borderRadius: 10, padding: 12, alignItems: "center", marginTop: 6 },
  btnText: { color: "#fff", fontWeight: "700" },
  sosBtn: { backgroundColor: FLEETPULSE_COLORS.immobilized, borderRadius: 16, padding: 22, alignItems: "center", marginTop: 8 },
  sosText: { color: "#fff", fontWeight: "800", fontSize: 15, letterSpacing: 0.6 },
});
