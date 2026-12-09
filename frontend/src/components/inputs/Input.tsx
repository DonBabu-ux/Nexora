import React from 'react';
import {TextInput, type TextInputProps} from 'react-native';
import {colors, radius} from '../../theme';

export function Input(props: TextInputProps) {
  return <TextInput placeholderTextColor={colors.textDim} {...props} style={[{backgroundColor:'#0E1419', borderColor: colors.border, borderWidth:1, color: colors.text, borderRadius: radius.sm, paddingHorizontal:14, paddingVertical:12, fontSize:15}, props.style]} />;
}
