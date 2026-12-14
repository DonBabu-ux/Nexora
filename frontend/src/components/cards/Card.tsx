import React from 'react';
import {View, type ViewStyle} from 'react-native';
import {spacing} from '../../theme/spacing';
import {useTheme} from '../../theme/ThemeContext';

/** Glass/neumorphic panel: translucent surface, hairline border, ambient shadow. */
export function Card({children, style}: {children: React.ReactNode; style?: ViewStyle}) {
  const colors = useTheme();
  const dark = colors.mode === 'dark';
  return (
    <View
      style={[
        {
          backgroundColor: dark ? 'rgba(16, 24, 42, 0.82)' : 'rgba(255,255,255,0.88)',
          borderColor: dark ? 'rgba(140, 170, 230, 0.16)' : 'rgba(20,40,80,0.10)',
          borderWidth: 1,
          borderRadius: 24,
          padding: spacing.lg,
          marginBottom: spacing.md,
          shadowColor: '#000000',
          shadowOpacity: dark ? 0.28 : 0.10,
          shadowRadius: 18,
          shadowOffset: {width: 0, height: 8},
          elevation: dark ? 6 : 3,
        },
        style,
      ]}>
      {children}
    </View>
  );
}
