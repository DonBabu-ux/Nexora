import React from 'react';
import {View, type ViewStyle} from 'react-native';
import {colors, radius, spacing} from '../../theme';

export function Card({children, style}: {children: React.ReactNode; style?: ViewStyle}) {
  return <View style={[{backgroundColor: colors.bgCard, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: spacing.lg, marginBottom: spacing.md}, style]}>{children}</View>;
}
