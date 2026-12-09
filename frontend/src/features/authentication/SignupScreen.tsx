import React, {useState} from 'react';
import {ScrollView, Text} from 'react-native';
import {api} from '../../lib/api';
import {useAuthStore} from '../../store/authStore';
import {Card} from '../../components/cards/Card';
import {Title, Body, Label} from '../../components/common/Text';
import {Input} from '../../components/inputs/Input';
import {Button} from '../../components/buttons/Button';
import {colors} from '../../theme';

export default function SignupScreen({navigation}: any) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const setSession = useAuthStore((s) => s.setSession);

  async function onSignup() {
    setErr(''); setLoading(true);
    try {
      await api.post('/api/v1/auth/register', {email: email.trim(), password});
      const res: any = await api.post('/api/v1/auth/login', {email: email.trim(), password});
      await setSession({user: res.user, accessToken: res.accessToken, refreshToken: res.refreshToken});
    } catch (e: any) { setErr(e.message || 'Sign up failed'); }
    finally { setLoading(false); }
  }

  return (
    <ScrollView style={{flex:1, backgroundColor: colors.bg}} contentContainerStyle={{padding:20}}>
      <Card>
        <Text style={{color:colors.accent, fontWeight:'700', fontSize:12, letterSpacing:1.5, marginBottom:8}}>GET STARTED</Text>
        <Title>Create account</Title>
        <Body>Start with Essential. Upgrade anytime.</Body>
        {err ? <Text style={{color:'#fca5a5', marginTop:12}}>{err}</Text> : null}
        <Label>Email</Label>
        <Input value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@example.com" />
        <Label>Password (min 10 chars)</Label>
        <Input value={password} onChangeText={setPassword} secureTextEntry placeholder="Password" />
        <Button title={loading ? 'Creating...' : 'Create account'} onPress={onSignup} disabled={loading} />
        <Button title="Back to login" variant="ghost" onPress={() => navigation.navigate('Login')} />
      </Card>
      <Body style={{textAlign:'center', marginTop:8}}>By continuing you agree to NEXORA Terms and Privacy Policy.</Body>
    </ScrollView>
  );
}
