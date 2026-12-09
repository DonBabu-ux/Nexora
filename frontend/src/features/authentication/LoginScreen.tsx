import React, {useState} from 'react';
import {ScrollView, Text} from 'react-native';
import {api} from '../../lib/api';
import {useAuthStore} from '../../store/authStore';
import {Card} from '../../components/cards/Card';
import {Title, Body, Label} from '../../components/common/Text';
import {Input} from '../../components/inputs/Input';
import {Button} from '../../components/buttons/Button';
import {colors} from '../../theme';

export default function LoginScreen({navigation}: any) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const setSession = useAuthStore((s) => s.setSession);

  async function onLogin() {
    setErr(''); setLoading(true);
    try {
      const res: any = await api.post('/api/v1/auth/login', {email: email.trim(), password});
      await setSession({user: res.user, accessToken: res.accessToken, refreshToken: res.refreshToken});
    } catch (e: any) { setErr(e.message || 'Login failed'); }
    finally { setLoading(false); }
  }

  return (
    <ScrollView style={{flex:1, backgroundColor: colors.bg}} contentContainerStyle={{padding:20}}>
      <Card>
        <Text style={{color:colors.accent, fontWeight:'700', fontSize:12, letterSpacing:1.5, marginBottom:8}}>WELCOME BACK</Text>
        <Title>Log in</Title>
        <Body>Manage your plan, devices, and connection.</Body>
        {err ? <Text style={{color:'#fca5a5', marginTop:12}}>{err}</Text> : null}
        <Label>Email</Label>
        <Input value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@example.com" />
        <Label>Password</Label>
        <Input value={password} onChangeText={setPassword} secureTextEntry placeholder="Password" />
        <Button title={loading ? 'Logging in...' : 'Log in'} onPress={onLogin} disabled={loading} />
        <Button title="Create account" variant="ghost" onPress={() => navigation.navigate('Signup')} />
      </Card>
    </ScrollView>
  );
}
