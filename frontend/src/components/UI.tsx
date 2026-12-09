import React from 'react';
import {View, Text, TextInput, TouchableOpacity, StyleSheet, type ViewProps, type TextProps, type TextInputProps} from 'react-native';

export function Screen({children}: {children: React.ReactNode}) { return <View style={s.screen}>{children}</View>; }
export function Card({children}: {children: React.ReactNode}) { return <View style={s.card}>{children}</View>; }
export function H1({children}: {children: React.ReactNode}) { return <Text style={s.h1}>{children}</Text>; }
export function Muted({children, style}: {children: React.ReactNode; style?: any}) { return <Text style={[s.muted, style]}>{children}</Text>; }
export function Label({children}: {children: React.ReactNode}) { return <Text style={s.label}>{children}</Text>; }
export function Input(props: TextInputProps) { return <TextInput placeholderTextColor="#6f8693" style={s.input} {...props} />; }
export function Btn({title, onPress, variant='primary', disabled}: {title: string; onPress?: () => void; variant?: 'primary'|'ghost'; disabled?: boolean}) {
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} style={[s.btn, variant==='ghost'&&s.btnGhost, disabled&&{opacity:0.6}]}>
      <Text style={[s.btnText, variant==='ghost'&&s.btnTextGhost]}>{title}</Text>
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  screen:{flex:1,backgroundColor:'#0a1014',padding:20},
  card:{backgroundColor:'#121d24',borderColor:'#22343f',borderWidth:1,borderRadius:18,padding:20,marginBottom:16},
  h1:{color:'#ecf3f5',fontSize:28,fontWeight:'700',marginBottom:8},
  muted:{color:'#93a7b3',fontSize:14,lineHeight:20},
  label:{color:'#c8d7dd',fontSize:13,marginBottom:6,marginTop:10},
  input:{backgroundColor:'#0d171c',borderColor:'#2a3f4b',borderWidth:1,color:'#ecf3f5',borderRadius:10,paddingHorizontal:14,paddingVertical:12,fontSize:15},
  btn:{backgroundColor:'#2dd4bf',paddingVertical:14,borderRadius:10,alignItems:'center',marginTop:16},
  btnGhost:{backgroundColor:'transparent',borderWidth:1,borderColor:'#2a3f4b'},
  btnText:{color:'#062321',fontWeight:'700',fontSize:15},
  btnTextGhost:{color:'#ecf3f5'},
});
