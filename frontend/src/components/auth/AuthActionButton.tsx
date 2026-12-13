import React from 'react';
import {ActivityIndicator, StyleSheet, Text, TouchableOpacity, View, type ViewStyle} from 'react-native';
import {brandColors} from '../../theme/colors';

type Variant = 'green' | 'outline' | 'white';

type Props = {
  title: string;
  onPress?: () => void;
  variant?: Variant;
  icon?: React.ReactNode;
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
};

export function AuthActionButton({
  title,
  onPress,
  variant = 'green',
  icon,
  disabled,
  loading,
  style,
}: Props) {
  const isDisabled = Boolean(disabled || loading);
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{disabled: isDisabled, busy: Boolean(loading)}}
      activeOpacity={0.82}
      disabled={isDisabled}
      onPress={onPress}
      style={[
        styles.base,
        variant === 'green' && styles.green,
        variant === 'outline' && styles.outline,
        variant === 'white' && styles.white,
        isDisabled && styles.disabled,
        style,
      ]}>
      <View style={styles.iconSlot}>{loading ? <ActivityIndicator color={variant === 'white' ? brandColors.navy900 : brandColors.white} /> : icon}</View>
      <Text
        numberOfLines={1}
        style={[
          styles.label,
          variant === 'white' && styles.whiteLabel,
          variant === 'green' && styles.greenLabel,
        ]}>
        {title}
      </Text>
      <View style={styles.iconSlot} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 58,
    borderRadius: 999,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  green: {
    backgroundColor: brandColors.green,
    borderColor: brandColors.greenBorder,
  },
  outline: {
    backgroundColor: 'rgba(3, 14, 27, 0.58)',
    borderColor: brandColors.hairline,
  },
  white: {
    backgroundColor: brandColors.white,
    borderColor: brandColors.white,
  },
  disabled: {opacity: 0.55},
  iconSlot: {width: 30, alignItems: 'center', justifyContent: 'center'},
  label: {flex: 1, textAlign: 'center', fontSize: 17, lineHeight: 21, fontWeight: '700', color: brandColors.white},
  greenLabel: {color: brandColors.white},
  whiteLabel: {color: brandColors.navy900},
});
