import React from 'react';
import {Image, StyleSheet, View} from 'react-native';
import Svg, {Defs, LinearGradient, Rect, Stop} from 'react-native-svg';
import {brandColors} from '../../theme/colors';

const BACKGROUND = require('../../../assets/kenya-konnect-welcome.jpg');

/**
 * Full-bleed photographic background with restrained navy fades only where
 * needed for text and button contrast.
 */
export function WelcomeBackground() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image source={BACKGROUND} resizeMode="cover" style={styles.image} />
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="kkTopFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={brandColors.navy950} stopOpacity={0.72} />
            <Stop offset="0.34" stopColor={brandColors.navy950} stopOpacity={0.2} />
            <Stop offset="0.52" stopColor={brandColors.navy950} stopOpacity={0} />
          </LinearGradient>
          <LinearGradient id="kkBottomFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={brandColors.navy950} stopOpacity={0} />
            <Stop offset="0.42" stopColor={brandColors.navy950} stopOpacity={0.28} />
            <Stop offset="0.72" stopColor={brandColors.navy950} stopOpacity={0.88} />
            <Stop offset="1" stopColor={brandColors.navy950} stopOpacity={0.97} />
          </LinearGradient>
          <LinearGradient id="kkSideVignette" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={brandColors.navy950} stopOpacity={0.42} />
            <Stop offset="0.18" stopColor={brandColors.navy950} stopOpacity={0} />
            <Stop offset="0.82" stopColor={brandColors.navy950} stopOpacity={0} />
            <Stop offset="1" stopColor={brandColors.navy950} stopOpacity={0.38} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={100} height={50} fill="url(#kkTopFade)" />
        <Rect x={0} y={34} width={100} height={66} fill="url(#kkBottomFade)" />
        <Rect x={0} y={0} width={100} height={100} fill="url(#kkSideVignette)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  image: {flex: 1, width: '100%', height: '100%'},
});
