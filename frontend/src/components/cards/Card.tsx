import React from 'react';
import {View, type ViewStyle} from 'react-native';
import {spacing} from '../../theme/spacing';
import {useTheme} from '../../theme/ThemeContext';

/** Glass/neumorphic panel: translucent surface, hairline border, ambient shadow. */
export function Card({children, style}: {children: React.ReactNode; style?: ViewStyle}) {
  const colors = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderWidth: 1,
          borderRadius: 24,
          padding: spacing.lg,
          marginBottom: spacing.md,
          shadowColor: '#000000',
          shadowOpacity: colors.shadowOpacity,
          shadowRadius: 18,
          shadowOffset: {width: 0, height: 8},
          elevation: colors.mode === 'dark' ? 6 : 3,
        },
        style,
      ]}>
      {children}
    </View>
  );
}
