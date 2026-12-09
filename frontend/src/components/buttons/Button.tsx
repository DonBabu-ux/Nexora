import React from 'react';
import {TouchableOpacity, Text, type ViewStyle} from 'react-native';
import {colors, radius} from '../../theme';

export function Button({title, onPress, variant='primary', disabled, style}: {title:string; onPress?:()=>void; variant?:'primary'|'ghost'|'danger'; disabled?:boolean; style?:ViewStyle}) {
  const bg = variant==='primary' ? colors.accent : 'transparent';
  const border = variant==='ghost' || variant==='danger' ? colors.border : 'transparent';
  const color = variant==='primary' ? '#1A0A10' : variant==='danger' ? colors.danger : colors.text;
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} style={[{backgroundColor:bg,borderWidth:1,borderColor:border,paddingVertical:14,borderRadius:radius.md,alignItems:'center',marginTop:14,opacity:disabled?0.55:1}, style]}>
      <Text style={{color,fontWeight:'700',fontSize:15}}>{title}</Text>
    </TouchableOpacity>
  );
}
