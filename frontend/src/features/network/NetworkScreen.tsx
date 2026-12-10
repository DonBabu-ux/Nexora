import React, {useEffect, useState} from 'react';
import {Text, TouchableOpacity, View} from 'react-native';
import {api} from '../../lib/api';
import {vpn} from '../../lib/vpn';
import {ensureRegisteredDevice} from '../devices/deviceRegistration';
import {Screen} from '../../components/common/Screen';
import {Card} from '../../components/cards/Card';
import {Title, Body, H2} from '../../components/common/Text';
import {Button} from '../../components/buttons/Button';
import {colors} from '../../theme';

type Gateway = {
  id: string; name: string; countryCode: string; countryName: string; city: string;
  status: string; agentOnline: boolean; hasWireGuardKey: boolean;
};

export default function NetworkScreen() {
  const [gateways, setGateways] = useState<Gateway[]>([]);
  const [netStatus, setNetStatus] = useState<any>(null);
  const [selectedCountry, setSelectedCountry] = useState<string>('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true); setErr('');
    try {
      const [gwRes, statusRes] = await Promise.all([
        api.get('/api/v1/servers', {auth: true}).catch(() => ({gateways: []})),
        api.get('/api/v1/network/status', {auth: true}).catch(() => null),
      ]);
      const list: Gateway[] = gwRes?.gateways || [];
      setGateways(list);
      setNetStatus(statusRes);
      if (!selectedCountry && list[0]) setSelectedCountry(list[0].countryCode);
    } catch (e: any) {
      setErr(e.message || 'Failed to load network');
    } finally { setLoading(false); }
  }

  useEffect(() => { load(); }, []);

  async function onGeoShift() {
    setBusy(true); setErr(''); setMsg('');
    try {
      if (!vpn.available()) throw new Error('VPN module available only on an Android native build.');
      if (!selectedCountry) throw new Error('Select a target country first.');
      const identity = await ensureRegisteredDevice();
      const res: any = await api.post('/api/v1/geoshift/rotation', {
        deviceId: identity.deviceId,
        clientPublicKey: identity.wgPublicKey,
        toCountry: selectedCountry,
      }, {auth: true});
      const config = String(res?.connection?.wireguardConfigTemplate || '').replace('<CLIENT_PRIVATE_KEY_ON_DEVICE>', identity.wgPrivateKey);
      if (!config || config.includes('<CLIENT_PRIVATE_KEY_ON_DEVICE>')) {
        throw new Error('Server returned an incomplete tunnel configuration.');
      }
      await vpn.connect(config);
      setMsg(`Switched toward ${res.currentCountry || selectedCountry}. Native tunnel (re)starting with the new gateway — check Home for confirmed state.`);
      await load();
    } catch (e: any) {
      setErr(e.message || 'GeoShift failed');
    } finally { setBusy(false); }
  }

  const countries = [...new Set(gateways.map((g) => g.countryCode))];

  return (
    <Screen>
      <Card>
        <Title>Network</Title>
        <Body>Gateway inventory and provisioning state come from the control plane. Latency is never fabricated.</Body>
        {err ? <Text style={{color: colors.danger, marginTop: 10}}>{err}</Text> : null}
        {msg ? <Text style={{color: colors.success, marginTop: 10}}>{msg}</Text> : null}
        <Body style={{marginTop: 10}}>
          Provisioned peer: {netStatus?.provisioned ? `yes (${netStatus.assignmentStatus || 'ACTIVE'})` : 'no'}
          {netStatus?.currentCountry ? ` · ${netStatus.currentCountry}${netStatus.currentCity ? ` (${netStatus.currentCity})` : ''}` : ''}
        </Body>
        <Body>Session: {netStatus?.sessionStatus || 'none'}</Body>
        <Button title={loading ? 'Refreshing…' : 'Refresh gateways'} variant="ghost" onPress={load} disabled={loading} />
      </Card>

      <Card>
        <H2>Gateways</H2>
        {gateways.length === 0 ? (
          <Body style={{marginTop: 8}}>No active gateways reported by the control plane.</Body>
        ) : gateways.map((g) => (
          <View key={g.id} style={{marginTop: 10, padding: 12, backgroundColor: '#0E1419', borderRadius: 12, borderWidth: 1, borderColor: colors.border}}>
            <Text style={{color: colors.text, fontWeight: '700'}}>{g.countryName} · {g.city}</Text>
            <Body style={{marginTop: 4}}>
              Agent: {g.agentOnline ? 'online' : 'offline'} · WireGuard key: {g.hasWireGuardKey ? 'configured' : 'missing'} · Status: {g.status}
            </Body>
          </View>
        ))}
      </Card>

      <Card>
        <H2>GeoShift</H2>
        <Body style={{marginTop: 6}}>
          Switch your provisioned peer to a gateway in another country. The old peer is revoked first and the new
          config is only issued after the new gateway confirms provisioning.
        </Body>
        <View style={{flexDirection: 'row', flexWrap: 'wrap', marginTop: 12}}>
          {countries.map((c) => (
            <TouchableOpacity
              key={c}
              onPress={() => setSelectedCountry(c)}
              style={{
                paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, marginRight: 8, marginBottom: 8,
                backgroundColor: c === selectedCountry ? colors.accent : 'transparent',
                borderWidth: 1, borderColor: c === selectedCountry ? colors.accent : colors.border,
              }}>
              <Text style={{color: c === selectedCountry ? '#1A0A10' : colors.text, fontWeight: '700'}}>{c}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <Button title={busy ? 'Switching…' : `Switch to ${selectedCountry || '…'}`} onPress={onGeoShift} disabled={busy || !selectedCountry} />
      </Card>
    </Screen>
  );
}
