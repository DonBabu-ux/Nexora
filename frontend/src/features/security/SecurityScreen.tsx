import React, {useEffect, useState} from 'react';
import {Text, TouchableOpacity, View} from 'react-native';
import {api} from '../../lib/api';
import {Screen} from '../../components/common/Screen';
import {Card} from '../../components/cards/Card';
import {Title, Body, H2} from '../../components/common/Text';
import {Button} from '../../components/buttons/Button';
import {useAuthStore} from '../../store/authStore';
import {colors} from '../../theme';

const CHECK_LABELS: Record<string, string> = {
  deviceRegistered: 'Device registered with active key',
  peerProvisioned: 'Gateway peer provisioned (agent-confirmed)',
  gatewayAgentOnline: 'Gateway agent online',
  ipv4Leak: 'IPv4 leak probe',
  ipv6Leak: 'IPv6 leak probe',
  dnsLeak: 'DNS leak probe',
  killSwitch: 'Kill switch probe',
  publicIp: 'Public IP measurement',
  threatDomains: 'Threat-domain filtering',
};

const MODES = [
  {code: 'everyday', label: 'Everyday'},
  {code: 'fortress', label: 'Fortress'},
  {code: 'maxPrivacy', label: 'Max Privacy'},
  {code: 'economy', label: 'Economy'},
] as const;

function statusColor(s: string) {
  if (s === 'pass') return colors.success;
  if (s === 'fail') return colors.danger;
  return colors.textMuted;
}

export default function SecurityScreen() {
  const sessionMode = useAuthStore((s) => s.mode);
  const isGuest = sessionMode === 'guest';
  const [diag, setDiag] = useState<any>(null);
  const [mode, setMode] = useState<string>('everyday');
  const [policy, setPolicy] = useState<any>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  async function load() {
    if (isGuest) {
      setDiag(null);
      setLoading(false);
      setErr('');
      return;
    }
    setLoading(true); setErr('');
    try {
      const [d, s] = await Promise.all([
        api.post('/api/v1/security/diagnostics', {}, {auth: true}),
        api.get('/api/v1/security/status', {auth: true}).catch(() => null),
      ]);
      setDiag(d);
      if (s?.mode) setMode(s.mode);
    } catch (e: any) {
      setErr(e.message || 'Diagnostics failed');
    } finally { setLoading(false); }
  }

  useEffect(() => { load(); }, []);

  async function onSetMode(code: string) {
    if (isGuest) {
      setErr('Sign in to save protection preferences.');
      return;
    }
    setBusy(true); setErr(''); setMsg('');
    try {
      const res: any = await api.post('/api/v1/security/mode', {mode: code}, {auth: true});
      setMode(res.mode);
      setPolicy(res.policy);
      setMsg(`Preference saved: ${res.mode}. On-device enforcement is rolling out by feature (see notes below).`);
    } catch (e: any) {
      setErr(e.message || 'Failed to save mode');
    } finally { setBusy(false); }
  }

  return (
    <Screen>
      <Card>
        <Title>Security</Title>
        {isGuest ? (
          <Body>Guest mode: account security diagnostics and preferences require sign-in.</Body>
        ) : (
          <Body>Server-derived checks only. On-device leak probes report “not run” until the Android probes ship — nothing here is simulated.</Body>
        )}
        {err ? <Text style={{color: colors.danger, marginTop: 10}}>{err}</Text> : null}
        {msg ? <Text style={{color: colors.success, marginTop: 10}}>{msg}</Text> : null}
        {diag ? (
          <View style={{marginTop: 12}}>
            {Object.entries(CHECK_LABELS).map(([key, label]) => (
              <View key={key} style={{flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6}}>
                <Text style={{color: colors.text}}>{label}</Text>
                <Text style={{color: statusColor(String(diag.checks?.[key] || 'unknown')), fontWeight: '700'}}>
                  {String(diag.checks?.[key] || 'unknown').replace(/_/g, ' ')}
                </Text>
              </View>
            ))}
            <Body style={{marginTop: 8}}>Overall: {diag.overall} · Active gateways: {diag.activeGateways}</Body>
            <Body>{diag.note}</Body>
          </View>
        ) : (
          <Body style={{marginTop: 10}}>{loading ? 'Running diagnostics…' : 'No diagnostics yet.'}</Body>
        )}
        <Button title={loading ? 'Running…' : 'Re-run checks'} variant="ghost" onPress={load} disabled={loading || isGuest} />
      </Card>

      <Card>
        <H2>Protection mode</H2>
        <Body style={{marginTop: 6}}>Current preference: {mode}. Saving updates your server-side preference.</Body>
        <View style={{flexDirection: 'row', flexWrap: 'wrap', marginTop: 12}}>
          {MODES.map((m) => (
            <TouchableOpacity
              key={m.code}
              onPress={() => onSetMode(m.code)}
              disabled={busy || isGuest}
              style={{
                paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, marginRight: 8, marginBottom: 8,
                backgroundColor: m.code === mode ? colors.accent : 'transparent',
                borderWidth: 1, borderColor: m.code === mode ? colors.accent : colors.border,
              }}>
              <Text style={{color: m.code === mode ? '#1A0A10' : colors.text, fontWeight: '700'}}>{m.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {policy ? (
          <Body style={{marginTop: 6}}>
            Full tunnel: {String(!!policy.fullTunnel)} · Kill switch policy: {String(!!policy.killSwitch)} ·
            Threat filtering policy: {String(!!policy.threatFiltering)}
          </Body>
        ) : null}
      </Card>

      <Card>
        <H2>What is not covered yet</H2>
        <Body style={{marginTop: 6}}>
          DNS/IPv6 leak probes, kill-switch enforcement and Wi-Fi auto-protect need on-device implementation
          and physical-device verification (M4). Until then this screen says so plainly.
        </Body>
      </Card>
    </Screen>
  );
}
