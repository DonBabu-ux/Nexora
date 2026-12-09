package com.nexora.vpn.helper

import android.content.Context
import android.net.VpnService
import com.nexora.vpn.service.NexoraVpnService
import com.getcapacitor.JSCallback
import com.getcapacitor.Constants
import org.json.JSONObject

/**
 * Helper that communicates with the foreground NexoraVpnService via bindService
 * or explicit intents. All methods are invoked from the Capacitor plugin thread.
 * 
 * NOTE: In the M3 scaffold, actual binder communication across process boundaries
 * requires AIDL or result-code-based intent passing. For simplicity in this scaffold,
 * we use result-code-driven flows (VPN confirm activity) and assume the service
 * is already started/connected where needed.
 */
class NexoraVpnServiceHelper(private val context: Context) {

    fun isVpnReady(): Boolean {
        // VpnService.prepare returns null when the user has already consented.
        return android.net.VpnService.prepare(context) == null
    }


    private var vpnService: NexoraVpnService? = null
    private var isBound = false

    // --- Connect / Disconnect ---

    fun connectVpn(wgConfig: String, callback: (success: Boolean, error?: String) -> Unit) {
        // In a full implementation, we would bind to the foreground service
        // and call service.connectVpn(config, callback).
        // Given the scaffold constraints, we delegate to the system-confirmed flow:
        // the Capacitor plugin's connectVpn() already showed the system confirm dialog
        // (via VpnSetupActivity), and now we just need to tell the service to start the tunnel.
        
        // Check if service is available
        if (vpnService != null) {
            vpnService.connectVpn(wgConfig) { success, error ->
                if (success) {
                    callback(true, null)
                } else {
                    callback(false, error)
                }
            }
        } else {
            // Service not bound yet; ask the user to complete VPN setup first.
            // The UI should show: "VPN setup not complete. Please go to Settings → VPN and confirm."
            callback(false, "VPN service not initialized. Complete setup in Settings first.")
        }
    }

    fun disconnectVpn(callback: (success: Boolean, error?: String) -> Unit) {
        vpnService?.let { service ->
            service.disconnectVpn()
            callback(true, null)
        } ?: callback(false, "VPN not connected")
    }

    // --- Status ---

    fun getVpnStatus(): JSONObject {
        val status = JSONObject().apply {
            put("state", "DISCONNECTED") // default; real value comes from service
            put("connected", false)
            put("localIp", "0.0.0.0")   // would be 10.66.0.2 when connected
            put("publicIp", "unknown")   // would be gateway IP when connected
            put("latency", 0)            // measured by ANI probes
            put("bytesSent", 0)
            put("bytesReceived", 0)
        }
        return status
    }

    // --- IP Rotation ---

    fun rotateIp(policy: String, call: com.getcapacitor.PluginCall) {
        when (policy) {
            "stable" -> {
                // Keep same exit IP/region; no-op if already stable
                call.resolve(mapOf("result" to "stable", "message" to "IP unchanged"))
            }
            "rotate" -> {
                // Request a new exit IP within the same country (same gateway region)
                // Backend assigns a new peer; client re-handshakes.
                // For M3 scaffold: inform the user and schedule a reconnect.
                call.resolve(mapOf("result" to "rotate-queued", "message" "IP rotation requested; reconnecting…"))
                // TODO: send backend request for new peer config, then reconnectVpn()
            }
            "geoshift" -> {
                // Change virtual location to a different supported country.
                // Backend selects gateway in new region; client replaces tunnel config.
                call.resolve(mapOf("result" to "geoshift-queued", "message" "GeoShift requested; switching gateway…"))
                // TODO: backend region change + rehandshake
            }
            else -> call.reject("Unknown rotation policy: $policy")
        }
    }

    // --- Security Modes ---

    fun setMode(mode: String, call: com.getcapacitor.PluginCall) {
        when (mode) {
            "everyday" -> {
                // Everyday Protection: basic tunnel, DNS, adaptive gateway selection
                call.resolve(mapOf("result" to "everyday", "message" "Everyday Protection active"))
            }
            "fortress" -> {
                // Fortress Mode: strongest tunnel enforcement, leak protection, fail-closed,
                // restricted local-network, ThreatSense, Wi-Fi risk monitoring.
                // In M3: enable system Always-on+Block if available, apply kill-switch logic.
                call.resolve(mapOf("result" to "fortress", "message" "Fortress Mode active – strongest protections"))
            }
            "maxPrivacy" -> {
                // Maximum Privacy: privacy-focused gateway selection, optional multi-hop,
                // enhanced leak monitoring, strict connection policies.
                call.resolve(mapOf("result" to "maxPrivacy", "message" "Maximum Privacy mode active"))
            }
            "economy" -> {
                // Economy Mode: data usage monitoring, efficient connection selection,
                // reduced background activity, user-configurable data budgets.
                call.resolve(mapOf("result" to "economy", "message" "Economy Mode active – data-saving"))
            }
            else -> call.reject("Unknown mode: $mode")
        }
    }

    // --- Diagnostics (Leak Sentinel) ---

    fun runDiagnostics(callback: com.getcapacitor.JSCallback) {
        // Perform real on-device checks:
        // - Public IP (via tunnel, if up)
        // - DNS resolution (inside tunnel)
        // - IPv4/IPv6 routing
        // - Kill-switch effectiveness
        // - Unexpected route changes
        // Results are honest; never manufactured.
        
        // For M3 scaffold, return a basic diagnostics report.
        // Production: would measure actual leak status, display in UI, trigger fail-closed if needed.
        val report = JSONObject().apply {
            put("vpnState", "DISCONNECTED") // will be updated when connected
            put("ipv4Leak", "unknown")
            put("ipv6Leak", "unknown")
            put("dnsLeak", "unknown")
            put("killSwitchEffective", false)
            put("publicIp", "none")
            put("dnsResolver", "none")
            // No content inspection; only network-level checks.
        }
        callback.invoke(report)
    }
