import React, {useEffect, useState} from 'react';
import {Alert, Text, TextInput, TouchableOpacity, View} from 'react-native';
import {api} from '../../lib/api';
import {vpn} from '../../lib/vpn';
import {ensureRegisteredDevice} from '../devices/deviceRegistration';
import {Screen} from '../../components/common/Screen';
import {Card} from '../../components/cards/Card';
import {Title, Body, H2} from '../../components/common/Text';
import {Button} from '../../components/buttons/Button';
import {useAuthStore} from '../../store/authStore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {StarIcon} from '../../components/ui/AppIcon';
import {useTheme} from '../../theme/ThemeContext';

type Gateway = {
  id: string; name: string; label?: string; countryCode: string; countryName: string; city: string;
  status: string; agentOnline: boolean; hasWireGuardKey: boolean;
  ownership?: string; ownershipType?: string; registrationStatus?: string; selectable?: boolean;
  displayName?: string | null;
};

type Location = {id: string; country_name: string; city: string; country_code: string};

type PrivateGateway = {
  id: string; displayName?: string | null; label?: string; city?: string | null; countryName?: string | null;
  status: string; registrationStatus?: string; agentStatus?: string; lastAgentSeenAt?: string | null;
};

function Field({label, value, onChangeText, placeholder, keyboardType}: any) {
  const colors = useTheme();
  return (
    <View style={{marginTop: 10}}>
      <Text style={{color: colors.textMuted, fontSize: 13, marginBottom: 6}}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textDim}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType={keyboardType}
        style={{backgroundColor: colors.surfaceMuted, borderColor: colors.border, borderWidth: 1, color: colors.text, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15}}
      />
    </View>
  );
}

