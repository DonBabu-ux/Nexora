export const colors = {
  bg: '#0A0D10',
  bgElevated: '#12171C',
  bgCard: '#151B21',
  border: '#24313A',
  borderSoft: '#1C262E',
  text: '#F3F6F8',
  textMuted: '#98A8B3',
  textDim: '#6F7F8A',
  accent: '#FF4F8B', // restrained pink
  accentSoft: '#FF7AA8',
  blue: '#39A7FF',   // electric blue
  success: '#35D49A',
  warn: '#F2C14E',
  danger: '#FF6B6B',
  off: '#5A6A74',
} as const;

/**
 * Kenya Konnect welcome/auth palette.
 *
 * This is intentionally separate from `colors.accent`: the existing tab/app
 * theme is not being redesigned as part of the authentication work.
 */
export const brandColors = {
  navy950: '#030A16',
  navy900: '#071426',
  navy800: '#0B1E35',
  navy700: '#122B47',
  field: '#0A1B2E',
  fieldBorder: '#2A435C',
  textOnNavy: '#F5F9FC',
  textMutedOnNavy: '#C3D4E2',
  textDimOnNavy: '#8AA2B5',
  green: '#19B765',
  greenBright: '#2BD576',
  greenBorder: '#63E39A',
  greenText: '#D9FFE9',
  pink: '#FF4F8B',
  red: '#D43D2A',
  black: '#111111',
  white: '#FFFFFF',
  trustPanel: 'rgba(4, 18, 32, 0.72)',
  hairline: 'rgba(255, 255, 255, 0.34)',
} as const;
