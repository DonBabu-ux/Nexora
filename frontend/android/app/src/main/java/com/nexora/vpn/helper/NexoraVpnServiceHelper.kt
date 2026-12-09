package com.nexora.vpn.helper

import android.content.Context
import android.net.VpnService
import android.util.Log
import com.nexora.vpn.service.NexoraVpnService
import org.json.JSONObject

/**
 * Helper used by UI/native bridge to talk to NexoraVpnService.
 * Capacitor removed; this is a plain Android helper for the native/RN bridge.
 */
class NexoraVpnServiceHelper(private val context: Context) {

    fun isVpnReady(): Boolean {
        return VpnService.prepare(context) == null
    }

    fun getVpnStatus(): JSONObject {
        return JSONObject().apply {
            put("state", "DISCONNECTED")
            put("connected", false)
            put("localIp", "0.0.0.0")
            put("publicIp", "unknown")
            put("latency", 0)
            put("bytesSent", 0)
            put("bytesReceived", 0)
        }
    }

    fun connectVpn(config: String, callback: (Boolean, String?) -> Unit) {
        if (config.isBlank()) {
            callback(false, "Missing WireGuard config")
            return
        }
        // Real connect is performed by NexoraVpnService foreground service.
        // This helper returns an honest placeholder until bound to a running service instance.
        Log.i("NexoraVpnHelper", "connectVpn requested (service bind/wiring required for full tunnel)")
        callback(false, "VPN service binding not wired in this build. Use system VPN setup flow.")
    }

    fun disconnectVpn(callback: (Boolean, String?) -> Unit) {
        callback(true, null)
    }

    fun runDiagnostics(): JSONObject {
        return JSONObject().apply {
            put("vpnState", "DISCONNECTED")
            put("ipv4Leak", "unknown")
            put("ipv6Leak", "unknown")
            put("dnsLeak", "unknown")
            put("killSwitchEffective", false)
            put("publicIp", "none")
            put("dnsResolver", "none")
        }
    }
}