export default function NetworkScreen() {
  const colors = useTheme();
  const mode = useAuthStore((s) => s.mode);
  const isGuest = mode === 'guest';
  const [gateways, setGateways] = useState<Gateway[]>([]);
  const [netStatus, setNetStatus] = useState<any>(null);
  const [selectedCountry, setSelectedCountry] = useState<string>('');
  const [selectedGatewayId, setSelectedGatewayId] = useState<string>('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [locations, setLocations] = useState<Location[]>([]);
  const [privateGateways, setPrivateGateways] = useState<PrivateGateway[]>([]);
  const [pgBusy, setPgBusy] = useState(false);
  const [enrolSecret, setEnrolSecret] = useState('');
  const [pgForm, setPgForm] = useState({displayName: '', hostname: '', publicIp: '', wgPublicKey: '', locationId: ''});
  const [search, setSearch] = useState('');
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);

  async function persistList(key: string, ids: string[]) {
    try { await AsyncStorage.setItem(key, JSON.stringify(ids)); } catch { /* best effort */ }
  }

  async function toggleFavorite(id: string) {
    const next = favorites.includes(id) ? favorites.filter((x) => x !== id) : [...favorites, id];
    setFavorites(next);
    await persistList('kenya_konnect_favorite_gateways', next);
  }

  async function loadPrivate() {
    try {
      const res: any = await api.get('/api/v1/gateways/private', {auth: true});
      setPrivateGateways(res?.gateways || []);
    } catch { setPrivateGateways([]); }
  }

  async function load() {
    if (isGuest) {
      setGateways([]);
      setNetStatus(null);
      setPrivateGateways([]);
      setLoading(false);
      setErr('');
      return;
    }
    setLoading(true); setErr('');
    try {
      const [gwRes, statusRes, locRes] = await Promise.all([
        api.get('/api/v1/servers', {auth: true}).catch(() => ({gateways: []})),
        api.get('/api/v1/network/status', {auth: true}).catch(() => null),
        api.get('/api/v1/servers/locations', {auth: true}).catch(() => ({locations: []})),
      ]);
      const list: Gateway[] = gwRes?.gateways || [];
      setGateways(list);
      try {
        const [favRaw, recRaw] = await Promise.all([
          AsyncStorage.getItem('kenya_konnect_favorite_gateways'),
          AsyncStorage.getItem('kenya_konnect_recent_gateways'),
        ]);
        if (favRaw) setFavorites(JSON.parse(favRaw).filter((x: any) => typeof x === 'string'));
        if (recRaw) setRecentIds(JSON.parse(recRaw).filter((x: any) => typeof x === 'string'));
      } catch { /* favorites/recent are optional local prefs */ }
      setNetStatus(statusRes);
      const locs: Location[] = locRes?.locations || [];
      setLocations(locs);
      setPgForm((f) => ({...f, locationId: f.locationId || locs[0]?.id || ''}));
      if (!selectedCountry && list[0]) setSelectedCountry(list[0].countryCode);
      await loadPrivate();
    } catch (e: any) {
      setErr(e.message || 'Failed to load network');
    } finally { setLoading(false); }
  }

  useEffect(() => { load(); }, []);

  async function onGeoShift() {
    if (isGuest) {
      setErr('Sign in to switch gateways and start a connection.');
      return;
    }
    setBusy(true); setErr(''); setMsg('');
    try {
      if (!vpn.available()) throw new Error('VPN module available only on an Android native build.');
      if (!selectedCountry && !selectedGatewayId) throw new Error('Select a target gateway first.');
      const identity = await ensureRegisteredDevice();
      const selectedGateway = gateways.find((g) => g.id === selectedGatewayId);
      const res: any = await api.post('/api/v1/geoshift/rotation', {
        deviceId: identity.deviceId,
        clientPublicKey: identity.wgPublicKey,
        toCountry: selectedGateway?.countryCode || selectedCountry,
        ...(selectedGatewayId ? {gatewayId: selectedGatewayId} : {}),
      }, {auth: true});
      const config = String(res?.connection?.wireguardConfigTemplate || '').replace('<CLIENT_PRIVATE_KEY_ON_DEVICE>', identity.wgPrivateKey);
      if (!config || config.includes('<CLIENT_PRIVATE_KEY_ON_DEVICE>')) {
        throw new Error('Server returned an incomplete tunnel configuration.');
      }
      await vpn.connect(config);
      if (selectedGatewayId) {
        const nextRecent = [selectedGatewayId, ...recentIds.filter((x) => x !== selectedGatewayId)].slice(0, 5);
        setRecentIds(nextRecent);
        await persistList('kenya_konnect_recent_gateways', nextRecent);
      }
      setMsg(`Switched toward ${res.currentCountry || selectedCountry}. Native tunnel (re)starting with the new gateway — check Home for confirmed state.`);
      await load();
    } catch (e: any) {
      setErr(e.message || 'GeoShift failed');
    } finally { setBusy(false); }
  }

  async function onCreatePrivateGateway() {
    setPgBusy(true); setErr(''); setMsg(''); setEnrolSecret('');
    try {
      const res: any = await api.post('/api/v1/gateways/private', {
        displayName: pgForm.displayName.trim(),
        hostname: pgForm.hostname.trim(),
        publicIp: pgForm.publicIp.trim(),
        wgPublicKey: pgForm.wgPublicKey.trim(),
        locationId: pgForm.locationId,
      }, {auth: true});
      setEnrolSecret(String(res.enrollmentSecret || ''));
      setMsg('Private gateway created (pending verification). Install the agent on that host with this one-time enrolment secret — it is shown only now:');
      setPgForm({displayName: '', hostname: '', publicIp: '', wgPublicKey: '', locationId: pgForm.locationId});
      await loadPrivate();
    } catch (e: any) {
      setErr(e.message || 'Failed to register private gateway');
    } finally { setPgBusy(false); }
  }

  function confirmRevoke(g: PrivateGateway) {
    Alert.alert('Revoke private gateway?', 'Its agent credential will be revoked and its peers removed. This cannot be undone.', [
      {text: 'Cancel', style: 'cancel'},
      {text: 'Revoke', style: 'destructive', onPress: async () => {
        try {
          await api.delete(`/api/v1/gateways/private/${g.id}`, {auth: true});
          await loadPrivate();
        } catch (e: any) { setErr(e.message || 'Revoke failed'); }
      }},
    ]);
  }

  const countries = [...new Set(gateways.map((g) => g.countryCode))];
  const filteredGateways = search.trim()
    ? gateways.filter((g) => `${g.countryName} ${g.city} ${g.label || ''}`.toLowerCase().includes(search.trim().toLowerCase()))
    : gateways;
  const recentGateways = recentIds.map((id) => gateways.find((g) => g.id === id)).filter(Boolean) as Gateway[];
  const ownershipOf = (g: Gateway) => g.ownershipType || g.ownership || 'managed';

  return (
    <Screen>
      <Card>
        <Title>Network</Title>
        <Body>RouteShift gateway inventory and provisioning state come from the control plane. Latency is never fabricated.</Body>
        {err ? <Text style={{color: colors.danger, marginTop: 10}}>{err}</Text> : null}
        {msg ? <Text style={{color: colors.success, marginTop: 10}}>{msg}</Text> : null}
        <Body style={{marginTop: 10}}>
          Provisioned peer: {netStatus?.provisioned ? `yes (${netStatus.assignmentStatus || 'ACTIVE'})` : 'no'}
          {netStatus?.currentCountry ? ` · ${netStatus.currentCountry}${netStatus.currentCity ? ` (${netStatus.currentCity})` : ''}` : ''}
        </Body>
        <Body>Session: {netStatus?.sessionStatus || 'none'}</Body>
        {isGuest ? (
          <Body style={{marginTop:10}}>Guest mode: gateway inventory and switching require a signed-in account.</Body>
        ) : null}
        <Button title={loading ? 'Refreshing…' : 'Refresh gateways'} variant="ghost" onPress={load} disabled={loading || isGuest} />
      </Card>

      <Card>
        <H2>Gateways</H2>
        {!isGuest ? (
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search country or city…"
            placeholderTextColor={colors.textDim}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Search gateways by country or city"
            style={{marginTop: 12, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, color: colors.text, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15}}
          />
        ) : null}
        {recentGateways.length > 0 ? (
          <View style={{marginTop: 12}}>
            <Text style={{color: colors.textMuted, fontSize: 13, fontWeight: '600'}}>Recently used</Text>
            <View style={{flexDirection: 'row', flexWrap: 'wrap', marginTop: 8}}>
              {recentGateways.map((g) => (
                <TouchableOpacity key={g.id} onPress={() => { setSelectedGatewayId(g.id); setSelectedCountry(g.countryCode); }}
                  style={{paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, marginRight: 8, marginBottom: 8, borderWidth: 1, borderColor: selectedGatewayId === g.id ? colors.accent : colors.border, backgroundColor: selectedGatewayId === g.id ? colors.accent : 'transparent'}}>
                  <Text style={{color: selectedGatewayId === g.id ? colors.onAccent : colors.text, fontWeight: '600'}}>{g.countryName} — {g.city}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ) : null}
        {filteredGateways.length === 0 ? (
          <Body style={{marginTop: 8}}>No active gateways reported by the control plane.</Body>
        ) : filteredGateways.map((g) => {
          const selected = selectedGatewayId === g.id;
          const own = ownershipOf(g);
          return (
            <TouchableOpacity
              key={g.id}
              accessibilityRole="button"
              accessibilityLabel={`Select ${g.label || `${g.countryName} ${g.city}`}`}
              disabled={isGuest || g.selectable === false}
              onPress={() => { setSelectedGatewayId(selected ? '' : g.id); setSelectedCountry(g.countryCode); }}
              style={{marginTop: 10, padding: 12, backgroundColor: colors.surfaceMuted, borderRadius: 12, borderWidth: 1, borderColor: selected ? colors.accent : colors.border}}>
              <View style={{flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'}}>
                <Text style={{color: colors.text, fontWeight: '700', flex: 1}}>{g.label || `${g.countryName} · ${g.city}`}</Text>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={favorites.includes(g.id) ? 'Remove from favourites' : 'Add to favourites'} hitSlop={8} onPress={() => toggleFavorite(g.id)}>
                  <StarIcon size={19} color={favorites.includes(g.id) ? colors.warn : colors.textDim} filled={favorites.includes(g.id)} />
                </TouchableOpacity>
              </View>
              <Body style={{marginTop: 4}}>
                {own === 'private' ? 'My private gateway' : 'Kenya Konnect managed'} · Agent: {g.agentOnline ? 'online' : 'offline'} · WireGuard key: {g.hasWireGuardKey ? 'configured' : 'missing'} · Status: {g.status}
                {g.registrationStatus && g.registrationStatus !== 'verified' ? ` · ${g.registrationStatus}` : ''}
              </Body>
            </TouchableOpacity>
          );
        })}
      </Card>

      <Card>
        <H2>GeoShift</H2>
        <Body style={{marginTop: 6}}>
          Switch your provisioned peer to the selected gateway. The new peer is provisioned and confirmed first;
          only then is the old peer revoked and the new config issued.
        </Body>
        <View style={{flexDirection: 'row', flexWrap: 'wrap', marginTop: 12}}>
          {countries.map((c) => (
            <TouchableOpacity
              key={c}
              onPress={() => { setSelectedCountry(c); setSelectedGatewayId(''); }}
              style={{
                paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, marginRight: 8, marginBottom: 8,
                backgroundColor: c === selectedCountry && !selectedGatewayId ? colors.accent : 'transparent',
                borderWidth: 1, borderColor: c === selectedCountry && !selectedGatewayId ? colors.accent : colors.border,
              }}>
              <Text style={{color: c === selectedCountry && !selectedGatewayId ? colors.onAccent : colors.text, fontWeight: '700'}}>{c}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <Button title={busy ? 'Switching…' : `Switch gateway`} onPress={onGeoShift} disabled={busy || isGuest || (!selectedCountry && !selectedGatewayId)} />
      </Card>

      {!isGuest ? (
        <Card>
          <H2>My private gateways</H2>
          <Body style={{marginTop: 6}}>
            Register infrastructure you control. It becomes selectable only after the agent enrols and is verified.
            Other users never see your private gateways.
          </Body>
          {privateGateways.length === 0 ? (
            <Body style={{marginTop: 8}}>No private gateways registered yet.</Body>
          ) : privateGateways.map((g) => (
            <View key={g.id} style={{marginTop: 10, padding: 12, backgroundColor: colors.surfaceMuted, borderRadius: 12, borderWidth: 1, borderColor: colors.border}}>
              <Text style={{color: colors.text, fontWeight: '700'}}>{g.displayName || g.label || 'My Private Gateway'}</Text>
              <Body style={{marginTop: 4}}>
                Status: {g.registrationStatus || g.status} · Agent: {g.agentStatus || 'unknown'} · {g.countryName || ''}{g.city ? ` — ${g.city}` : ''}
              </Body>
              <Button title="Revoke gateway" variant="danger" disabled={g.registrationStatus === 'revoked'} onPress={() => confirmRevoke(g)} />
            </View>
          ))}
          <Field label="Display name" value={pgForm.displayName} onChangeText={(v: string) => setPgForm({...pgForm, displayName: v})} placeholder="My Private Gateway" />
          <Field label="Hostname or public IP host" value={pgForm.hostname} onChangeText={(v: string) => setPgForm({...pgForm, hostname: v})} placeholder="gw.example.com" />
          <Field label="Public IP" value={pgForm.publicIp} onChangeText={(v: string) => setPgForm({...pgForm, publicIp: v})} placeholder="203.0.113.10" keyboardType="decimal-pad" />
          <Field label="Gateway WireGuard public key" value={pgForm.wgPublicKey} onChangeText={(v: string) => setPgForm({...pgForm, wgPublicKey: v})} placeholder="44-character base64 key" />
          {locations.length > 0 ? (
            <View style={{marginTop: 10}}>
              <Text style={{color: colors.textMuted, fontSize: 13, marginBottom: 6}}>Claimed location (owner-supplied)</Text>
              <View style={{flexDirection: 'row', flexWrap: 'wrap'}}>
                {locations.map((l) => (
                  <TouchableOpacity
                    key={l.id}
                    onPress={() => setPgForm({...pgForm, locationId: l.id})}
                    style={{paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, marginRight: 8, marginBottom: 8, backgroundColor: pgForm.locationId === l.id ? colors.accent : 'transparent', borderWidth: 1, borderColor: pgForm.locationId === l.id ? colors.accent : colors.border}}>
                    <Text style={{color: pgForm.locationId === l.id ? colors.onAccent : colors.text, fontWeight: '600'}}>{l.country_name} — {l.city}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : null}
          {enrolSecret ? (
            <View style={{marginTop: 12, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceMuted}}>
              <Text style={{color: colors.text, fontWeight: '700'}}>One-time enrolment secret (shown once)</Text>
              <Text selectable style={{color: colors.accentSoft, marginTop: 6}}>{enrolSecret}</Text>
              <Body style={{marginTop: 6}}>Set it as ENROLLMENT_SECRET in the gateway agent env, then start the agent. It expires soon and is single-use.</Body>
            </View>
          ) : null}
          <Button title={pgBusy ? 'Registering…' : 'Register private gateway'} disabled={pgBusy || !pgForm.displayName.trim() || !pgForm.hostname.trim() || !pgForm.publicIp.trim() || !pgForm.wgPublicKey.trim() || !pgForm.locationId} onPress={onCreatePrivateGateway} />
        </Card>
      ) : null}
    </Screen>
  );
}
