import React from 'react';
import Svg, {Circle, Path, Rect} from 'react-native-svg';

/**
 * Kenya Konnect dimensional icon set (stroke-based SVG, no emoji/placeholders).
 * Deliberately dependency-free: react-native-svg is already pinned in the
 * project, avoiding new native-library compatibility risk under RN 0.74.5.
 * Paths are original simple geometric strokes in a 24×24 grid.
 */

type Props = {size?: number; color?: string; strokeWidth?: number};

function Base({size = 22, color = '#FFFFFF', strokeWidth = 1.9, children}: Props & {children: React.ReactNode}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden>
      {children}
    </Svg>
  );
}

const S = (color: string, w: number) => ({fill: 'none', stroke: color, strokeWidth: w, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const});

export function HomeIcon(props: Props) {
  const {color = '#FFF', strokeWidth = 1.9} = props;
  return (
    <Base {...props}>
      <Path d="M4 11 L12 4 L20 11" {...S(color, strokeWidth)} />
      <Path d="M6.5 9.5 V20 H17.5 V9.5" {...S(color, strokeWidth)} />
    </Base>
  );
}

export function NetworkIcon(props: Props) {
  const {color = '#FFF', strokeWidth = 1.8} = props;
  return (
    <Base {...props}>
      <Circle cx={12} cy={12} r={8.5} fill="none" stroke={color} strokeWidth={strokeWidth} />
      <Path d="M3.5 12 H20.5 M12 3.5 C14.5 6.5 14.5 17.5 12 20.5 C9.5 17.5 9.5 6.5 12 3.5 Z" {...S(color, 1.6)} />
    </Base>
  );
}

export function ShieldIcon(props: Props) {
  const {color = '#FFF', strokeWidth = 1.9} = props;
  return (
    <Base {...props}>
      <Path d="M12 3 L20 5.8 V11.5 C20 16.4 16.9 19.4 12 21.2 C7.1 19.4 4 16.4 4 11.5 V5.8 Z" {...S(color, strokeWidth)} />
      <Path d="M8.6 11.6 L11 14 L15.6 9.4" {...S(color, 2)} />
    </Base>
  );
}

export function ProfileIcon(props: Props) {
  const {color = '#FFF', strokeWidth = 1.9} = props;
  return (
    <Base {...props}>
      <Circle cx={12} cy={8.2} r={3.6} fill="none" stroke={color} strokeWidth={strokeWidth} />
      <Path d="M5 20 C6.2 16.4 8.8 14.8 12 14.8 C15.2 14.8 17.8 16.4 19 20" {...S(color, strokeWidth)} />
    </Base>
  );
}

export function WifiIcon(props: Props) {
  const {color = '#FFF', strokeWidth = 1.9} = props;
  return (
    <Base {...props}>
      <Path d="M4.5 10.5 A11 11 0 0 1 19.5 10.5 M7.4 14 A7 7 0 0 1 16.6 14 M10.2 17.2 A3.2 3.2 0 0 1 13.8 17.2" {...S(color, strokeWidth)} />
      <Circle cx={12} cy={19.4} r={1.15} fill={color} />
    </Base>
  );
}

export function ServerIcon(props: Props) {
  const {color = '#FFF', strokeWidth = 1.9} = props;
  return (
    <Base {...props}>
      <Rect x={4} y={4} width={16} height={7} rx={2} {...S(color, strokeWidth)} />
      <Rect x={4} y={13} width={16} height={7} rx={2} {...S(color, strokeWidth)} />
      <Circle cx={8} cy={7.5} r={1} fill={color} />
      <Circle cx={8} cy={16.5} r={1} fill={color} />
    </Base>
  );
}

export function LockIcon(props: Props) {
  const {color = '#FFF', strokeWidth = 1.9} = props;
  return (
    <Base {...props}>
      <Rect x={5.5} y={10.5} width={13} height={9.5} rx={2} {...S(color, strokeWidth)} />
      <Path d="M8.5 10.5 V8 A3.5 3.5 0 0 1 15.5 8 V10.5" {...S(color, strokeWidth)} />
      <Circle cx={12} cy={15.2} r={1.5} fill={color} />
    </Base>
  );
}

export function SmartphoneIcon(props: Props) {
  const {color = '#FFF', strokeWidth = 1.9} = props;
  return (
    <Base {...props}>
      <Rect x={7} y={3} width={10} height={18} rx={2.4} {...S(color, strokeWidth)} />
      <Path d="M10.8 18.2 H13.2" {...S(color, strokeWidth)} />
    </Base>
  );
}

