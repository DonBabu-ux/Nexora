import React, {useState} from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
} from 'react-native';
import {brandColors} from '../../theme/colors';

type Props = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  autoCorrect?: boolean;
  autoComplete?: string;
  textContentType?: string;
  error?: string;
  disabled?: boolean;
  returnKeyType?: 'done' | 'next' | 'go' | 'send';
  onSubmitEditing?: () => void;
  accessibilityLabel?: string;
};

export function AuthTextField({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  keyboardType,
  autoCapitalize = 'none',
  autoCorrect = false,
  autoComplete,
  textContentType,
  error,
  disabled,
  returnKeyType = 'done',
  onSubmitEditing,
  accessibilityLabel,
}: Props) {
  const [visible, setVisible] = useState(false);
  const showToggle = Boolean(secureTextEntry);

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.field, error ? styles.fieldError : null, disabled ? styles.fieldDisabled : null]}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={brandColors.textDimOnNavy}
          secureTextEntry={secureTextEntry ? !visible : false}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoCorrect={autoCorrect}
          autoComplete={autoComplete as never}
          textContentType={textContentType as never}
          editable={!disabled}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          accessibilityLabel={accessibilityLabel || label}
          style={styles.input}
        />
        {showToggle ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={visible ? 'Hide password' : 'Show password'}
            hitSlop={10}
            onPress={() => setVisible((v) => !v)}
            style={styles.toggle}>
            <Text style={styles.toggleText}>{visible ? 'Hide' : 'Show'}</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {marginBottom: 16},
  label: {
    color: brandColors.textOnNavy,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
    marginBottom: 8,
  },
  field: {
    minHeight: 56,
    borderRadius: 15,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: brandColors.field,
    borderWidth: 1,
    borderColor: brandColors.fieldBorder,
  },
  fieldError: {borderColor: '#FF8A7A'},
  fieldDisabled: {opacity: 0.6},
  input: {
    flex: 1,
    color: brandColors.textOnNavy,
    fontSize: 16,
    lineHeight: 21,
    paddingVertical: 14,
  },
  toggle: {
    minWidth: 48,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingLeft: 12,
  },
  toggleText: {
    color: brandColors.greenBright,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
  },
  error: {
    color: '#FFB4A8',
    fontSize: 13,
    lineHeight: 17,
    marginTop: 7,
  },
});
