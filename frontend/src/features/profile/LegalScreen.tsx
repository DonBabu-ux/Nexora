import React, {useEffect, useState} from 'react';
import {ActivityIndicator, Linking, ScrollView, Text, TouchableOpacity, View} from 'react-native';
import {api} from '../../lib/api';
import {Screen} from '../../components/common/Screen';
import {Card} from '../../components/cards/Card';
import {Body, H2, Title} from '../../components/common/Text';
import {useTheme} from '../../theme/ThemeContext';

type DocMeta = {slug: string; title: string; version: string; effectiveDate: string; draft?: boolean};
type Doc = DocMeta & {lastUpdated?: string; content?: string; format?: string};

const FALLBACK: DocMeta[] = [
  {slug: 'terms-of-service', title: 'Terms and Conditions', version: 'v1.0', effectiveDate: '[EFFECTIVE_DATE]', draft: true},
  {slug: 'privacy-policy', title: 'Privacy Policy', version: 'v1.0', effectiveDate: '[EFFECTIVE_DATE]', draft: true},
  {slug: 'acceptable-use', title: 'Acceptable Use Guidelines', version: 'v1.0', effectiveDate: '[EFFECTIVE_DATE]', draft: true},
  {slug: 'security-notice', title: 'VPN Security & Transparency Notice', version: 'v1.0', effectiveDate: '[EFFECTIVE_DATE]', draft: true},
];

export default function LegalScreen({route, navigation}: any) {
  const colors = useTheme();
  const initialSlug = route?.params?.slug as string | undefined;
  const [docs, setDocs] = useState<DocMeta[]>(FALLBACK);
  const [active, setActive] = useState<Doc | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const res: any = await api.get('/api/v1/legal/documents');
        if (Array.isArray(res?.documents) && res.documents.length) setDocs(res.documents);
      } catch {
        // keep fallback list; documents can still be opened (will show honest error)
      }
    })();
  }, []);

  async function openDoc(slug: string) {
    setErr('');
    setLoading(true);
    try {
      const res: any = await api.get(`/api/v1/legal/${slug}`);
      setActive(res as Doc);
    } catch (e: any) {
      setErr(e?.message || 'This document could not be loaded. Check your connection and try again.');
      setActive(null);
    } finally { setLoading(false); }
  }

  useEffect(() => { if (initialSlug) openDoc(initialSlug); }, [initialSlug]);

  if (active) {
    return (
      <Screen scroll={false}>
        <Card style={{flex: 1}}>
          <TouchableOpacity onPress={() => setActive(null)} accessibilityRole="button" accessibilityLabel="Back to legal documents">
            <Text style={{color: colors.accent, fontWeight: '700', marginBottom: 10}}>← All legal documents</Text>
          </TouchableOpacity>
          <Title>{active.title}</Title>
          <Body style={{marginTop: 6}}>Version {active.version} · Effective {active.effectiveDate}{active.lastUpdated ? ` · Updated ${active.lastUpdated}` : ''}</Body>
          {active.draft ? <Text style={{color: colors.warn, marginTop: 6, fontSize: 12}}>DRAFT — pending qualified Kenyan advocate review before public commercial launch.</Text> : null}
          <ScrollView style={{marginTop: 14}} contentContainerStyle={{paddingBottom: 40}}>
            <Text selectable style={{color: colors.text, fontSize: 14, lineHeight: 22}}>{active.content || ''}</Text>
          </ScrollView>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <Card>
        <Title>Legal</Title>
        <Body style={{marginTop: 6}}>Kenya Konnect legal documents. Drafts require qualified Kenyan advocate review before public commercial launch.</Body>
        {err ? <Text style={{color: colors.danger, marginTop: 10}}>{err}</Text> : null}
        {loading ? <ActivityIndicator color={colors.accent} style={{marginTop: 16}} /> : null}
      </Card>
      {docs.map((d) => (
        <TouchableOpacity key={d.slug} accessibilityRole="button" accessibilityLabel={`Open ${d.title}`} onPress={() => openDoc(d.slug)}>
          <Card>
            <H2>{d.title}</H2>
            <Body style={{marginTop: 4}}>Version {d.version} · Effective {d.effectiveDate}{d.draft ? ' · Draft' : ''}</Body>
            <Text style={{color: colors.accent, marginTop: 10, fontWeight: '700'}}>Read document →</Text>
          </Card>
        </TouchableOpacity>
      ))}
      <Card>
        <Body>Privacy requests: [PRIVACY_CONTACT_EMAIL] (placeholder until verified). Support: [SUPPORT_EMAIL].</Body>
      </Card>
    </Screen>
  );
}
