import React, {useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {AuthActionButton} from '../../components/auth/AuthActionButton';
import {AuthScaffold} from '../../components/auth/AuthScaffold';
import {AuthTextField} from '../../components/auth/AuthTextField';
import {getApiErrorMessage, isRetryableApiError, api} from '../../lib/api';
import {brandColors} from '../../theme/colors';
import {useAuthStore} from '../../store/authStore';
import {getStoredDeviceId} from '../devices/deviceRegistration';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginScreen({navigation}: any) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{email?: string; password?: string}>({});
  const [err, setErr] = useState('');
  const [canRetry, setCanRetry] = useState(false);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const setSession = useAuthStore((s) => s.setSession);

  function validate() {
    const next: {email?: string; password?: string} = {};
    const cleanEmail = email.trim();
    if (!cleanEmail) next.email = 'Enter your email address.';
    else if (!EMAIL_RE.test(cleanEmail)) next.email = 'Enter a valid email address.';
    if (!password) next.password = 'Enter your password.';
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  }

  async function onLogin() {
    setErr('');
    setCanRetry(false);
    setNotice('');
    if (!validate()) return;

    setLoading(true);
    try {
      // U-5: bind the session to the registered device when we have a stored
      // device id, so device revocation also invalidates this session
      // (auth middleware checks device status for bound sessions). If the
      // stored device was revoked server-side, login with it is refused —
      // retry once unbound so the user can still sign in and reset identity
      // from Profile; VPN connect remains blocked for the revoked device.
      const storedDeviceId = await getStoredDeviceId().catch(() => null);
      const cleanEmail = email.trim();
      let res: any;
      try {
        res = await api.post('/api/v1/auth/login', {
          email: cleanEmail,
          password,
          ...(storedDeviceId ? {deviceId: storedDeviceId} : {}),
        });
      } catch (e: any) {
        if (storedDeviceId && e?.status === 403) {
          res = await api.post('/api/v1/auth/login', {email: cleanEmail, password});
        } else {
          throw e;
        }
      }
      await setSession({user: res.user, accessToken: res.accessToken, refreshToken: res.refreshToken});
    } catch (e: any) {
      setErr(getApiErrorMessage(e, 'Login failed. Please try again.'));
      setCanRetry(isRetryableApiError(e));
    } finally {
      setLoading(false);
    }
  }

  function onForgotPassword() {
    setErr('');
    setCanRetry(false);
    const cleanEmail = email.trim();
    if (!cleanEmail || !EMAIL_RE.test(cleanEmail)) {
      setFieldErrors((prev) => ({...prev, email: 'Enter your account email, then tap Forgot password.'}));
      setNotice('');
      return;
    }
    // There is no password-reset endpoint in the existing backend. Do not
    // invent one or pretend a reset email was sent.
    setNotice('Password reset is not enabled in this build yet. Please contact Kenya Konnect support for help regaining access.');
  }

  return (
    <AuthScaffold
      title="Log In"
      subtitle="Welcome back to Kenya Konnect."
      onBack={() => navigation.navigate('Welcome')}
      error={err}
      notice={notice}
      onRetry={canRetry ? onLogin : undefined}>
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
        placeholder="Your password"
        secureTextEntry
        autoComplete="password"
        textContentType="password"
        error={fieldErrors.password}
        disabled={loading}
        returnKeyType="done"
        onSubmitEditing={onLogin}
      />

      <View style={styles.forgotRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Forgot password" hitSlop={8} onPress={onForgotPassword}>
          <Text style={styles.forgotText}>Forgot password?</Text>
        </Pressable>
      </View>

      <AuthActionButton title={loading ? 'Logging In…' : 'Log In'} onPress={onLogin} loading={loading} />

      <View style={styles.switchRow}>
        <Text style={styles.switchText}>New to Kenya Konnect? </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Create account" hitSlop={8} onPress={() => navigation.navigate('Signup')}>
          <Text style={styles.switchLink}>Create Account</Text>
        </Pressable>
      </View>
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  forgotRow: {alignItems: 'flex-end', marginTop: -4, marginBottom: 18},
  forgotText: {color: brandColors.greenBright, fontSize: 14, lineHeight: 18, fontWeight: '700'},
  switchRow: {flexDirection: 'row', justifyContent: 'center', marginTop: 18},
  switchText: {color: brandColors.textMutedOnNavy, fontSize: 14, lineHeight: 18},
  switchLink: {color: brandColors.greenBright, fontSize: 14, lineHeight: 18, fontWeight: '800'},
});
