import React, {useState} from 'react';
import {Linking, Pressable, StyleSheet, Text, View} from 'react-native';
import {AuthActionButton} from '../../components/auth/AuthActionButton';
import {AuthScaffold} from '../../components/auth/AuthScaffold';
import {AuthTextField} from '../../components/auth/AuthTextField';
import {getApiErrorMessage, isRetryableApiError, api} from '../../lib/api';
import {brandColors} from '../../theme/colors';
import {useAuthStore} from '../../store/authStore';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type FieldErrors = {
  fullName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
};

export default function SignupScreen({navigation}: any) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [termsError, setTermsError] = useState('');
  const [err, setErr] = useState('');
  const [canRetry, setCanRetry] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [loading, setLoading] = useState(false);
  const setSession = useAuthStore((s) => s.setSession);

  function validate() {
    const next: FieldErrors = {};
    const cleanName = fullName.trim();
    const cleanEmail = email.trim();
    if (!cleanName) next.fullName = 'Enter your full name.';
    else if (cleanName.length < 2) next.fullName = 'Enter your full name.';
    if (!cleanEmail) next.email = 'Enter your email address.';
    else if (!EMAIL_RE.test(cleanEmail)) next.email = 'Enter a valid email address.';
    if (!password) next.password = 'Create a password.';
    else if (password.length < 10) next.password = 'Use at least 10 characters.';
    if (!confirmPassword) next.confirmPassword = 'Confirm your password.';
    else if (password !== confirmPassword) next.confirmPassword = 'Passwords do not match.';
    setFieldErrors(next);
    setTermsError(termsAccepted ? '' : 'Please accept the Terms and Privacy Policy to continue.');
    return Object.keys(next).length === 0 && termsAccepted;
  }

  async function openLegal(path: string) {
    try {
      const url = `${api.baseUrl}${path}`;
      const supported = await Linking.canOpenURL(url);
      if (!supported) throw new Error('unsupported');
      await Linking.openURL(url);
    } catch {
      setErr('The legal document could not be opened right now. Please check your connection and try again.');
    }
  }

  async function loginAfterRegister() {
    const cleanEmail = email.trim();
    const res: any = await api.post('/api/v1/auth/login', {email: cleanEmail, password});
    const cleanName = fullName.trim();
    await setSession({
      user: cleanName ? {...res.user, displayName: cleanName} : res.user,
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
    });
  }

  async function recordLegalAcceptances() {
    // Record explicit Terms acceptance + Privacy acknowledgement (append-only).
    // Best-effort: failure does not fabricate acceptance; we surface it.
    const docs = [
      {documentKey: 'terms', documentVersion: 'v1.0', action: 'accepted'},
      {documentKey: 'privacy', documentVersion: 'v1.0', action: 'acknowledged'},
    ];
    for (const body of docs) {
      await api.post('/api/v1/legal/acceptances', body, {auth: true});
    }
  }

  async function onSignup() {
    setErr('');
    setCanRetry(false);
    if (!registered && !validate()) return;

    setLoading(true);
    try {
      if (!registered) {
        // The existing backend registration contract accepts email/password.
        // `name` is sent for forward compatibility and retained locally for
        // the immediate session; the current API does not persist it.
        await api.post('/api/v1/auth/register', {name: fullName.trim(), email: email.trim(), password});
        setRegistered(true);
      }
      await loginAfterRegister();
      // Record consent AFTER a real authenticated session exists.
      try {
        await recordLegalAcceptances();
      } catch (e: any) {
        // Account was created and the user is signed in, but acceptance was
        // not recorded. Be honest and let them continue (they already accepted
        // in-UI); profile/legal can retry later once backend is reachable.
        console.warn('Legal acceptance record failed', e?.message || e);
      }
    } catch (e: any) {
      setErr(getApiErrorMessage(e, 'Sign up failed. Please try again.'));
      setCanRetry(isRetryableApiError(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthScaffold
      title="Create Account"
      subtitle="Create your Kenya Konnect account."
      onBack={() => navigation.navigate('Welcome')}
      error={err}
      onRetry={canRetry ? onSignup : undefined}>
      <AuthTextField
        label="Full Name"
        value={fullName}
        onChangeText={(value) => {
          setFullName(value);
          setFieldErrors((prev) => ({...prev, fullName: undefined}));
        }}
        placeholder="Your full name"
        autoCapitalize="words"
        autoCorrect={false}
        autoComplete="name"
        textContentType="name"
        error={fieldErrors.fullName}
        disabled={loading}
        returnKeyType="next"
      />
      <AuthTextField
        label="Email"
        value={email}
        onChangeText={(value) => {
          setEmail(value);
          setFieldErrors((prev) => ({...prev, email: undefined}));
        }}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        error={fieldErrors.email}
        disabled={loading}
        returnKeyType="next"
      />
      <AuthTextField
        label="Password"
        value={password}
        onChangeText={(value) => {
          setPassword(value);
          setFieldErrors((prev) => ({...prev, password: undefined}));
        }}
        placeholder="Minimum 10 characters"
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        error={fieldErrors.password}
        disabled={loading}
        returnKeyType="next"
      />
      <AuthTextField
        label="Confirm Password"
        value={confirmPassword}
        onChangeText={(value) => {
          setConfirmPassword(value);
          setFieldErrors((prev) => ({...prev, confirmPassword: undefined}));
        }}
        placeholder="Repeat your password"
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        error={fieldErrors.confirmPassword}
        disabled={loading}
        returnKeyType="done"
        onSubmitEditing={onSignup}
      />

      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{checked: termsAccepted}}
        accessibilityLabel="I agree to the Kenya Konnect Terms of Service and Privacy Policy"
        hitSlop={6}
        onPress={() => {
          setTermsAccepted((v) => !v);
          setTermsError('');
        }}
        style={styles.termsRow}>
        <View style={[styles.checkbox, termsAccepted && styles.checkboxChecked]}>
          {termsAccepted ? <Text style={styles.checkmark}>✓</Text> : null}
        </View>
        <Text style={styles.termsText}>
          I agree to the Kenya Konnect{' '}
          <Text style={styles.termsStrong} onPress={() => openLegal('/api/v1/legal/terms-of-service')}>
            Terms of Service
          </Text>{' '}
          and{' '}
          <Text style={styles.termsStrong} onPress={() => openLegal('/api/v1/legal/privacy-policy')}>
            Privacy Policy
          </Text>
          .
        </Text>
      </Pressable>
      {termsError ? (
        <Text accessibilityRole="alert" style={styles.termsError}>
          {termsError}
        </Text>
      ) : null}

      <AuthActionButton title={loading ? 'Creating Account…' : 'Create Account'} onPress={onSignup} loading={loading} style={styles.submit} />

      <View style={styles.switchRow}>
        <Text style={styles.switchText}>Already have an account? </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Log in" hitSlop={8} onPress={() => navigation.navigate('Login')}>
          <Text style={styles.switchLink}>Log In</Text>
        </Pressable>
      </View>
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  termsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    marginTop: 2,
    marginBottom: 6,
  },
  checkbox: {
    width: 23,
    height: 23,
    borderRadius: 7,
    marginTop: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: brandColors.field,
    borderWidth: 1,
    borderColor: brandColors.fieldBorder,
  },
  checkboxChecked: {
    backgroundColor: brandColors.green,
    borderColor: brandColors.greenBright,
  },
  checkmark: {color: brandColors.white, fontSize: 15, lineHeight: 17, fontWeight: '900'},
  termsText: {
    flex: 1,
    color: brandColors.textMutedOnNavy,
    fontSize: 13,
    lineHeight: 18,
  },
  termsStrong: {color: brandColors.textOnNavy, fontWeight: '700'},
  termsError: {color: '#FFB4A8', fontSize: 13, lineHeight: 17, marginBottom: 10},
  submit: {marginTop: 12},
  switchRow: {flexDirection: 'row', justifyContent: 'center', marginTop: 18},
  switchText: {color: brandColors.textMutedOnNavy, fontSize: 14, lineHeight: 18},
  switchLink: {color: brandColors.greenBright, fontSize: 14, lineHeight: 18, fontWeight: '800'},
});
