import React from 'react';
import {TextInput, type TextInputProps} from 'react-native';
import {radius} from '../../theme/spacing';
import {useTheme} from '../../theme/ThemeContext';

export function Input(props: TextInputProps) {
  const colors = useTheme();
  return (
    <TextInput
      placeholderTextColor={colors.textDim}
      {...props}
      style={[
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderWidth: 1,
          color: colors.text,
          borderRadius: radius.md,
          paddingHorizontal: 14,
          paddingVertical: 12,
          fontSize: 15,
        },
        props.style,
      ]}
    />
  );
}
