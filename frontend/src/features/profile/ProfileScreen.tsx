import React, {useEffect, useState} from 'react';
import {Text} from 'react-native';
import {api} from '../../lib/api';
import {storage} from '../../lib/storage';
import {useAuthStore} from '../../store/authStore';
import {Screen} from '../../components/common/Screen';
import {Card} from '../../components/cards/Card';
import {Title, Body, H2} from '../../components/common/Text';
import {Button} from '../../components/buttons/Button';
import {colors} from '../../theme';

export default function ProfileScreen({navigation}: any) {
  const logout = useAuthStore((s) => s.logout);
  const [me, setMe] = useState<any>(null);
  const [err, setErr] = useState('');

  useEffect(() => { (async () => {
    try { setMe(await api.get('/api/v1/subscriptions/me', {auth:true})); }
    catch (e:any) { setErr(e.message || 'Failed to load profile'); }
  })(); }, []);

  return (
    <Screen>
      <Card>
        <Title>Profile</Title>
        {err ? <Text style={{color:'#fca5a5', marginTop:8}}>{err}</Text> : null}
        <Body style={{marginTop:10}}>Email: {me?.user?.email || '—'}</Body>
        <Body>Plan: {me?.plan?.name || me?.user?.planTier || 'Essential'} ({me?.user?.billingStatus || 'none'})</Body>
      </Card>
      <Card>
        <H2>Account & billing</H2>
        <Button title="Plans & Billing" onPress={() => navigation.getParent()?.navigate('Plans')} />
        <Button title="Refresh" variant="ghost" onPress={async () => { try { setMe(await api.get('/api/v1/subscriptions/me', {auth:true})); } catch(e:any){ setErr(e.message);} }} />
      </Card>
      <Card>
        <H2>Devices / Settings</H2>
        <Body>Device management, PrivateSphere, DataSense settings, and legal pages will be wired as features are implemented.</Body>
      </Card>
      <Card>
        <Button title="Log out" variant="danger" onPress={logout} />
      </Card>
    </Screen>
  );
}
