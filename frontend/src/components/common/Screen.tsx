import React from 'react';
import {ScrollView, View, type ViewStyle} from 'react-native';
import {colors, spacing} from '../../theme';

export function Screen({children, scroll = true, style}: {children: React.ReactNode; scroll?: boolean; style?: ViewStyle}) {
  if (!scroll) return <View style={[{flex:1, backgroundColor: colors.bg, padding: spacing.lg}, style]}>{children}</View>;
  return (
    <ScrollView style={{flex:1, backgroundColor: colors.bg}} contentContainerStyle={[{padding: spacing.lg, paddingBottom: 40}, style]}>
      {children}
    </ScrollView>
  );
}
