import React, {useEffect, useState} from 'react';
import {View, Text, Linking} from 'react-native';
import {api} from '../../lib/api';
import {CONFIG} from '../../lib/config';
import {Screen} from '../../components/common/Screen';
import {Card} from '../../components/cards/Card';
import {Title, Body} from '../../components/common/Text';
import {Button} from '../../components/buttons/Button';
import {useAuthStore} from '../../store/authStore';
import {useTheme} from '../../theme/ThemeContext';

type Plan = { code: string; name: string; currency: string; priceMinor: number; deviceLimit: number; active: boolean };

export default function PlansScreen() {
  const colors = useTheme();
  const mode = useAuthStore((s) => s.mode);
  const isGuest = mode === 'guest';
  const [plans, setPlans] = useState<Plan[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => { (async () => {
    if (isGuest) { setPlans([]); return; }
    try { const res: any = await api.get('/api/v1/plans'); setPlans(((res.plans || []) as Plan[]).filter(p => p.active)); }
    catch (e: any) { setErr(e.message); }
  })(); }, [isGuest]);

  async function buy(planCode: string) {
    if (isGuest) {
      setErr('Sign in to choose a plan or complete checkout.');
      return;
    }
    setErr(''); setMsg(''); setBusy(planCode);
    try {
      const res: any = await api.post('/api/v1/payments/initialize', {planCode, callbackUrl: CONFIG.PAYSTACK_CALLBACK_URL}, {auth: true});
      if (res.authorizationUrl) { setMsg('Opening secure Paystack checkout...'); await Linking.openURL(res.authorizationUrl); }
      else setErr('No checkout URL returned. Check Paystack config.');
    } catch (e: any) { setErr(e.message || 'Checkout failed'); }
    finally { setBusy(''); }
  }

  return (
    <Screen>
      <Card>
        <Text style={{color:colors.accent, fontWeight:'700', fontSize:12, letterSpacing:1.5, marginBottom:8}}>BILLING</Text>
        <Title>Plans</Title>
        <Body>Payments are verified server-side via Paystack webhooks. A plan activates only after verified confirmation.</Body>
        {isGuest ? <Body style={{marginTop:8}}>Guest mode: sign in to view available plans and complete checkout.</Body> : null}
        {msg ? <Text style={{color:'#9be8da', marginTop:12}}>{msg}</Text> : null}
        {err ? <Text style={{color:'#fca5a5', marginTop:12}}>{err}</Text> : null}
      </Card>
      {plans.map(p => (
        <Card key={p.code}>
          <Text style={{color:colors.text, fontSize:20, fontWeight:'700'}}>{p.name}</Text>
          <Body style={{marginTop:4}}>{p.currency} {(Number(p.priceMinor||0)/100).toLocaleString()}/mo · up to {p.deviceLimit} device(s)</Body>
          {p.code === 'ESSENTIAL' ? <Button title="Included" variant="ghost" disabled /> : <Button title={busy===p.code ? 'Redirecting...' : `Choose ${p.name}`} onPress={() => buy(p.code)} disabled={!!busy} />}
        </Card>
      ))}
    </Screen>
  );
}
