import React from 'react';
import {Image, Pressable, StyleSheet, Text, View} from 'react-native';
import {BrandLogo} from '../auth/BrandLogo';
import {brandColors} from '../../theme/colors';
import {ALTERNATIVE_SPLASH_IDS, MASTER_SPLASH_ID} from '../../lib/splashSelection';

/**
 * Prepackaged splash artwork (offline; no network at startup).
 * Static requires keep Metro bundling explicit. Artwork lives under
 * frontend/assets/splash/{master,alternatives} with metadata/manifest.json.
 */
const SPLASH_IMAGES: Record<string, any> = {
  [MASTER_SPLASH_ID]: require('../../../assets/splash/master/master.jpg'),
  'alt-01-earth-space': require('../../../assets/splash/alternatives/alt-01-earth-space.jpg'),
  'alt-02-tokyo-night': require('../../../assets/splash/alternatives/alt-02-tokyo-night.jpg'),
  'alt-03-london-skyline': require('../../../assets/splash/alternatives/alt-03-london-skyline.jpg'),
  'alt-04-new-york-skyline': require('../../../assets/splash/alternatives/alt-04-new-york-skyline.jpg'),
  'alt-05-singapore-skyline': require('../../../assets/splash/alternatives/alt-05-singapore-skyline.jpg'),
  'alt-06-frankfurt': require('../../../assets/splash/alternatives/alt-06-frankfurt.jpg'),
  'alt-07-amsterdam': require('../../../assets/splash/alternatives/alt-07-amsterdam.jpg'),
  'alt-08-johannesburg': require('../../../assets/splash/alternatives/alt-08-johannesburg.jpg'),
  'alt-09-nairobi-sunset': require('../../../assets/splash/alternatives/alt-09-nairobi-sunset.jpg'),
  'alt-10-global-routes': require('../../../assets/splash/alternatives/alt-10-global-routes.jpg'),
  'alt-11-secure-pathways': require('../../../assets/splash/alternatives/alt-11-secure-pathways.jpg'),
  'alt-12-encrypted-network': require('../../../assets/splash/alternatives/alt-12-encrypted-network.jpg'),
  'alt-13-gateway-map': require('../../../assets/splash/alternatives/alt-13-gateway-map.jpg'),
  'alt-14-minimal-navy-pink': require('../../../assets/splash/alternatives/alt-14-minimal-navy-pink.jpg'),
  'alt-15-global-travel': require('../../../assets/splash/alternatives/alt-15-global-travel.jpg'),
  'alt-16-connected-continents': require('../../../assets/splash/alternatives/alt-16-connected-continents.jpg'),
  'alt-17-shield-nodes': require('../../../assets/splash/alternatives/alt-17-shield-nodes.jpg'),
  'alt-18-blue-atmosphere': require('../../../assets/splash/alternatives/alt-18-blue-atmosphere.jpg'),
  'alt-19-kenya-global-tech': require('../../../assets/splash/alternatives/alt-19-kenya-global-tech.jpg'),
  'alt-20-digital-grid': require('../../../assets/splash/alternatives/alt-20-digital-grid.jpg'),
};

export function splashImageFor(id: string) {
  return SPLASH_IMAGES[id] || SPLASH_IMAGES[MASTER_SPLASH_ID];
}

export const ALL_SPLASH_IDS: readonly string[] = [MASTER_SPLASH_ID, ...ALTERNATIVE_SPLASH_IDS];

/**
 * App-level dynamic splash shown after the fast native launch window.
 * Brand lockup (identical KK shield + wordmark) overlays every composition.
 */
export function SplashExperience({splashId, onPress}: {splashId: string; onPress?: () => void}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Kenya Konnect splash. Tap to continue." style={styles.root} onPress={onPress}>
      <Image source={splashImageFor(splashId)} resizeMode="cover" style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={styles.scrim} />
      <View style={styles.lockup}>
        <BrandLogo size={118} />
        <Text style={styles.wordmark}>
          Kenya <Text style={styles.wordmarkPink}>Konnect</Text>
        </Text>
        <Text style={styles.tagline}>VPN • Secure • Global</Text>
        <View style={styles.pinCapsule}>
          <Text style={styles.pinText}>Change Your IP. Access the World.</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: brandColors.navy950},
  scrim: {...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(3,9,24,0.28)'},
  lockup: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  wordmark: {
    color: brandColors.white,
    fontSize: 38,
    lineHeight: 44,
    fontWeight: '800',
    letterSpacing: 0.2,
    marginTop: 18,
    textAlign: 'center',
  },
  wordmarkPink: {color: brandColors.pink},
  tagline: {
    color: 'rgba(226,238,248,0.92)',
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '600',
    letterSpacing: 1.2,
    marginTop: 8,
    textAlign: 'center',
  },
  pinCapsule: {
    marginTop: 18,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: 'rgba(5,13,31,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  pinText: {color: brandColors.white, fontSize: 13.5, lineHeight: 17, fontWeight: '700'},
});
