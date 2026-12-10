export async function collectSyncReport(driver, wgInterface) {
  const peers = await driver.listPeers();
  return {
    wgInterface,
    peers: peers.map((p) => ({
      publicKey: p.publicKey,
      allowedIps: Array.isArray(p.allowedIps) ? [...p.allowedIps] : [],
    })),
  };
}
