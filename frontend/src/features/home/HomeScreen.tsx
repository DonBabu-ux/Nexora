import React, {useEffect, useState} from 'react';
import {View, Text} from 'react-native';
import {api} from '../../lib/api';
import {vpn} from '../../lib/vpn';
import {useVpnStore} from '../../store/vpnStore';
import {Screen} from '../../components/common/Screen';
import {Card} from '../../components/cards/Card';
import {Title, Body, H2, Mono} from '../../components/common/Text';
import {Button} from '../../components/buttons/Button';
import {colors} from '../../theme';
import {ensureRegisteredDevice, findRegisteredDevice, loadOrCreateLocalKeys} from '../devices/deviceRegistration';

export default function HomeScreen() {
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
  async function checkDeviceStatus() {
    try {
      const keys = await loadOrCreateLocalKeys();
      const reg = await findRegisteredDevice(keys.wgPublicKey);
      setDeviceStatus(reg
        ? `Device registered (${reg.id.slice(-6)}).`
        : 'Device not registered yet — first Connect registers it with proof-of-possession.');
    } catch {
      setDeviceStatus('Device status unavailable (sign-in or Android native build required).');
    }
  }

  useEffect(() => {
    refreshStatus().catch(() => {});
    checkDeviceStatus().catch(() => {});
  }, []);

  async function onConnect() {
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
      // Do not claim connected until native reports it.
      const st = await vpn.getStatus();
      setState((st?.state as any) || 'CONNECTING');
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
        <Text style={{color:colors.accent, fontWeight:'700', fontSize:12, letterSpacing:1.5, marginBottom:8}}>NEXORA</Text>
        <Title>Connection</Title>
        <Body>Real WireGuard tunnel via Android VpnService. Private keys stay on-device. No fake connected state.</Body>
        <View style={{marginTop:18, padding:16, backgroundColor:'#0E1419', borderRadius:14, borderWidth:1, borderColor:colors.border}}>
          <Text style={{color:colors.textDim, fontSize:12}}>STATUS</Text>
          <Text style={{color:stateColor, fontSize:24, fontWeight:'700', marginTop:6}}>{state}</Text>
          <Body style={{marginTop:6}}>{connected ? 'Tunnel active (native-reported). Traffic routed through VPN interface.' : 'Not connected. Connect requires a provisioned gateway + registered device.'}</Body>
          {statusMsg ? <Mono style={{marginTop:8}}>{statusMsg}</Mono> : null}
          {lastError ? <Text style={{color:colors.danger, marginTop:10}}>{lastError}</Text> : null}
        </View>
        {connected ? (
          <Button title={busy ? 'Disconnecting...' : 'Disconnect'} onPress={onDisconnect} disabled={busy} variant="ghost" />
        ) : (
          <Button title={busy ? 'Connecting...' : 'Connect VPN'} onPress={onConnect} disabled={busy} />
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
