import React, {useState} from 'react';
import {ScrollView, Text} from 'react-native';
import {api} from '../lib/api';
import {storage} from '../lib/storage';
import {Card, H1, Muted, Label, Input, Btn} from '../components/UI';

type Props = { navigation: any; onAuthed: () => void };

export default function SignupScreen({navigation, onAuthed}: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSignup() {
    setErr(''); setLoading(true);
    try {
      await api.post('/api/v1/auth/register', {email: email.trim(), password});
      const res: any = await api.post('/api/v1/auth/login', {email: email.trim(), password});
      await storage.setSession(res);
      onAuthed();
    } catch (e: any) { setErr(e.message || 'Sign up failed'); }
    finally { setLoading(false); }
  }

  return (
    <ScrollView style={{flex:1, backgroundColor:'#0a1014'}} contentContainerStyle={{padding:20}}>
      <Card>
        <Text style={{color:'#2dd4bf', fontWeight:'700', fontSize:12, letterSpacing:1.5, marginBottom:8}}>GET STARTED</Text>
        <H1>Create account</H1>
        <Muted>Start with Essential. Upgrade anytime.</Muted>
        {err ? <Text style={{color:'#fca5a5', marginTop:12}}>{err}</Text> : null}
        <Label>Email</Label>
        <Input value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@example.com" />
        <Label>Password (min 10 chars)</Label>
        <Input value={password} onChangeText={setPassword} secureTextEntry placeholder="Password" />
        <Btn title={loading ? 'Creating...' : 'Create account'} onPress={onSignup} disabled={loading} />
        <Btn title="Back to login" variant="ghost" onPress={() => navigation.navigate('Login')} />
      </Card>
      <Muted style={{textAlign:'center', marginTop:8}}>By continuing you agree to NEXORA Terms and Privacy Policy.</Muted>
    </ScrollView>
  );
}
