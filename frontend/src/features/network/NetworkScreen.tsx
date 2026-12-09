import React from 'react';
import {Screen} from '../../components/common/Screen';
import {Card} from '../../components/cards/Card';
import {Title, Body, H2} from '../../components/common/Text';

export default function NetworkScreen() {
  return (
    <Screen>
      <Card>
        <Title>Network</Title>
        <Body>Gateway selection, Network DNA, PathFusion, and GeoShift will appear here as they are implemented.</Body>
      </Card>
      <Card>
        <H2>Servers</H2>
        <Body>No gateway data shown until fetched from the control plane. No fake locations/latency.</Body>
      </Card>
      <Card>
        <H2>GeoShift</H2>
        <Body>Stable Identity / IP Rotation / Country switching require provisioned gateways. Not active in this build.</Body>
      </Card>
    </Screen>
  );
}
