import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {brandColors} from '../../theme/colors';
import {BrandLogo} from './BrandLogo';
import {ChevronLeftIcon} from './AuthIcons';
import {WelcomeBackground} from './WelcomeBackground';

type Props = {
  title: string;
  subtitle: string;
  onBack: () => void;
  children: React.ReactNode;
  error?: string;
  notice?: string;
  onRetry?: () => void;
};

export function AuthScaffold({title, subtitle, onBack, children, error, notice, onRetry}: Props) {
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <WelcomeBackground />
      <View style={styles.scrim} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboard}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: Math.max(insets.top, 12) + 8,
              paddingBottom: Math.max(insets.bottom, 12) + 18,
            },
          ]}>
          <View style={styles.topRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={10}
              onPress={onBack}
              style={styles.backButton}>
              <ChevronLeftIcon size={25} />
            </Pressable>
            <View style={styles.miniBrand}>
              <BrandLogo size={34} />
              <Text style={styles.miniBrandText}>
                Kenya <Text style={styles.miniBrandGreen}>Konnect</Text>
              </Text>
            </View>
            <View style={styles.topSpacer} />
          </View>

          <View style={styles.headingWrap}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
          </View>

          <View style={styles.card}>
            {error ? (
              <View accessibilityRole="alert" style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
                {onRetry ? (
                  <Pressable accessibilityRole="button" accessibilityLabel="Retry" hitSlop={8} onPress={onRetry} style={styles.retryButton}>
                    <Text style={styles.retryText}>Retry</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            {notice ? (
              <View accessibilityRole="alert" style={styles.noticeBox}>
                <Text style={styles.noticeText}>{notice}</Text>
              </View>
            ) : null}
            {children}
          </View>

          <Text style={styles.footer}>Secure • Private • Borderless</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: brandColors.navy900},
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(3, 10, 22, 0.72)',
  },
  keyboard: {flex: 1},
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 22,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(3, 14, 27, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  miniBrand: {flexDirection: 'row', alignItems: 'center', gap: 9},
  miniBrandText: {
    color: brandColors.textOnNavy,
    fontSize: 17,
    lineHeight: 21,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
  miniBrandGreen: {color: brandColors.greenBright},
  topSpacer: {width: 44, height: 44},
  headingWrap: {marginTop: 26, marginBottom: 20, alignItems: 'center'},
  title: {
    color: brandColors.textOnNavy,
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '800',
    textAlign: 'center',
  },
  subtitle: {
    color: brandColors.textMutedOnNavy,
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: 8,
    maxWidth: 330,
  },
  card: {
    borderRadius: 24,
    padding: 22,
    backgroundColor: 'rgba(7, 20, 38, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  errorBox: {
    borderRadius: 14,
    padding: 13,
    marginBottom: 16,
    backgroundColor: 'rgba(122, 31, 24, 0.34)',
    borderWidth: 1,
    borderColor: 'rgba(255,138,122,0.45)',
  },
  errorText: {color: '#FFC9C0', fontSize: 14, lineHeight: 19, fontWeight: '600'},
  noticeBox: {
    borderRadius: 14,
    padding: 13,
    marginBottom: 16,
    backgroundColor: 'rgba(24, 74, 116, 0.38)',
    borderWidth: 1,
    borderColor: 'rgba(125, 190, 255, 0.38)',
  },
  noticeText: {color: '#CFE8FF', fontSize: 14, lineHeight: 19, fontWeight: '600'},
  retryButton: {
    alignSelf: 'flex-start',
    marginTop: 9,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: brandColors.white,
  },
  retryText: {color: brandColors.navy900, fontSize: 13, lineHeight: 16, fontWeight: '800'},
  footer: {
    color: 'rgba(224, 238, 248, 0.72)',
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
    marginTop: 18,
  },
});
