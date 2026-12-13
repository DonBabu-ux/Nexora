import React from 'react';
import Svg, {ClipPath, Defs, Ellipse, G, LinearGradient, Path, Stop} from 'react-native-svg';
import {brandColors} from '../../theme/colors';

type Props = {
  size?: number;
  /** Monochrome override (single colour, no ribbon/orbit colours). */
  mono?: string;
};

/**
 * Kenya Konnect primary emblem (Batch 1): KK monogram inside a metallic
 * shield, Kenyan ribbon (black/white/red/white/green) crossing the lower
 * shield, restrained pink orbit. Mirrors assets/branding/logo/emblem-1024.png
 * and is the single logo used across splash, auth, home, and navigation.
 */
export function BrandLogo({size = 80, mono}: Props) {
  const shieldPath = 'M50 6 L82 15 V42 C82 62 68 78 50 94 C32 78 18 62 18 42 V15 Z';
  const ribbon = mono ? null : (
    <>
      <Path d="M14 61 L86 57 V60.5 L14 64.5 Z" fill={brandColors.black} />
      <Path d="M14 64.5 L86 60.5 V62.5 L14 66.5 Z" fill={brandColors.white} />
      <Path d="M14 66.5 L86 62.5 V66 L14 70 Z" fill={brandColors.red} />
      <Path d="M14 70 L86 66 V67.5 L14 71.5 Z" fill={brandColors.white} />
      <Path d="M14 71.5 L86 67.5 V71 L14 75 Z" fill={brandColors.green} />
    </>
  );
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel="Kenya Konnect logo">
      <Defs>
        <LinearGradient id="kkShield" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#2B5EA8" />
          <Stop offset="0.45" stopColor="#12294D" />
          <Stop offset="1" stopColor="#081831" />
        </LinearGradient>
        <LinearGradient id="kkEdge" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#E8F2FF" />
          <Stop offset="0.5" stopColor="#9FB8D8" />
          <Stop offset="1" stopColor="#DCEAFF" />
        </LinearGradient>
        <ClipPath id="kkClip">
          <Path d={shieldPath} />
        </ClipPath>
      </Defs>

      {!mono ? (
        <G transform="rotate(-16 50 52)">
          <Ellipse cx={50} cy={52} rx={47} ry={29} fill="none" stroke={brandColors.pink} strokeWidth={2.4} />
        </G>
      ) : null}

      <Path d={shieldPath} fill={mono || 'url(#kkShield)'} stroke={mono || 'url(#kkEdge)'} strokeWidth={2.6} strokeLinejoin="round" />

      <G clipPath="url(#kkClip)">
        {ribbon}
        {!mono ? <Path d="M18 15 L50 6 L82 15 L82 34 C64 26 36 26 18 36 Z" fill="#FFFFFF" opacity={0.13} /> : null}
      </G>

      {/* KK monogram */}
      <Path d="M33 27 V57 M47 29 L35 43 L47 59" fill="none" stroke={mono || brandColors.white} strokeWidth={5.4} strokeLinecap="square" strokeLinejoin="miter" />
      <Path d="M51 27 V57 M65 29 L53 43 L65 59" fill="none" stroke={mono || brandColors.white} strokeWidth={5.4} strokeLinecap="square" strokeLinejoin="miter" />
    </Svg>
  );
}

/** Wordmark lockup: Kenya (white/navy) + Konnect (vivid pink). */
export function brandWordmarkColors(dark = true) {
  return {kenya: dark ? brandColors.white : brandColors.navy900, konnect: brandColors.pink};
}
