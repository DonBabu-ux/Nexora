import React, {useCallback, useEffect, useState} from 'react';
import {useFocusEffect} from '@react-navigation/native';
import {View, Text} from 'react-native';
import {api} from '../../lib/api';
import {vpn} from '../../lib/vpn';
import {useVpnStore} from '../../store/vpnStore';
import {Screen} from '../../components/common/Screen';
import {Card} from '../../components/cards/Card';
import {Title, Body, H2, Mono} from '../../components/common/Text';
import {Button} from '../../components/buttons/Button';
import {useAuthStore} from '../../store/authStore';
import {colors} from '../../theme';
import {ensureRegisteredDevice, findRegisteredDevice, loadOrCreateLocalKeys} from '../devices/deviceRegistration';

export default function HomeScreen() {
  const mode = useAuthStore((s) => s.mode);
  const logout = useAuthStore((s) => s.logout);
  const isGuest = mode === 'guest';
  const {state, setState, setSessionId, setError, sessionId, lastError} = useVpnStore();
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [deviceStatus, setDeviceStatus] = useState('Device registration not checked yet.');

  async function refreshStatus() {
    if (!vpn.available()) { setStatusMsg('Native VPN module unavailable (Android build required).'); return; }
    const st = await vpn.getStatus();
    if (st?.state) setState(st.state as any);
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
    } catch (e: any) {
      setError(e.message || 'Connect failed');
      setState('ERROR');
    } finally { setBusy(false); }
  }

  async function onDisconnect() {
    setBusy(true); setError(null);
    try {
      if (vpn.available()) await vpn.disconnect();
      if (sessionId) await api.post(`/api/v1/connections/${sessionId}/disconnect`, {}, {auth: true}).catch(() => {});
      setState('DISCONNECTED');
    } catch (e: any) { setError(e.message || 'Disconnect failed'); }
    finally { setBusy(false); }
  }

  const connected = state === 'CONNECTED';
  const stateColor = connected ? colors.success : state === 'ERROR' ? colors.danger : state === 'CONNECTING' || state === 'RECONNECTING' ? colors.warn : colors.textMuted;

  return (
    <Screen>
      <Card>
        <Text style={{color:colors.accent, fontWeight:'700', fontSize:12, letterSpacing:1.5, marginBottom:8}}>KENYA KONNECT</Text>
        <Title>Connection</Title>
        <Body>Real WireGuard tunnel via Android VpnService. Private keys stay on-device. No fake connected state.</Body>
        <View style={{marginTop:18, padding:16, backgroundColor:'#0E1419', borderRadius:14, borderWidth:1, borderColor:colors.border}}>
          <Text style={{color:colors.textDim, fontSize:12}}>STATUS</Text>
          <Text style={{color:stateColor, fontSize:24, fontWeight:'700', marginTop:6}}>{state}</Text>
          <Body style={{marginTop:6}}>{connected ? 'Tunnel active with confirmed WireGuard handshake (native-reported). Traffic routed through VPN interface.' : 'Not connected. Connect requires a provisioned gateway + registered device.'}</Body>
          {statusMsg ? <Mono style={{marginTop:8}}>{statusMsg}</Mono> : null}
          {lastError ? <Text style={{color:colors.danger, marginTop:10}}>{lastError}</Text> : null}
        </View>
        {isGuest ? (
          <View style={{marginTop:14, padding:14, borderRadius:14, borderWidth:1, borderColor:colors.border, backgroundColor:'#0E1419'}}>
            <Text style={{color:colors.text, fontWeight:'700'}}>Guest mode</Text>
            <Body style={{marginTop:6}}>You are browsing without an account. VPN connections, device registration and billing require sign-in.</Body>
            <Button title="Sign in or create account" onPress={() => { logout().catch(() => {}); }} />
          </View>
        ) : null}
        {connected ? (
          <Button title={busy ? 'Disconnecting...' : 'Disconnect'} onPress={onDisconnect} disabled={busy} variant="ghost" />
        ) : (
          <Button title={busy ? 'Connecting...' : 'Connect VPN'} onPress={onConnect} disabled={busy || isGuest} />
        )}
        <Button title="Refresh status" onPress={() => { refreshStatus().catch(() => {}); checkDeviceStatus().catch(() => {}); }} variant="ghost" />
      </Card>
      <Card>
        <H2>Quick status</H2>
        <Body style={{marginTop:8}}>Mode: Everyday Protection (default)</Body>
        <Body>Protocol: WireGuard</Body>
        <Body>{deviceStatus}</Body>
        <Body>Gateway: selected by control plane (when configured)</Body>
        <Body>Leak/DNS/IPv6 checks: not run (honest).</Body>
      </Card>
    </Screen>
  );
}
