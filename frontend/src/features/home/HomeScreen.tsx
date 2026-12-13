import React, {useCallback, useEffect, useState} from 'react';
import {useFocusEffect} from '@react-navigation/native';
import {ActivityIndicator, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import Animated, {
  cancelAnimation,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Svg, {Path} from 'react-native-svg';
import {api} from '../../lib/api';
import {vpn} from '../../lib/vpn';
import {useVpnStore} from '../../store/vpnStore';
import {Screen} from '../../components/common/Screen';
import {Card} from '../../components/cards/Card';
import {Body, H2, Mono} from '../../components/common/Text';
import {Button} from '../../components/buttons/Button';
import {useAuthStore} from '../../store/authStore';
import {useTheme} from '../../theme/ThemeContext';
import {ensureRegisteredDevice, findRegisteredDevice, loadOrCreateLocalKeys} from '../devices/deviceRegistration';
import {BellIcon, NetworkIcon, ProfileIcon, ShieldIcon} from '../../components/ui/AppIcon';
import {runOnDeviceLeakProbe} from '../../lib/leakProbe';
import AsyncStorage from '@react-native-async-storage/async-storage';

function PowerIcon({color, size = 44}: {color: string; size?: number}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 3 V11" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
      <Path d="M6.2 6.5 A8 8 0 1 0 17.8 6.5" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
    </Svg>
  );
}

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = bytes;
  let i = -1;
  do { v /= 1024; i += 1; } while (v >= 1024 && i < units.length - 1);
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`;
}

function formatDuration(ms: number) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export default function HomeScreen({navigation}: any) {
  const colors = useTheme();
  const mode = useAuthStore((s) => s.mode);
  const logout = useAuthStore((s) => s.logout);
  const isGuest = mode === 'guest';
  const {state, setState, setSessionId, setError, sessionId, lastError} = useVpnStore();
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [deviceStatus, setDeviceStatus] = useState('Device registration not checked yet.');
  const [netStatus, setNetStatus] = useState<any>(null);
  const [protectionMode, setProtectionMode] = useState<string | null>(null);
  const [connectedSince, setConnectedSince] = useState<number | null>(null);
  const [nowTick, setNowTick] = useState(Date.now());
  const [sheetOpen, setSheetOpen] = useState(false);
  const [traffic, setTraffic] = useState<{rx: number; tx: number; handshakeEpochMs: number} | null>(null);
  const [exitInfo, setExitInfo] = useState<{ip: string | null; country: string | null; city: string | null; verified: boolean; at: string} | null>(null);
  const user = useAuthStore((s) => s.user);
  const [lang, setLang] = useState<'en' | 'sw'>('en');

  useEffect(() => {
    AsyncStorage.getItem('kenya_konnect_language')
      .then((v) => { if (v === 'sw' || v === 'en') setLang(v); })
      .catch(() => {});
  }, []);

  const pressScale = useSharedValue(1);
  const pulse = useSharedValue(0);
  const sheetY = useSharedValue(340);

  const connected = state === 'CONNECTED';
  const connecting = state === 'CONNECTING' || state === 'RECONNECTING';
  const stateColor = connected ? colors.success : state === 'ERROR' ? colors.danger : connecting ? colors.warn : colors.textMuted;

  const pressStyle = useAnimatedStyle(() => ({transform: [{scale: pressScale.value}]}));
  const pulseStyle = useAnimatedStyle(() => ({
    opacity: 0.18 + pulse.value * 0.4,
    transform: [{scale: 1 + pulse.value * 0.07}],
  }));
  const sheetStyle = useAnimatedStyle(() => ({transform: [{translateY: sheetY.value}]}));

  useEffect(() => {
    if (connected) {
      pulse.value = withRepeat(withTiming(1, {duration: 1700}), -1, true);
    } else {
      cancelAnimation(pulse);
      pulse.value = 0;
    }
    return () => cancelAnimation(pulse);
  }, [connected, pulse]);

  useEffect(() => {
    sheetY.value = withSpring(sheetOpen ? 0 : 360, {damping: 22, stiffness: 180});
  }, [sheetOpen, sheetY]);

  const sheetGesture = Gesture.Pan()
    .onUpdate((e) => {
      sheetY.value = Math.max(0, e.translationY);
    })
    .onEnd((e) => {
      if (e.translationY > 90) {
        sheetOpen && setSheetOpen(false);
      } else {
        sheetY.value = withSpring(0, {damping: 22, stiffness: 180});
      }
    });

  // Observed-locally connection duration (native state transitions only).
  useEffect(() => {
    if (connected && !connectedSince) setConnectedSince(Date.now());
    if (!connected && connectedSince) setConnectedSince(null);
  }, [connected, connectedSince]);

  useEffect(() => {
    if (!connected) return;
    const t = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [connected]);

  // Exit-IP verification: re-probe shortly after CONNECTED settles (and on
  // each new connection). Geolocation is approximate and labelled as such.
  useEffect(() => {
    if (!connected || isGuest) return;
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const probe = await runOnDeviceLeakProbe();
        if (!alive) return;
        setExitInfo({
          ip: probe.ipv4Egress,
          country: probe.geoCountry,
          city: probe.geoCity,
          verified: probe.geoVerified,
          at: probe.checkedAt,
        });
      } catch { /* keep previous verified value; never invent */ }
    }, 2500);
    return () => { alive = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, connectedSince]);

  async function refreshStatus() {
    if (!vpn.available()) { setStatusMsg('Native VPN module unavailable (Android build required).'); return; }
    const st: any = await vpn.getStatus();
    if (st?.state) setState(st.state as any);
    if (typeof st?.rxBytes === 'number' || typeof st?.txBytes === 'number') {
      setTraffic({
        rx: Number(st.rxBytes || 0),
        tx: Number(st.txBytes || 0),
        handshakeEpochMs: Number(st.handshakeEpochMs || 0),
      });
    }
  }

  async function refreshServerStatus() {
    if (isGuest) { setNetStatus(null); setProtectionMode(null); return; }
    const [ns, sec] = await Promise.all([
      api.get('/api/v1/network/status', {auth: true}).catch(() => null),
      api.get('/api/v1/security/status', {auth: true}).catch(() => null),
    ]);
    setNetStatus(ns);
    if (sec?.mode) setProtectionMode(String(sec.mode));
  }

  // Read-only device status check: reports whether THIS device's key is
  // already registered to the signed-in user. Never registers anything and
  // never invents a device id.
  // Returns 'registered' | 'unregistered' (definitive) | 'unknown' (check failed).
  async function checkDeviceStatus(): Promise<'registered' | 'unregistered' | 'unknown'> {
    if (isGuest) {
      setDeviceStatus('Unavailable in guest mode. Sign in to register this device.');
      return 'unknown';
    }
    try {
      const keys = await loadOrCreateLocalKeys();
      const reg = await findRegisteredDevice(keys.wgPublicKey);
      setDeviceStatus(reg
        ? `Device registered (${reg.id.slice(-6)}).`
        : 'Device not registered yet — first Connect registers it with proof-of-possession.');
      return reg ? 'registered' : 'unregistered';
    } catch {
      setDeviceStatus('Device status unavailable (sign-in or Android native build required).');
      return 'unknown';
    }
  }

  useEffect(() => {
    refreshStatus().catch(() => {});
    checkDeviceStatus().catch(() => {});
    refreshServerStatus().catch(() => {});
    // isGuest is stable for the mounted session mode; device checks are
    // intentionally not retried for local guest sessions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // U-4: if this device was revoked/unregistered server-side while the tunnel
  // is up, tear the tunnel down as soon as the user returns to this screen.
  // ('unknown' never disconnects — only a definitive server answer does.)
  useFocusEffect(useCallback(() => {
    (async () => {
      const regState = await checkDeviceStatus().catch(() => 'unknown' as const);
      await refreshStatus().catch(() => {});
      refreshServerStatus().catch(() => {});
      if (regState !== 'unregistered') return;
      const current = useVpnStore.getState();
      if (current.state === 'CONNECTED' || current.state === 'CONNECTING') {
        if (vpn.available()) await vpn.disconnect().catch(() => {});
        if (current.sessionId) {
          await api.post(`/api/v1/connections/${current.sessionId}/disconnect`, {}, {auth: true}).catch(() => {});
        }
        current.setState('DISCONNECTED');
        current.setError('This device is no longer registered (it may have been revoked). Tunnel disconnected.');
      }
    })().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []));

  async function onConnect() {
    if (isGuest) {
      setError('Guest mode cannot start a VPN tunnel. Sign in or create an account to connect.');
      setState('ERROR');
      return;
    }
    setBusy(true); setError(null);
    try {
      if (!vpn.available()) throw new Error('VPN module available only on an Android native build.');
      setState('CONNECTING');
      // Real M2 registration: ensures local WG + Ed25519 PoP keys exist and
      // that this device is registered (PoP-verified) to the signed-in user.
      // Throws descriptively on failure — there is no placeholder fallback.
      const identity = await ensureRegisteredDevice();
      setDeviceStatus(`Device registered (${identity.deviceId.slice(-6)}).`);
      const res: any = await api.post('/api/v1/connections/connect', { deviceId: identity.deviceId, mode: 'everyday', clientPublicKey: identity.wgPublicKey }, {auth: true});
      const config = String(res.wireguardConfigTemplate || '').replace('<CLIENT_PRIVATE_KEY_ON_DEVICE>', identity.wgPrivateKey);
      await vpn.connect(config);
      setSessionId(res?.session?.id || null);
      // Do not claim connected until native reports it. Native CONNECTED now
      // additionally means a WireGuard handshake was confirmed (U-1).
      const st = await vpn.getStatus();
      if (st?.state === 'ERROR') {
        setError('Native tunnel failed to start, or no WireGuard handshake was confirmed. Check gateway reachability/UDP and try again.');
        setState('ERROR');
      } else {
        setState((st?.state as any) || 'CONNECTING');
      }
      await refreshServerStatus().catch(() => {});
    } catch (e: any) {
      setError(e.message || 'Connect failed');
      setState('ERROR');
    } finally { setBusy(false); }
  }

  async function onDisconnect() {
    setBusy(true); setError(null);
    try {
      if (vpn.available()) {
        await vpn.disconnect();
        // Never report DISCONNECTED until native state confirms it.
        const deadline = Date.now() + 5000;
        let confirmed = false;
        while (Date.now() < deadline) {
          const st: any = await vpn.getStatus().catch(() => null);
          if (st?.state) setState(st.state as any);
          if (st?.state === 'DISCONNECTED') { confirmed = true; break; }
          await new Promise((r) => setTimeout(r, 300));
        }
        if (!confirmed) {
          setError('Disconnect was requested but the native tunnel has not confirmed DOWN yet. Check the tunnel state and try again.');
          return;
        }
      }
      if (sessionId) await api.post(`/api/v1/connections/${sessionId}/disconnect`, {}, {auth: true}).catch(() => {});
      setState('DISCONNECTED');
      setConnectedSince(null);
    } catch (e: any) { setError(e.message || 'Disconnect failed'); }
    finally { setBusy(false); }
  }

  const gatewayLabel = netStatus?.currentCountry
    ? `${netStatus.currentCountry}${netStatus.currentCity ? ` — ${netStatus.currentCity}` : ''}`
    : null;
  const latencyLabel = typeof netStatus?.latencyMs === 'number' ? `${Math.round(netStatus.latencyMs)} ms` : '—';
  const durationLabel = connected && connectedSince ? formatDuration(nowTick - connectedSince) : '—';
  const centerDisabled = busy || isGuest;
  const centerBg = connected ? colors.surfaceMuted : state === 'ERROR' ? colors.surfaceMuted : colors.accent;
  const centerBorder = connected ? colors.success : state === 'ERROR' ? colors.danger : colors.accent;
  const centerIconColor = connected ? colors.success : state === 'ERROR' ? colors.danger : colors.onAccent;
  const centerLabel = connected ? 'Disconnect' : connecting || busy ? 'Connecting…' : 'Connect';

  return (
    <>
      <Screen>
        <Animated.View entering={FadeInDown.duration(380)} style={{flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between'}}>
          <View style={{flex: 1}}>
            <Text style={{color: colors.accent, fontWeight: '700', fontSize: 12, letterSpacing: 1.6}}>KENYA KONNECT</Text>
            <Body style={{marginTop: 4}}>
              {(() => {
                const h = new Date().getHours();
                const part = lang === 'sw'
                  ? (h < 12 ? 'Habari za asubuhi' : h < 18 ? 'Habari za mchana' : 'Habari za jioni')
                  : (h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening');
                const name = user?.displayName || (user?.email ? user.email.split('@')[0] : null);
                return name ? `${part}, ${name}` : part;
              })()}
            </Body>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Notifications and quick actions"
            onPress={() => setSheetOpen(true)}
            style={{width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border}}>
            <BellIcon size={19} color={colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Open Profile"
            onPress={() => navigation?.navigate('ProfileTab')}
            style={{width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, marginLeft: 8}}>
            <ProfileIcon size={19} color={colors.text} />
          </TouchableOpacity>
        </Animated.View>

        <Animated.View entering={FadeInDown.duration(420).delay(40)} style={styles.centerWrap}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.pulseRing,
              {borderColor: connected ? colors.success : colors.accent},
              pulseStyle,
            ]}
          />
          <View pointerEvents="none" style={[styles.outerRing, {borderColor: colors.borderSoft}]} />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={connected ? 'Disconnect VPN' : 'Connect VPN'}
            accessibilityState={{disabled: centerDisabled, busy: busy || connecting}}
            activeOpacity={0.9}
            disabled={centerDisabled}
            onPress={() => { if (connected) onDisconnect().catch(() => {}); else onConnect().catch(() => {}); }}
            onPressIn={() => { pressScale.value = withSpring(0.96, {damping: 18, stiffness: 260}); }}
            onPressOut={() => { pressScale.value = withSpring(1, {damping: 18, stiffness: 260}); }}>
            <Animated.View
              style={[
                styles.centerButton,
                {backgroundColor: centerBg, borderColor: centerBorder, opacity: centerDisabled && !connected ? 0.55 : 1},
                pressStyle,
              ]}>
              {connecting || (busy && !connected) ? (
                <ActivityIndicator color={centerIconColor} size="large" />
              ) : (
                <PowerIcon color={centerIconColor} size={46} />
              )}
              <Text style={{color: connected ? colors.text : state === 'ERROR' ? colors.danger : colors.onAccent, fontWeight: '800', fontSize: 18, marginTop: 8}}>
                {centerLabel}
              </Text>
              <Text style={{color: connected ? colors.textMuted : state === 'ERROR' ? colors.danger : colors.onAccent, fontSize: 12, marginTop: 2, opacity: 0.85}}>
                {connected ? 'Tap to disconnect' : 'Tap to connect'}
              </Text>
            </Animated.View>
          </TouchableOpacity>
          <Text style={{color: stateColor, fontSize: 22, fontWeight: '800', marginTop: 20, letterSpacing: 0.4}}>{state}</Text>
          <Body style={{marginTop: 4, textAlign: 'center'}}>
            {gatewayLabel ? `Gateway: ${gatewayLabel}` : 'No gateway selected yet'}
          </Body>
          {connected ? (
            <Body style={{marginTop: 2, textAlign: 'center'}}>
              {exitInfo?.verified && exitInfo.ip
                ? `Exit IP ${exitInfo.ip} · ${exitInfo.country}${exitInfo.city ? ` — ${exitInfo.city}` : ''} (geo-approx.)`
                : exitInfo?.ip
                  ? `Exit IP ${exitInfo.ip} · location unverified`
                  : 'Exit IP verification pending…'}
            </Body>
          ) : null}
        </Animated.View>

        <Animated.View entering={FadeInDown.duration(420).delay(80)}>
          <Card>
            <View style={styles.statsRow}>
              <View style={styles.stat}>
                <Text style={[styles.statLabel, {color: colors.textDim}]}>Duration</Text>
                <Text style={[styles.statValue, {color: colors.text}]}>{durationLabel}</Text>
              </View>
              <View style={styles.stat}>
                <Text style={[styles.statLabel, {color: colors.textDim}]}>Latency</Text>
                <Text style={[styles.statValue, {color: colors.text}]}>{latencyLabel}</Text>
              </View>
              <View style={styles.stat}>
                <Text style={[styles.statLabel, {color: colors.textDim}]}>Protection</Text>
                <Text style={[styles.statValue, {color: colors.text}]}>{isGuest ? 'Guest' : protectionMode || '—'}</Text>
              </View>
              <View style={styles.stat}>
                <Text style={[styles.statLabel, {color: colors.textDim}]}>Session</Text>
                <Text style={[styles.statValue, {color: colors.text}]}>{sessionId ? `…${String(sessionId).slice(-6)}` : 'none'}</Text>
              </View>
            </View>
            <Body style={{marginTop: 10}}>
              {connected
                ? 'Tunnel active with confirmed WireGuard handshake (native-reported). Traffic routed through VPN interface.'
                : 'Not connected. Connect requires a provisioned gateway + registered device.'}
            </Body>
            {statusMsg ? <Mono style={{marginTop: 8}}>{statusMsg}</Mono> : null}
            {lastError ? <Text style={{color: colors.danger, marginTop: 10}}>{lastError}</Text> : null}
            {isGuest ? (
              <View style={{marginTop: 14, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceMuted}}>
                <Text style={{color: colors.text, fontWeight: '700'}}>Guest mode</Text>
                <Body style={{marginTop: 6}}>You are browsing without an account. VPN connections, device registration and billing require sign-in.</Body>
                <Button title="Sign in or create account" onPress={() => { logout().catch(() => {}); }} />
              </View>
            ) : null}
          </Card>
        </Animated.View>

        <Animated.View entering={FadeInDown.duration(420).delay(120)}>
          <View style={styles.quickRow}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open Network" style={[styles.chip, {borderColor: colors.border, backgroundColor: colors.surface}]} onPress={() => navigation?.navigate('NetworkTab')}>
              <NetworkIcon size={17} color={colors.accent} />
              <Text style={{color: colors.text, fontWeight: '700', marginLeft: 6}}>Network</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open Security" style={[styles.chip, {borderColor: colors.border, backgroundColor: colors.surface}]} onPress={() => navigation?.navigate('SecurityTab')}>
              <ShieldIcon size={17} color={colors.accent} />
              <Text style={{color: colors.text, fontWeight: '700', marginLeft: 6}}>Security</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open Profile" style={[styles.chip, {borderColor: colors.border, backgroundColor: colors.surface}]} onPress={() => navigation?.navigate('ProfileTab')}>
              <ProfileIcon size={17} color={colors.accent} />
              <Text style={{color: colors.text, fontWeight: '700', marginLeft: 6}}>Profile</Text>
            </TouchableOpacity>
          </View>
          <Button title="Quick actions" variant="ghost" onPress={() => setSheetOpen(true)} />
          <Button title="Refresh status" variant="ghost" onPress={() => { refreshStatus().catch(() => {}); checkDeviceStatus().catch(() => {}); refreshServerStatus().catch(() => {}); }} />
        </Animated.View>

        <Animated.View entering={FadeInDown.duration(420).delay(160)}>
          <Card>
            <H2>Quick status</H2>
            <Body style={{marginTop: 8}}>Mode: {protectionMode || 'Everyday Protection (default)'}</Body>
            <Body>Protocol: WireGuard</Body>
            <Body>{deviceStatus}</Body>
            <Body>Gateway: {gatewayLabel || 'selected by control plane (when configured)'}</Body>
            <Body>Latency: {latencyLabel === '—' ? 'not measured by the control plane yet (honest).' : latencyLabel}</Body>
            {traffic && (traffic.rx > 0 || traffic.tx > 0) ? (
              <Body>Traffic (native counters): ↓ {formatBytes(traffic.rx)} · ↑ {formatBytes(traffic.tx)}{traffic.handshakeEpochMs ? ` · handshake ${new Date(traffic.handshakeEpochMs).toLocaleTimeString()}` : ''}</Body>
            ) : null}
            <Body>Leak/DNS/IPv6 checks: not run (honest).</Body>
          </Card>
        </Animated.View>
      </Screen>

      {sheetOpen ? (
        <View style={[StyleSheet.absoluteFill, {zIndex: 40}]}>
          <TouchableOpacity
            accessibilityLabel="Close quick actions"
            activeOpacity={1}
            style={{flex: 1, backgroundColor: colors.scrim}}
            onPress={() => setSheetOpen(false)}
          />
          <GestureDetector gesture={sheetGesture}>
            <Animated.View
              style={[
                styles.sheet,
                {backgroundColor: colors.header, borderColor: colors.border},
                sheetStyle,
              ]}>
              <View style={[styles.sheetHandle, {backgroundColor: colors.border}]} />
              <Text style={{color: colors.text, fontSize: 18, fontWeight: '800'}}>Quick actions</Text>
              <Button title="Open Network (RouteShift)" onPress={() => { setSheetOpen(false); navigation?.navigate('NetworkTab'); }} />
              <Button title="Open Security" variant="ghost" onPress={() => { setSheetOpen(false); navigation?.navigate('SecurityTab'); }} />
              <Button title="Refresh status" variant="ghost" onPress={() => { refreshStatus().catch(() => {}); refreshServerStatus().catch(() => {}); setSheetOpen(false); }} />
              <Button title="Close" variant="ghost" onPress={() => setSheetOpen(false)} />
            </Animated.View>
          </GestureDetector>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  centerWrap: {alignItems: 'center', marginTop: 26, marginBottom: 8},
  pulseRing: {
    position: 'absolute',
    top: 22,
    width: 248,
    height: 248,
    borderRadius: 124,
    borderWidth: 2,
  },
  outerRing: {
    position: 'absolute',
    top: 2,
    width: 288,
    height: 288,
    borderRadius: 144,
    borderWidth: 1,
  },
  centerButton: {
    width: 214,
    height: 214,
    borderRadius: 107,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.28,
    shadowRadius: 24,
    shadowOffset: {width: 0, height: 10},
    elevation: 8,
  },
  statsRow: {flexDirection: 'row'},
  stat: {flex: 1, alignItems: 'center'},
  statLabel: {fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', fontWeight: '700'},
  statValue: {fontSize: 15, fontWeight: '800', marginTop: 4},
  quickRow: {flexDirection: 'row', gap: 10, marginBottom: 4},
  chip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderRadius: 999,
    borderWidth: 1,
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 28,
  },
  sheetHandle: {
    width: 44,
    height: 5,
    borderRadius: 3,
    alignSelf: 'center',
    marginBottom: 14,
  },
});
