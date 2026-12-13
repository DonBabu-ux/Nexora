import React from 'react';
import {ScrollView, View, type ViewStyle} from 'react-native';
import {spacing} from '../../theme/spacing';
import {useTheme} from '../../theme/ThemeContext';

export function Screen({children, scroll = true, style}: {children: React.ReactNode; scroll?: boolean; style?: ViewStyle}) {
  const colors = useTheme();
  if (!scroll) return <View style={[{flex:1, backgroundColor: colors.bg, padding: spacing.lg}, style]}>{children}</View>;
  return (
    <ScrollView style={{flex:1, backgroundColor: colors.bg}} contentContainerStyle={[{padding: spacing.lg, paddingBottom: 120}, style]}>
      {children}
    </ScrollView>
  );
}
