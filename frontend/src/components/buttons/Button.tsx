import React from 'react';
import {TouchableOpacity, Text, type ViewStyle} from 'react-native';
import {radius} from '../../theme/spacing';
import {useTheme} from '../../theme/ThemeContext';

export function Button({title, onPress, variant='primary', disabled, style}: {title:string; onPress?:()=>void; variant?:'primary'|'ghost'|'danger'; disabled?:boolean; style?:ViewStyle}) {
  const colors = useTheme();
  const bg = variant === 'primary' ? colors.accent : 'transparent';
  const border = variant === 'ghost' || variant === 'danger' ? colors.border : 'transparent';
  const color = variant === 'primary' ? colors.onAccent : variant === 'danger' ? colors.danger : colors.text;
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{disabled: Boolean(disabled)}}
      activeOpacity={0.78}
      onPress={onPress}
      disabled={disabled}
      style={[{backgroundColor:bg,borderWidth:1,borderColor:border,paddingVertical:14,borderRadius:999,alignItems:'center',marginTop:14,opacity:disabled?0.5:1}, style]}>
      <Text style={{color,fontWeight:'700',fontSize:15,letterSpacing:0.1}}>{title}</Text>
    </TouchableOpacity>
  );
}
