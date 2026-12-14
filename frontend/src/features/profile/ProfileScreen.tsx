import React, {useCallback, useEffect, useState} from 'react';
import {Alert, Text, View} from 'react-native';
import {api} from '../../lib/api';
import {useAuthStore} from '../../store/authStore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {BellIcon, CardIcon, ClockIcon, SmartphoneIcon, SunIcon, MoonIcon} from '../../components/ui/AppIcon';
import {Screen} from '../../components/common/Screen';
import {Card} from '../../components/cards/Card';
import {Title, Body, H2} from '../../components/common/Text';
import {Button} from '../../components/buttons/Button';
import {useTheme, useThemeMode} from '../../theme/ThemeContext';
import {
  clearLocalDeviceIdentity,
  forgetStoredDeviceId,
  getStoredDeviceId,
  listMyDevices,
  type RegisteredDevice,
} from '../devices/deviceRegistration';

export default function ProfileScreen({navigation}: any) {
  const colors = useTheme();
  const {mode: themeMode, toggleMode} = useThemeMode();
  const mode = useAuthStore((s) => s.mode);
  const isGuest = mode === 'guest';
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const [me, setMe] = useState<any>(null);
  const [devices, setDevices] = useState<RegisteredDevice[]>([]);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busyId, setBusyId] = useState('');
  const [history, setHistory] = useState<any[]>([]);
  const [notificationsOn, setNotificationsOn] = useState(true);
  const [language, setLanguage] = useState<'en' | 'sw'>('en');

  const loadAll = useCallback(async () => {
    if (isGuest) {
      setMe(null);
      setDevices([]);
      setErr('');
      return;
    }
    setErr('');
    try {
      const [meRes, devs, histRes, notifRaw, langRaw] = await Promise.all([
        api.get('/api/v1/subscriptions/me', {auth: true}).catch(() => null),
        listMyDevices().catch(() => [] as RegisteredDevice[]),
        api.get('/api/v1/connections/history?limit=10', {auth: true}).catch(() => ({sessions: []})),
        AsyncStorage.getItem('kenya_konnect_notifications').catch(() => null),
        AsyncStorage.getItem('kenya_konnect_language').catch(() => null),
      ]);
      setHistory(((histRes as any)?.sessions || []) as any[]);
      if (notifRaw !== null) setNotificationsOn(notifRaw === 'on');
      if (langRaw === 'sw' || langRaw === 'en') setLanguage(langRaw);
      setMe(meRes);
      setDevices(devs);
    } catch (e: any) {
      setErr(e.message || 'Failed to load profile');
    }
  }, [isGuest]);

  useEffect(() => { loadAll(); }, [loadAll]);

  async function onRevoke(device: RegisteredDevice) {
    Alert.alert(
      'Revoke device?',
      'This device will no longer be authorized to connect, and its sessions will be revoked.',
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Revoke',
          style: 'destructive',
          onPress: async () => {
            setBusyId(device.id); setErr(''); setMsg('');
            try {
              await api.post(`/api/v1/devices/${device.id}/revoke`, {}, {auth: true});
              const storedId = await getStoredDeviceId();
              if (storedId === device.id) await forgetStoredDeviceId();
              setMsg('Device revoked.');
              await loadAll();
            } catch (e: any) {
              setErr(e.message || 'Revoke failed');
            } finally { setBusyId(''); }
          },
        },
      ],
    );
  }

  function onResetIdentity() {
    Alert.alert(
      'Reset local device identity?',
      'Local keys on this device will be deleted. The server-side device record remains until revoked. The next Connect will generate a new identity and register it.',
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Reset identity',
          style: 'destructive',
          onPress: async () => {
            setErr(''); setMsg('');
            try {
              await clearLocalDeviceIdentity();
              setMsg('Local device identity cleared. It will be regenerated on next Connect.');
            } catch (e: any) {
              setErr(e.message || 'Reset failed');
            }
          },
        },
      ],
    );
  }

  if (isGuest) {
    return (
      <Screen>
        <Card>
          <Title>Guest session</Title>
          <Body style={{marginTop:8}}>
            You are browsing Kenya Konnect without an account. Account details, registered devices,
            subscriptions and billing require sign-in.
          </Body>
          <Button title="Create account" onPress={() => { logout().catch(() => {}); }} />
          <Button title="Log in" variant="ghost" onPress={() => { logout().catch(() => {}); }} />
        </Card>
        <Card>
          <Button title="Exit guest mode" variant="danger" onPress={() => { logout().catch(() => {}); }} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <Card>
        <Title>Profile</Title>
        {err ? <Text style={{color:'#fca5a5', marginTop:8}}>{err}</Text> : null}
        {msg ? <Text style={{color:'#9be8da', marginTop:8}}>{msg}</Text> : null}
        {me?.user?.displayName || user?.displayName ? <Body style={{marginTop:10}}>Name: {me?.user?.displayName || user?.displayName}</Body> : null}
        <Body style={{marginTop:10}}>Email: {me?.user?.email || user?.email || '—'}</Body>
        <Body>Plan: {me?.plan?.name || me?.user?.planTier || 'Essential'} ({me?.user?.billingStatus || 'none'})</Body>
      </Card>
      <Card>
        <View style={{flexDirection: 'row', alignItems: 'center', gap: 8}}>
          {themeMode === 'dark' ? <MoonIcon size={19} color={colors.accent} /> : <SunIcon size={19} color={colors.accent} />}
          <H2>Appearance</H2>
        </View>
        <Body style={{marginTop:6}}>Theme: {themeMode === 'dark' ? 'Dark' : 'Light'}</Body>
        <Button title={themeMode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} variant="ghost" onPress={() => { toggleMode().catch(() => {}); }} />
        <View style={{flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14}}>
          <BellIcon size={18} color={colors.textMuted} />
          <Body>Notifications preference: {notificationsOn ? 'On (local)' : 'Off (local)'}</Body>
        </View>
        <Button
          title={notificationsOn ? 'Turn local notification preference off' : 'Turn local notification preference on'}
          variant="ghost"
          onPress={async () => {
            const next = !notificationsOn;
            setNotificationsOn(next);
            try { await AsyncStorage.setItem('kenya_konnect_notifications', next ? 'on' : 'off'); } catch { /* best effort */ }
          }}
        />
        <Body style={{marginTop: 6}}>
          Language: {language === 'sw' ? 'Kiswahili (greeting)' : 'English'} — full interface translation is planned; the preference currently localises the Home greeting.
        </Body>
        <Button
          title={language === 'sw' ? 'Use English greeting' : 'Use Kiswahili greeting'}
          variant="ghost"
          onPress={async () => {
            const next = language === 'sw' ? 'en' : 'sw';
            setLanguage(next as 'en' | 'sw');
            try { await AsyncStorage.setItem('kenya_konnect_language', next); } catch { /* best effort */ }
          }}
        />
      </Card>
      <Card>
        <View style={{flexDirection: 'row', alignItems: 'center', gap: 8}}>
          <CardIcon size={19} color={colors.accent} />
          <H2>Account & billing</H2>
        </View>
        <Button title="Plans & Billing" onPress={() => navigation.getParent()?.navigate('Plans')} />
        <Button title="Refresh" variant="ghost" onPress={loadAll} />
      </Card>
      <Card>
        <View style={{flexDirection: 'row', alignItems: 'center', gap: 8}}>
          <ClockIcon size={19} color={colors.accent} />
          <H2>Connection history</H2>
        </View>
        {history.length === 0 ? (
          <Body style={{marginTop:6}}>No recorded sessions yet. Sessions appear here after your first connect.</Body>
        ) : history.map((s: any) => (
          <Body key={s.id} style={{marginTop:6}}>
            {s.countryName || s.countryCode || 'Gateway'} · {s.status} · {s.startedAt ? new Date(s.startedAt).toLocaleString() : ''}
          </Body>
        ))}
      </Card>
      <Card>
        <View style={{flexDirection: 'row', alignItems: 'center', gap: 8}}>
          <SmartphoneIcon size={19} color={colors.accent} />
          <H2>Devices</H2>
        </View>
        <Body style={{marginTop:6}}>
          Devices registered to your account. Only public keys are stored server-side.
        </Body>
        {devices.length === 0 ? (
          <Body style={{marginTop:10}}>No devices registered yet. Connect from Home to register this device.</Body>
        ) : (
          devices.map((d) => (
            <Card key={d.id} style={{marginTop:12, marginBottom:0, padding:14}}>
              <Text style={{color:colors.text, fontWeight:'700'}}>
                {d.deviceLabel || 'Android device'} · {d.platform || 'android'}
              </Text>
              <Body style={{marginTop:4}}>Status: {d.status || 'unknown'}</Body>
              <Body>
                Key:{' '}
                {d.activePublicKey?.publicKey
                  ? `${d.activePublicKey.publicKey.slice(0, 8)}…`
                  : 'none (revoked)'}
              </Body>
              <Body>ID: …{d.id.slice(-6)}</Body>
              {d.status === 'active' ? (
                <Button
                  title={busyId === d.id ? 'Revoking…' : 'Revoke device'}
                  variant="danger"
                  disabled={busyId === d.id}
                  onPress={() => onRevoke(d)}
                />
              ) : null}
            </Card>
          ))
        )}
        <Button title="Reset local device identity" variant="ghost" onPress={onResetIdentity} />
      </Card>
      <Card>
        <H2>About Kenya Konnect</H2>
        <Body style={{marginTop:6}}>Kenya Konnect · VPN • Secure • Global</Body>
        <Body>App version 0.1.8 (build 5) · RouteShift hybrid gateway model</Body>
        <Button title="About this app" variant="ghost" onPress={() => Alert.alert('About Kenya Konnect', 'Kenya Konnect 0.1.8 (build 5).\n\nSecure VPN connectivity with RouteShift intelligent routing. Private keys stay on your device; the control plane never carries your traffic.')} />
        <Button title="Legal (Terms, Privacy, AUP)" variant="ghost" onPress={() => navigation.getParent()?.navigate('Legal')} />
      </Card>
      <Card>
        <Button title="Log out" variant="danger" onPress={logout} />
      </Card>
    </Screen>
  );
}
