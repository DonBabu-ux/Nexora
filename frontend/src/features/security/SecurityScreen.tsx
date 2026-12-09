import React from 'react';
import {Screen} from '../../components/common/Screen';
import {Card} from '../../components/cards/Card';
import {Title, Body, H2} from '../../components/common/Text';

export default function SecurityScreen() {
  return (
    <Screen>
      <Card>
        <Title>Security</Title>
        <Body>Honest status only. Checks are shown as “not run” until verified on-device.</Body>
      </Card>
      <Card><H2>Fortress Mode</H2><Body>Kill switch / full tunnel / DNS / IPv6 protection: requires active tunnel + on-device verification.</Body></Card>
      <Card><H2>Wi-Fi Shield</H2><Body>Network classification and auto-protect require Android network monitoring. Not yet verified.</Body></Card>
      <Card><H2>Leak Sentinel</H2><Body>IPv4/IPv6/DNS/public IP tests: not run.</Body></Card>
      <Card><H2>ThreatSense</H2><Body>DNS filtering stats shown only when real feed/blocking is active.</Body></Card>
    </Screen>
  );
}
