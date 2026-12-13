import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {brandColors} from '../../theme/colors';
import {ShieldCheckIcon} from './AuthIcons';

export function SecurityTrustPanel() {
  return (
    <View style={styles.panel}>
      <ShieldCheckIcon size={24} color={brandColors.greenBright} />
      <Text style={styles.text}>Trusted. Secure. Built for You.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    minHeight: 52,
    borderRadius: 16,
    paddingHorizontal: 18,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: brandColors.trustPanel,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  text: {
    color: brandColors.textOnNavy,
    fontSize: 15,
    lineHeight: 19,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
});
