import React from 'react';
import {Text as RNText, type TextProps} from 'react-native';
import {useTheme} from '../../theme/ThemeContext';

export function Title({children, style}: TextProps) {
  const colors = useTheme();
  return <RNText style={[{color: colors.text, fontSize: 28, fontWeight: '700', letterSpacing: 0.1}, style]}>{children}</RNText>;
}
export function H2({children, style}: TextProps) {
  const colors = useTheme();
  return <RNText style={[{color: colors.text, fontSize: 18, fontWeight: '700', letterSpacing: 0.1}, style]}>{children}</RNText>;
}
export function Body({children, style}: TextProps) {
  const colors = useTheme();
  return <RNText style={[{color: colors.textMuted, fontSize: 14, lineHeight: 20}, style]}>{children}</RNText>;
}
export function Label({children, style}: TextProps) {
  const colors = useTheme();
  return <RNText style={[{color: colors.text, fontSize: 13, fontWeight: '600', marginBottom: 6, marginTop: 10}, style]}>{children}</RNText>;
}
export function Mono({children, style}: TextProps) {
  const colors = useTheme();
  return <RNText style={[{color: colors.textDim, fontSize: 12, fontFamily: 'monospace'}, style]}>{children}</RNText>;
}
