import React from 'react';
import Svg, {Circle, Path, Rect} from 'react-native-svg';
import {brandColors} from '../../theme/colors';

type Props = {
  size?: number;
};

/**
 * Kenya Konnect emblem: a bold K crossed by the black/red/green ribbon,
 * with a small shield-and-lock detail at the upper right.
 */
export function BrandLogo({size = 80}: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 96 96" accessibilityLabel="Kenya Konnect logo">
      {/* K */}
      <Path d="M25 13 V83" stroke={brandColors.white} strokeWidth={13} strokeLinecap="square" />
      <Path
        d="M73 13 L36 48 L73 83"
        fill="none"
        stroke={brandColors.white}
        strokeWidth={13}
        strokeLinecap="square"
        strokeLinejoin="miter"
      />

      {/* Kenyan ribbon crossing the lower half of the symbol */}
      <Path d="M10 56 C32 43 58 66 88 43 V52 C58 75 32 52 10 65 Z" fill={brandColors.red} />
      <Path d="M10 66 C32 53 58 76 88 53 V62 C58 85 32 62 10 75 Z" fill={brandColors.black} />
      <Path d="M10 76 C32 63 58 86 88 63 V72 C58 95 32 72 10 85 Z" fill={brandColors.green} />

      {/* Shield + lock detail */}
      <Path
        d="M69 5 L84 10 V22 C84 32 78 39 69 43 C60 39 54 32 54 22 V10 Z"
        fill={brandColors.navy900}
        stroke={brandColors.white}
        strokeWidth={2.4}
        strokeLinejoin="round"
      />
      <Path d="M64.5 22 V18.5 a4.5 4.5 0 0 1 9 0 V22" fill="none" stroke={brandColors.white} strokeWidth={2.2} />
      <Rect x={61.5} y={21.5} width={15} height={11} rx={2.2} fill={brandColors.white} />
      <Circle cx={69} cy={26.3} r={2} fill={brandColors.navy900} />
      <Rect x={68.25} y={26.5} width={1.5} height={3.4} fill={brandColors.navy900} />
    </Svg>
  );
}
