import React, {useEffect, useState} from 'react';
import {ScrollView, View, Text, Linking} from 'react-native';
import {api} from '../lib/api';
import {CONFIG} from '../lib/config';
import {Card, H1, Muted, Btn} from '../components/UI';

type Plan = { code: string; name: string; currency: string; priceMinor: number; deviceLimit: number; active: boolean };

export default function PlansScreen() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const res: any = await api.get('/api/v1/plans');
        setPlans(((res.plans || []) as Plan[]).filter(p => p.active));
      } catch (e: any) { setErr(e.message); }
    })();
  }, []);

  async function buy(planCode: string) {
    setErr(''); setMsg(''); setBusy(planCode);
    try {
      const res: any = await api.post('/api/v1/payments/initialize', {planCode, callbackUrl: CONFIG.PAYSTACK_CALLBACK_URL}, {auth: true});
      if (res.authorizationUrl) {
        setMsg('Opening secure Paystack checkout...');
        await Linking.openURL(res.authorizationUrl);
      } else {
        setErr('No checkout URL returned. Check Paystack config.');
      }
    } catch (e: any) { setErr(e.message || 'Checkout failed'); }
    finally { setBusy(''); }
  }

  return (
    <ScrollView style={{flex:1, backgroundColor:'#0a1014'}} contentContainerStyle={{padding:20}}>
      <Card>
        <Text style={{color:'#2dd4bf', fontWeight:'700', fontSize:12, letterSpacing:1.5, marginBottom:8}}>BILLING</Text>
        <H1>Plans</H1>
        <Muted>Payments are verified server-side via Paystack webhooks. A plan activates only after verified confirmation.</Muted>
        {msg ? <Text style={{color:'#9be8da', marginTop:12}}>{msg}</Text> : null}
        {err ? <Text style={{color:'#fca5a5', marginTop:12}}>{err}</Text> : null}
      </Card>
      {plans.map(p => (
        <Card key={p.code}>
          <View style={{flexDirection:'row', justifyContent:'space-between', alignItems:'center'}}>
            <View style={{flex:1}}>
              <Text style={{color:'#ecf3f5', fontSize:20, fontWeight:'700'}}>{p.name}</Text>
              <Text style={{color:'#93a7b3', marginTop:4}}>{p.currency} {(Number(p.priceMinor||0)/100).toLocaleString()}/mo · up to {p.deviceLimit} device(s)</Text>
            </View>
          </View>
          {p.code === 'ESSENTIAL' ? (
            <Btn title="Included" variant="ghost" disabled />
          ) : (
            <Btn title={busy===p.code ? 'Redirecting...' : `Choose ${p.name}`} onPress={() => buy(p.code)} disabled={!!busy} />
          )}
        </Card>
      ))}
      <Muted style={{textAlign:'center', marginVertical:10}}>Currency is configured by the server (KES). Paystack handles secure checkout.</Muted>
    </ScrollView>
  );
}
