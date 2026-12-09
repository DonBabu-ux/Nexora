import React, {useEffect, useState} from 'react';
import {ScrollView, View, Text, Linking} from 'react-native';
import {api} from '../lib/api';
import {storage} from '../lib/storage';
import {vpn} from '../lib/vpn';
import {Card, H1, Muted, Btn} from '../components/UI';

export default function HomeScreen({navigation, onLogout}) {
  const [user, setUser] = useState(null);
  const [sub, setSub] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [vpnState, setVpnState] = useState('DISCONNECTED');
  const [sessionId, setSessionId] = useState(null);

  async function load() {
    setErr('');
    try {
      const me = await storage.getUser();
      setUser(me);
      const s = await api.get('/api/v1/subscriptions/me', {auth: true});
      setSub(s);
      if (vpn.available()) {
        const st = await vpn.getStatus();
        if (st?.state) setVpnState(st.state);
      }
    } catch (e) { setErr(e.message || 'Failed to load account'); }
  }

  useEffect(() => { load(); }, []);

  async function ensureKeys() {
    let keys = await storage.getUser().then(() => null);
    // store keys in AsyncStorage via direct keys
    const {default: AsyncStorage} = await import('@react-native-async-storage/async-storage');
    const priv = await AsyncStorage.getItem('nexora_wg_private');
    const pub = await AsyncStorage.getItem('nexora_wg_public');
    if (priv && pub) return {privateKey: priv, publicKey: pub};
    const kp = await vpn.generateKeyPair();
    await AsyncStorage.setItem('nexora_wg_private', kp.privateKey);
    await AsyncStorage.setItem('nexora_wg_public', kp.publicKey);
    return kp;
  }

  async function onConnect() {
    setErr(''); setBusy(true);
    try {
      if (!vpn.available()) throw new Error('VPN module available only on Android native build.');
      const keys = await ensureKeys();
      // Create a backend session and receive WireGuard config template
      const res = await api.post('/api/v1/connections/connect', {
        deviceId: (await getOrCreateDeviceId()),
        mode: 'everyday',
        clientPublicKey: keys.publicKey,
      }, {auth: true});
      const template = res.wireguardConfigTemplate || '';
      const config = template.replace('<CLIENT_PRIVATE_KEY_ON_DEVICE>', keys.privateKey);
      await vpn.connect(config);
      setSessionId(res?.session?.id || null);
      setVpnState('CONNECTED');
    } catch (e) {
      setErr(e.message || 'Connect failed');
      setVpnState('ERROR');
    } finally { setBusy(false); }
  }

  async function getOrCreateDeviceId() {
    const {default: AsyncStorage} = await import('@react-native-async-storage/async-storage');
    let id = await AsyncStorage.getItem('nexora_device_id');
    if (id) return id;
    // simple local device id; real registration uses /api/v1/devices with PoP proof.
    id = 'dev_' + Math.random().toString(36).slice(2, 12);
    await AsyncStorage.setItem('nexora_device_id', id);
    return id;
  }

  async function onDisconnect() {
    setErr(''); setBusy(true);
    try {
      if (vpn.available()) await vpn.disconnect();
      if (sessionId) await api.post(`/api/v1/connections/${sessionId}/disconnect`, {}, {auth: true}).catch(() => {});
      setVpnState('DISCONNECTED');
    } catch (e) { setErr(e.message || 'Disconnect failed'); }
    finally { setBusy(false); }
  }

  const plan = sub?.plan?.name || sub?.user?.planTier || 'Essential';
  const billing = sub?.user?.billingStatus || 'none';

  return (
    <ScrollView style={{flex:1, backgroundColor:'#0a1014'}} contentContainerStyle={{padding:20}}>
      <Card>
        <Text style={{color:'#2dd4bf', fontWeight:'700', fontSize:12, letterSpacing:1.5, marginBottom:8}}>NEXORA</Text>
        <H1>Secure connection</H1>
        <Muted>Real WireGuard tunnel via Android VpnService. Private keys are generated/stored on-device.</Muted>
        {err ? <Text style={{color:'#fca5a5', marginTop:12}}>{err}</Text> : null}
        <View style={{marginTop:18, padding:16, backgroundColor:'#0d171c', borderRadius:14, borderWidth:1, borderColor:'#22343f'}}>
          <Text style={{color:'#93a7b3', fontSize:12}}>STATUS</Text>
          <Text style={{color: vpnState==='CONNECTED' ? '#2dd4bf' : '#ecf3f5', fontSize:22, fontWeight:'700', marginTop:6}}>{vpnState}</Text>
          <Text style={{color:'#93a7b3', marginTop:6, fontSize:13}}>{vpnState==='CONNECTED' ? 'Tunnel active. Traffic routed through VPN interface.' : 'Not connected. No fake connected state.'}</Text>
        </View>
        {vpnState !== 'CONNECTED' ? (
          <Btn title={busy ? 'Connecting...' : 'Connect VPN'} onPress={onConnect} disabled={busy} />
        ) : (
          <Btn title={busy ? 'Disconnecting...' : 'Disconnect'} onPress={onDisconnect} disabled={busy} />
        )}
      </Card>

      <Card>
        <Text style={{color:'#ecf3f5', fontSize:18, fontWeight:'700', marginBottom:8}}>Account</Text>
        <Muted>Email: {sub?.user?.email || user?.email || '—'}</Muted>
        <Muted style={{marginTop:6}}>Plan: {plan} ({billing})</Muted>
        <Btn title="Plans & Billing" onPress={() => navigation.navigate('Plans')} />
        <Btn title="Refresh" variant="ghost" onPress={load} />
      </Card>

      <Card>
        <Btn title="Privacy policy" variant="ghost" onPress={() => Linking.openURL(api.baseUrl + '/api/v1/legal/privacy-policy')} />
        <Btn title="Log out" variant="ghost" onPress={onLogout} />
      </Card>
    </ScrollView>
  );
}
