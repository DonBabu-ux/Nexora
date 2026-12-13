import React from 'react';
import Svg, {Circle, Path, Rect} from 'react-native-svg';

type IconProps = {size?: number; color?: string};

export function MailIcon({size = 24, color = '#FFFFFF'}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden>
      <Rect x={3} y={5.5} width={18} height={13} rx={2} fill="none" stroke={color} strokeWidth={1.9} />
      <Path d="M4 7.2 L12 13.2 L20 7.2" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function UserPlusIcon({size = 24, color = '#FFFFFF'}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden>
      <Circle cx={10} cy={8} r={3.6} fill="none" stroke={color} strokeWidth={1.9} />
      <Path
        d="M3.8 20.2 C4.6 16.7 6.9 15 10 15 C12.1 15 13.9 15.8 15.1 17.3"
        fill="none"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
      <Path d="M18.8 14 V21 M15.3 17.5 H22.3" stroke={color} strokeWidth={1.9} strokeLinecap="round" />
    </Svg>
  );
}

export function GuestIcon({size = 24, color = '#FFFFFF'}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden>
      <Circle cx={12} cy={12} r={8.6} fill="none" stroke={color} strokeWidth={1.7} strokeDasharray="3.2 2.4" />
      <Circle cx={12} cy={10.1} r={2.45} fill="none" stroke={color} strokeWidth={1.8} />
      <Path
        d="M7.3 18.1 C8.2 15.9 9.9 14.8 12 14.8 C14.1 14.8 15.8 15.9 16.7 18.1"
        fill="none"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function ShieldCheckIcon({size = 26, color = '#2BD576'}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden>
      <Path
        d="M12 2.8 L20 5.5 V11.5 C20 16.6 16.8 19.7 12 21.5 C7.2 19.7 4 16.6 4 11.5 V5.5 Z"
        fill="none"
        stroke={color}
        strokeWidth={1.9}
        strokeLinejoin="round"
      />
      <Path d="M8.3 11.8 L11 14.4 L15.9 9.4" fill="none" stroke={color} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function ChevronLeftIcon({size = 24, color = '#FFFFFF'}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden>
      <Path d="M14.5 4.5 L7.5 12 L14.5 19.5" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function GoogleIcon({size = 22}: {size?: number}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" accessibilityElementsHidden>
      <Path
        fill="#FFC107"
        d="M43.611 20.083H42V20H24v8h11.303C33.654 32.657 29.223 36 24 36c-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"
      />
      <Path
        fill="#FF3D00"
        d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"
      />
      <Path
        fill="#4CAF50"
        d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"
      />
      <Path
        fill="#1976D2"
        d="M43.611 20.083H42V20H24v8h11.303c-.792 2.237-2.231 4.166-4.087 5.571l6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"
      />
    </Svg>
  );
}
