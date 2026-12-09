import React, {useState} from 'react';
import {ScrollView, Text} from 'react-native';
import {api} from '../lib/api';
import {storage} from '../lib/storage';
import {Card, H1, Muted, Label, Input, Btn} from '../components/UI';

type Props = { navigation: any; onAuthed: () => void };

export default function LoginScreen({navigation, onAuthed}: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  async function onLogin() {
    setErr(''); setLoading(true);
    try {
      const res: any = await api.post('/api/v1/auth/login', {email: email.trim(), password});
      await storage.setSession(res);
      onAuthed();
    } catch (e: any) { setErr(e.message || 'Login failed'); }
    finally { setLoading(false); }
  }

  return (
    <ScrollView style={{flex:1, backgroundColor:'#0a1014'}} contentContainerStyle={{padding:20}}>
      <Card>
        <Text style={{color:'#2dd4bf', fontWeight:'700', fontSize:12, letterSpacing:1.5, marginBottom:8}}>WELCOME BACK</Text>
        <H1>Log in</H1>
        <Muted>Manage your plan, devices, and connection.</Muted>
        {err ? <Text style={{color:'#fca5a5', marginTop:12}}>{err}</Text> : null}
        <Label>Email</Label>
        <Input value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@example.com" />
        <Label>Password</Label>
        <Input value={password} onChangeText={setPassword} secureTextEntry placeholder="Password" />
        <Btn title={loading ? 'Logging in...' : 'Log in'} onPress={onLogin} disabled={loading} />
        <Btn title="Create account" variant="ghost" onPress={() => navigation.navigate('Signup')} />
      </Card>
    </ScrollView>
  );
}
