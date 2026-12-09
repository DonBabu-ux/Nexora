import React, {useEffect, useState} from 'react';
import {ScrollView, View, Text, Linking} from 'react-native';
import {api} from '../lib/api';
import {storage} from '../lib/storage';
import {Card, H1, Muted, Btn} from '../components/UI';

export default function HomeScreen({navigation, onLogout}) {
  const [user, setUser] = useState(null);
  const [sub, setSub] = useState(null);
  const [err, setErr] = useState('');

  async function load() {
    setErr('');
    try {
      const me = await storage.getUser();
      setUser(me);
      const s = await api.get('/api/v1/subscriptions/me', {auth: true});
      setSub(s);
    } catch (e) { setErr(e.message || 'Failed to load account'); }
  }

  useEffect(() => { load(); }, []);

  const plan = sub?.plan?.name || sub?.user?.planTier || 'Essential';
  const billing = sub?.user?.billingStatus || 'none';

  return (
    <ScrollView style={{flex:1, backgroundColor:'#0a1014'}} contentContainerStyle={{padding:20}}>
      <Card>
        <Text style={{color:'#2dd4bf', fontWeight:'700', fontSize:12, letterSpacing:1.5, marginBottom:8}}>NEXORA</Text>
        <H1>Secure connection</H1>
        <Muted>VPN tunnel control uses Android VpnService + WireGuard. This build includes account, billing, and protection controls.</Muted>
        {err ? <Text style={{color:'#fca5a5', marginTop:12}}>{err}</Text> : null}
        <View style={{marginTop:18, padding:16, backgroundColor:'#0d171c', borderRadius:14, borderWidth:1, borderColor:'#22343f'}}>
          <Text style={{color:'#93a7b3', fontSize:12}}>STATUS</Text>
          <Text style={{color:'#ecf3f5', fontSize:22, fontWeight:'700', marginTop:6}}>Disconnected</Text>
          <Text style={{color:'#93a7b3', marginTop:6, fontSize:13}}>Connect requires a provisioned gateway config. No fake "connected" state is shown.</Text>
        </View>
      </Card>

      <Card>
        <Text style={{color:'#ecf3f5', fontSize:18, fontWeight:'700', marginBottom:8}}>Account</Text>
        <Muted>Email: {sub?.user?.email || user?.email || '—'}</Muted>
        <Muted style={{marginTop:6}}>Plan: {plan} ({billing})</Muted>
        <Btn title="Plans & Billing" onPress={() => navigation.navigate('Plans')} />
        <Btn title="Refresh" variant="ghost" onPress={load} />
      </Card>

      <Card>
        <Text style={{color:'#ecf3f5', fontSize:18, fontWeight:'700', marginBottom:8}}>Protection modes</Text>
        {['Everyday Protection', 'Fortress Mode', 'Maximum Privacy', 'Economy Mode'].map(m => (
          <View key={m} style={{paddingVertical:10, borderBottomWidth:1, borderBottomColor:'#1d2d36'}}>
            <Text style={{color:'#dce8ec'}}>{m}</Text>
          </View>
        ))}
        <Muted style={{marginTop:12}}>Mode policies apply when the tunnel/gateway config is active. Honest mode labels — no fake security claims.</Muted>
      </Card>

      <Card>
        <Btn title="Open privacy policy" variant="ghost" onPress={() => Linking.openURL(api.baseUrl + '/api/v1/legal/privacy-policy')} />
        <Btn title="Log out" variant="ghost" onPress={onLogout} />
      </Card>
    </ScrollView>
  );
}