export function GearIcon(props: Props) {
  const {color = '#FFF', strokeWidth = 1.8} = props;
  return (
    <Base {...props}>
      <Circle cx={12} cy={12} r={3.2} fill="none" stroke={color} strokeWidth={strokeWidth} />
      <Path d="M12 3.4 V6 M12 18 V20.6 M3.4 12 H6 M18 12 H20.6 M5.9 5.9 L7.8 7.8 M16.2 16.2 L18.1 18.1 M18.1 5.9 L16.2 7.8 M7.8 16.2 L5.9 18.1" {...S(color, strokeWidth)} />
    </Base>
  );
}

export function BellIcon(props: Props) {
  const {color = '#FFF', strokeWidth = 1.9} = props;
  return (
    <Base {...props}>
      <Path d="M6 16.5 V11 A6 6 0 0 1 18 11 V16.5 L19.5 19 H4.5 Z" {...S(color, strokeWidth)} />
      <Path d="M10 21 a2.2 2.2 0 0 0 4 0" {...S(color, strokeWidth)} />
    </Base>
  );
}

export function ChartIcon(props: Props) {
  const {color = '#FFF', strokeWidth = 1.9} = props;
  return (
    <Base {...props}>
      <Path d="M4 4 V20 H20" {...S(color, strokeWidth)} />
      <Path d="M8 16 L12 11 L15 13 L19 7" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </Base>
  );
}

export function CardIcon(props: Props) {
  const {color = '#FFF', strokeWidth = 1.9} = props;
  return (
    <Base {...props}>
      <Rect x={3.5} y={6} width={17} height={12.5} rx={2.4} {...S(color, strokeWidth)} />
      <Path d="M3.5 10.5 H20.5 M7 15 H11" {...S(color, strokeWidth)} />
    </Base>
  );
}

export function RefreshIcon(props: Props) {
  const {color = '#FFF', strokeWidth = 1.9} = props;
  return (
    <Base {...props}>
      <Path d="M19.5 12 A7.5 7.5 0 1 1 17.3 6.6" {...S(color, strokeWidth)} />
      <Path d="M20 3.5 V7.5 H16" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </Base>
  );
}

export function DnsIcon(props: Props) {
  const {color = '#FFF', strokeWidth = 1.9} = props;
  return (
    <Base {...props}>
      <Path d="M5 5 H19 M5 10 H19 M5 15 H13 M5 20 H13" {...S(color, strokeWidth)} />
      <Circle cx={17.5} cy={17.5} r={2.4} fill="none" stroke={color} strokeWidth={strokeWidth} />
    </Base>
  );
}

export function SunIcon(props: Props) {
  const {color = '#FFF', strokeWidth = 1.9} = props;
  return (
    <Base {...props}>
      <Circle cx={12} cy={12} r={3.8} fill="none" stroke={color} strokeWidth={strokeWidth} />
      <Path d="M12 3 V5.5 M12 18.5 V21 M3 12 H5.5 M18.5 12 H21 M5.6 5.6 L7.4 7.4 M16.6 16.6 L18.4 18.4 M18.4 5.6 L16.6 7.4 M7.4 16.6 L5.6 18.4" {...S(color, strokeWidth)} />
    </Base>
  );
}

export function StarIcon({size = 20, color = '#FFF', filled = false}: Props & {filled?: boolean}) {
  return (
    <Base size={size} color={color}>
      <Path
        d="M12 3.6 L14.4 8.6 L19.9 9.3 L15.9 13.1 L16.9 18.5 L12 15.9 L7.1 18.5 L8.1 13.1 L4.1 9.3 L9.6 8.6 Z"
        fill={filled ? color : 'none'}
        stroke={color}
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
    </Base>
  );
}

export function ClockIcon(props: Props) {
  const {color = '#FFF', strokeWidth = 1.9} = props;
  return (
    <Base {...props}>
      <Circle cx={12} cy={12} r={8.5} fill="none" stroke={color} strokeWidth={strokeWidth} />
      <Path d="M12 7.5 V12 L15 14" {...S(color, strokeWidth)} />
    </Base>
  );
}

export function MapPinIcon(props: Props) {
  const {color = '#FFF', strokeWidth = 1.9} = props;
  return (
    <Base {...props}>
      <Path d="M12 21 C12 21 5.5 15.2 5.5 10.2 A6.5 6.5 0 0 1 18.5 10.2 C18.5 15.2 12 21 12 21 Z" {...S(color, strokeWidth)} />
      <Circle cx={12} cy={10.2} r={2.3} fill="none" stroke={color} strokeWidth={strokeWidth} />
    </Base>
  );
}

export function MoonIcon(props: Props) {
  const {color = '#FFF', strokeWidth = 1.9} = props;
  return (
    <Base {...props}>
      <Path d="M20 14.5 A8 8 0 1 1 9.5 4 A6.2 6.2 0 0 0 20 14.5 Z" {...S(color, strokeWidth)} />
    </Base>
  );
}
