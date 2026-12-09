export async function registerTrustedDevice({ owner_user_id, target_device_id, mesh_public_key }) {
  return { success: true, device: { device_id: target_device_id, mesh_public_key, role: 'member', added_at: new Date().toISOString(), last_seen_at: null, owner_user_id }, message: 'Registered (scaffold)' };
}
export async function listTrustedDevices(_ownerUserId) { return []; }
export async function removeTrustedDevice() { return { success: true }; }
export async function createPrivateNetwork(ownerUserId, networkName) { return { network_id: 'pending', owner_user_id: ownerUserId, network_name: networkName, mesh_public_key: 'pending', created_at: new Date().toISOString(), member_count: 1 }; }
export async function getPrivateNetwork() { return null; }
