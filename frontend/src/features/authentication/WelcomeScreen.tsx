import React, {useState} from 'react';
import {
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Svg, {Path} from 'react-native-svg';
import {AuthActionButton} from '../../components/auth/AuthActionButton';
import {GoogleIcon, GuestIcon, MailIcon, UserPlusIcon} from '../../components/auth/AuthIcons';
import {BrandLogo} from '../../components/auth/BrandLogo';
import {SecurityTrustPanel} from '../../components/auth/SecurityTrustPanel';
import {MapPinIcon} from '../../components/ui/AppIcon';
import {WelcomeBackground} from '../../components/auth/WelcomeBackground';
import {useAuthStore} from '../../store/authStore';
import {brandColors, spacing} from '../../theme';

function FlagAccent() {
  return (
    <View pointerEvents="none" style={styles.flagAccent}>
      <Svg width={190} height={104} viewBox="0 0 190 104">
        <Path d="M-16 76 C46 24 108 80 196 12 L196 30 C108 99 46 44 -16 94 Z" fill={brandColors.red} opacity={0.94} />
        <Path d="M-16 84 C46 34 108 90 196 24 L196 40 C108 108 46 54 -16 102 Z" fill={brandColors.white} opacity={0.94} />
        <Path d="M-16 93 C46 44 108 100 196 35 L196 55 C108 119 46 64 -16 111 Z" fill={brandColors.green} opacity={0.96} />
      </Svg>
    </View>
  );
}

export default function WelcomeScreen({navigation}: any) {
  const insets = useSafeAreaInsets();
  const {height, width} = useWindowDimensions();
  const enterGuest = useAuthStore((s) => s.enterGuest);
  const [notice, setNotice] = useState('');
  const [guestBusy, setGuestBusy] = useState(false);

  const compact = height < 760;
  const logoSize = compact ? 64 : Math.min(88, Math.max(72, width * 0.2));
  const headlineSize = compact ? 34 : width < 360 ? 39 : 44;

  async function onGuest() {
    if (guestBusy) return;
    setNotice('');
    setGuestBusy(true);
    try {
      await enterGuest();
    } catch {
      setNotice('Guest mode could not be started on this device. Please try again.');
    } finally {
      setGuestBusy(false);
    }
  }

  function onGoogle() {
    // No Google OAuth client/backend token-verification configuration exists
    // in this repository yet. Do not simulate a successful sign-in.
    setNotice('Google sign-in is not configured in this build yet. Use email sign-in or continue as guest.');
  }

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <WelcomeBackground />
      <FlagAccent />

      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top, 10) + 10,
            paddingBottom: Math.max(insets.bottom, 12) + 12,
            minHeight: Math.max(0, height - Math.max(insets.top, 10) - Math.max(insets.bottom, 12) - 22),
          },
        ]}>
        <View style={styles.column}>
          <View style={styles.hero}>
            <BrandLogo size={logoSize} />
            <Text style={[styles.wordmark, compact && styles.wordmarkCompact]}>
              Kenya <Text style={styles.wordmarkGreen}>Konnect</Text>
            </Text>
            <Text style={styles.tagline}>VPN • Secure • Global</Text>
            <View style={styles.pinCapsule}>
              <MapPinIcon size={15} color={brandColors.pink} />
              <Text style={styles.pinText}>Change Your IP. Access the World.</Text>
            </View>

            <View style={[styles.headlineWrap, compact && styles.headlineWrapCompact]}>
              <Text style={[styles.headline, {fontSize: headlineSize, lineHeight: headlineSize * 1.06}]}>
                Your Privacy.{'\n'}Our Priority.
              </Text>
              <Text style={[styles.supporting, compact && styles.supportingCompact]}>
                Connect securely, access freely,{'\n'}anywhere in the world.
              </Text>
              <View style={styles.divider} />
            </View>
          </View>

          <View style={styles.actions}>
            <AuthActionButton
              title="Log In"
              icon={<MailIcon size={23} color={brandColors.white} />}
              onPress={() => navigation.navigate('Login')}
            />
            <AuthActionButton
              title="Create Account"
              variant="outline"
              icon={<UserPlusIcon size={23} color={brandColors.white} />}
              onPress={() => navigation.navigate('Signup')}
              style={styles.actionGap}
            />

            <View style={styles.separatorRow} accessibilityElementsHidden>
              <View style={styles.separatorLine} />
              <Text style={styles.separatorText}>or continue with</Text>
              <View style={styles.separatorLine} />
            </View>

            <AuthActionButton
              title="Continue with Google"
              variant="white"
              icon={<GoogleIcon size={22} />}
              onPress={onGoogle}
            />
            <AuthActionButton
              title="Continue as Guest"
              variant="outline"
              icon={<GuestIcon size={23} color={brandColors.white} />}
              onPress={onGuest}
              loading={guestBusy}
              style={styles.actionGap}
            />

            {notice ? (
              <View accessibilityRole="alert" style={styles.noticeBox}>
                <Text style={styles.noticeText}>{notice}</Text>
              </View>
            ) : null}

            <SecurityTrustPanel />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: brandColors.navy900},
  scrollContent: {
    paddingHorizontal: 24,
  },
  column: {
    flex: 1,
    justifyContent: 'space-between',
  },
  hero: {alignItems: 'center'},
  wordmark: {
    color: brandColors.textOnNavy,
    fontSize: 36,
    lineHeight: 42,
    fontWeight: '800',
    letterSpacing: 0.2,
    marginTop: 12,
    textAlign: 'center',
  },
  wordmarkCompact: {fontSize: 32, lineHeight: 38, marginTop: 8},
  wordmarkGreen: {color: brandColors.pink},
  tagline: {
    color: 'rgba(226, 238, 248, 0.9)',
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: 0.4,
    marginTop: 8,
    textAlign: 'center',
  },
  headlineWrap: {alignItems: 'center', marginTop: spacing.xl},
  headlineWrapCompact: {marginTop: 18},
  headline: {
    color: brandColors.white,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 0.1,
  },
  supporting: {
    color: 'rgba(235, 244, 250, 0.92)',
    fontSize: 17,
    lineHeight: 24,
    textAlign: 'center',
    marginTop: 12,
  },
  supportingCompact: {fontSize: 16, lineHeight: 22, marginTop: 9},
  divider: {
    width: 46,
    height: 3,
    borderRadius: 2,
    backgroundColor: brandColors.pink,
    marginTop: 18,
  },
  actions: {width: '100%', paddingTop: 24},
  actionGap: {marginTop: 12},
  separatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 4,
    marginTop: 20,
    marginBottom: 16,
  },
  separatorLine: {flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.42)'},
  separatorText: {
    color: 'rgba(235, 244, 250, 0.86)',
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '600',
    marginHorizontal: 14,
  },
  noticeBox: {
    marginTop: 14,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: 'rgba(4, 18, 32, 0.82)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.24)',
  },
  noticeText: {
    color: brandColors.textOnNavy,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    textAlign: 'center',
  },
  pinCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(5,13,31,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  pinText: {color: brandColors.white, fontSize: 13, lineHeight: 17, fontWeight: '700'},
  flagAccent: {
    position: 'absolute',
    right: -34,
    bottom: 0,
    opacity: 0.9,
  },
});
