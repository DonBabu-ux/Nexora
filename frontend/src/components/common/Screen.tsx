import React from 'react';
import {ScrollView, View, type ViewStyle} from 'react-native';
import Svg, {Defs, LinearGradient, Path, Stop, Circle} from 'react-native-svg';
import {spacing} from '../../theme/spacing';
import {useTheme} from '../../theme/ThemeContext';

function BackgroundDecor() {
  const colors = useTheme();
  const dark = colors.mode === 'dark';
  const waveA = dark ? 'rgba(76,141,255,0.16)' : 'rgba(47,107,255,0.10)';
  const waveB = dark ? 'rgba(169,163,227,0.12)' : 'rgba(109,106,224,0.10)';
  const waveC = dark ? 'rgba(53,212,154,0.07)' : 'rgba(23,138,92,0.06)';
  const grid = dark ? 'rgba(120,160,255,0.07)' : 'rgba(47,107,255,0.06)';
  const dot = dark ? 'rgba(140,180,255,0.18)' : 'rgba(47,107,255,0.14)';
  return (
    <View pointerEvents="none" style={{position:'absolute', top:0, left:0, right:0, bottom:0}}>
      <Svg width="100%" height="100%" viewBox="0 0 390 844" preserveAspectRatio="xMidYMin slice">
        <Defs>
          <LinearGradient id="wg" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={waveA} />
            <Stop offset="1" stopColor={waveB} />
          </LinearGradient>
        </Defs>
        {/* top glow */}
        <Circle cx="300" cy="60" r="160" fill={waveA} />
        <Circle cx="40" cy="220" r="120" fill={waveB} />
        {/* waves */}
        <Path d="M-10 180 C 60 130, 130 230, 200 180 S 320 110, 410 170" fill="none" stroke={waveA} strokeWidth="1.6" />
        <Path d="M-10 210 C 70 160, 130 260, 210 205 S 330 140, 410 200" fill="none" stroke={waveB} strokeWidth="1.2" />
        <Path d="M-10 520 C 80 470, 140 570, 220 515 S 330 450, 410 510" fill="none" stroke={waveA} strokeWidth="1.4" />
        <Path d="M-10 560 C 90 500, 150 610, 230 545 S 340 480, 410 540" fill="none" stroke={waveC} strokeWidth="1.1" />
        <Path d="M-10 760 C 70 720, 150 800, 230 750 S 330 700, 410 740" fill="none" stroke={waveB} strokeWidth="1.2" />
        {/* subtle grid/graph lines */}
        {([120, 160, 200, 620, 660, 700] as number[]).map((y) => (
          <Path key={y} d={`M0 ${y} H 420`} stroke={grid} strokeWidth="0.8" />
        ))}
        {([40, 100, 160, 220, 280, 340] as number[]).map((x) => (
          <Path key={x} d={`M${x} 100 V 260`} stroke={grid} strokeWidth="0.8" />
        ))}
        {/* graph polyline accent */}
        <Path d="M20 250 L70 230 L110 245 L150 200 L200 215 L250 175 L300 190 L360 150" fill="none" stroke={dark ? 'rgba(76,141,255,0.28)' : 'rgba(47,107,255,0.22)'} strokeWidth="1.8" />
        <Circle cx="70" cy="230" r="2.5" fill={dot} />
        <Circle cx="150" cy="200" r="2.5" fill={dot} />
        <Circle cx="250" cy="175" r="2.5" fill={dot} />
        <Circle cx="360" cy="150" r="2.5" fill={dot} />
        {/* bottom area graph */}
        <Path d="M20 690 L80 670 L130 685 L190 640 L250 655 L310 620 L370 635" fill="none" stroke={dark ? 'rgba(53,212,154,0.22)' : 'rgba(23,138,92,0.18)'} strokeWidth="1.6" />
        <Circle cx="190" cy="640" r="2.5" fill={dark ? 'rgba(53,212,154,0.35)' : 'rgba(23,138,92,0.30)'} />
        <Circle cx="310" cy="620" r="2.5" fill={dark ? 'rgba(53,212,154,0.35)' : 'rgba(23,138,92,0.30)'} />
      </Svg>
    </View>
  );
}

export function Screen({children, scroll = true, style}: {children: React.ReactNode; scroll?: boolean; style?: ViewStyle}) {
  const colors = useTheme();
  if (!scroll) return (
    <View style={[{flex:1, backgroundColor: colors.bg}, style]}>
      <BackgroundDecor />
      <View style={{flex:1, padding: spacing.lg}}>{children}</View>
    </View>
  );
  return (
    <View style={{flex:1, backgroundColor: colors.bg}}>
      <BackgroundDecor />
      <ScrollView style={{flex:1}} contentContainerStyle={[{padding: spacing.lg, paddingTop: spacing.lg, paddingBottom: 170}, style]}>
        {children}
      </ScrollView>
    </View>
  );
}
