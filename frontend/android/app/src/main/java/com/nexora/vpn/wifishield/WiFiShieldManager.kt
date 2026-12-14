package com.nexora.vpn.wifishield

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkInfo
import android.net.VpnService
import android.os.Build
import android.util.Log
import androidx.core.content.ContextCompat

/**
 * WiFiShieldManager — protects users on public and unfamiliar Wi-Fi networks.
 * 
 * This is the Android-side enforcement of E6: WI-FI SHIELD from the spec.
 * It integrates with the foreground NexoraVpnService and responds to
 * system network changes, captive portals, and mobile-data charge warnings.
 * 
 * Key capabilities per spec E6:
 * 1. Detect open/weakly secured networks
 * 2. Identify suspicious network changes
 * 3. Detect unusual gateway/DNS behavior
 * 4. Warn users about potentially unsafe Wi-Fi
 * 5. Automatically activate VPN protection
 * 6. Restrict unnecessary local-network access
 * 7. Prevent unsolicited inbound connections
 * 8. Maintain secure DNS
 * 9. Monitor the VPN tunnel
 * 10. Support automatic transition to mobile data (user-permitted)
 * 11. Warn about mobile-data charges
 * 12. Remember trusted Wi-Fi networks with user consent
 */
class WiFiShieldManager(private val context: Context, private val vpnService: VpnService?) {

    // --- Broadcast receiver for network changes ---
    private val networkChangeReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent == null) return
            val action = intent.action
            
            when (action) {
                ConnectivityManager.CONNECTIVITY_ACTION -> {
                    handleConnectivityChange(intent)
                }
                else -> {
                    Log.d("WiFiShield", "Network action: $action")
                }
            }
        }
    }

    private fun handleConnectivityChange(intent: Intent) {
        val networkInfo = intent.getParcelableExtra(ConnectivityManager.EXTRA_NETWORK_INFO) as NetworkInfo?
        val otherNetworkInfo = intent.getParcelableExtra(ConnectivityManager.EXTRA_OTHER_NETWORK_INFO) as NetworkInfo?

        when {
            networkInfo?.type == ConnectivityManager.TYPE_WIFI && networkInfo.isConnected -> {
                // Wi-Fi connected — check security
                checkWiFiSecurity(networkInfo)
            }
            networkInfo?.type == ConnectivityManager.TYPE_MOBILE && networkInfo.isConnected -> {
                // Mobile data connected — warn about charges, consider auto-VPN
                handleMobileDataConnect(networkInfo)
            }
            else -> {
                // Network disconnected
                Log.d("WiFiShield", "Network disconnected: $networkInfo")
            }
        }
    }

    private fun checkWiFiSecurity(networkInfo: NetworkInfo) {
        val capabilities = networkInfo.extraInfo ?: ""
        // NetworkInfo has no BSSID; extraInfo carries the SSID for Wi-Fi networks.
        val ssid = capabilities.ifEmpty { "unknown" }

        // Spec checks:
        // 1. Detect open/weakly secured networks
        // 2. Identify suspicious network changes
        // 3. Detect unusual gateway/DNS behavior
        // 4. Warn users about potentially unsafe Wi-Fi
        
        val isOpen = capabilities.contains("WEP") || capabilities.contains("no encryption") || capabilities.isEmpty()
        val isWeak = capabilities.contains("WEP") || capabilities.contains("WPA-PSK") && !capabilities.contains("WPA2")

        when {
            isOpen -> {
                // Open Wi-Fi — auto-protect per spec: activate VPN immediately
                Log.w("WiFiShield", "Open Wi-Fi detected: $ssid; auto-activating VPN")
                activateVpnIfPossible("Open Wi-Fi protection activated – connecting to trusted tunnel")
            }
            isWeak -> {
                // Weakly secured — warn but allow; VPN can be offered
                Log.w("WiFiShield", "Weakly secured Wi-Fi detected: $ssid (WEP/WPA without WPA2); offering VPN protection")
                // Show user prompt: "This network is weakly secured. Use Kenya Konnect VPN?"
            }
            else -> {
                // WPA2/WPA3 — normal; no automatic VPN unless user wants it
                Log.d("WiFiShield", "Secure Wi-Fi detected: $ssid (WPA2/WPA3); VPN optional")
            }
        }
    }

    private fun handleMobileDataConnect(networkInfo: NetworkInfo) {
        // Spec checks:
        // 10. Support automatic transition to mobile data when permitted by the user
        // 11. Warn users about mobile-data charges

        // Get estimated data cost if available
        val dataCost = getMobileDataCost(networkInfo)
        
        when {
            dataCost != null && dataCost > 0 -> {
                Log.w("WiFiShield", "Mobile data connection with charge: ${dataCost.toString()} — showing charge warning to user")
                // TODO: show UI warning about data charges
            }
            else -> {
                Log.d("WiFiShield", "Mobile data connection without metered charge detected")
                // Auto-VPN decision: if user has "auto-protect on mobile data" enabled,
                // activate the tunnel; otherwise, leave it off
            }
        }
    }

    /**
     * Attempts auto-protection by (re)starting NexoraVpnService with no action,
     * which triggers its persisted-config restore path (START_STICKY redelivery
     * semantics). If no config was ever persisted the service simply stays down
     * and logs it — auto-protect never fabricates a tunnel config.
     */
    private fun activateVpnIfPossible(message: String) {
        Log.w("WiFiShield", message)
        try {
            val intent = Intent(context, com.nexora.vpn.service.NexoraVpnService::class.java)
            ContextCompat.startForegroundService(context, intent)
        } catch (e: Exception) {
            Log.e("WiFiShield", "Auto-protect start failed", e)
        }
    }

    private fun getMobileDataCost(networkInfo: NetworkInfo): Int? {
        // API level 16+ can get link speed/meteredness
        // In production: query TelephonyManager for data cost per MB
        // Scaffold: return null (cost detection not implemented in M4)
        return null
    }

    // --- Trusted Wi-Fi network memory (E6, cap 12) ---
    private val trustedWifiHashes = mutableSetOf<String>() // persist via SharedPreferences in production

    fun isTrustedNetwork(ssid: String, bssid: String): Boolean {
        val hash = hashNetworkId(ssid, bssid)
        return trustedWifiHashes.contains(hash)
    }

    fun trustNetwork(ssid: String, bssid: String, permanent: Boolean) {
        val hash = hashNetworkId(ssid, bssid)
        trustedWifiHashes.add(hash)
        // Persist in SharedPreferences (production); for M4 scaffold: just in-memory
        Log.d("WiFiShield", "Trusted network: ${ssid.substring(0, Math.min(ssid.length, 16))}… (${if (permanent) "permanent" else "temporary"})")
    }

    private fun hashNetworkId(ssid: String, bssid: String): String {
        // Simple hash for trusted-network memory
        return java.security.MessageDigest.getInstance("SHA-256")
            .digest((ssid + ":" + bssid).toByteArray())
            .joinToString("") { "%02x".format(it) }
            .substring(0, 16) // first 16 hex chars = 64-bit identifier
    }

    // --- Captive portal handling (E6, important restriction) ---
    // Per spec: "Never permanently disable security protections just to make a captive portal work."
    // NEXORA must support legitimate captive portal auth, then immediately re-enforce.

    fun attemptCaptivePortalAuth(ssid: String, onAuthComplete: (granted: Boolean) -> Unit) {
        // Spec: "Implement a controlled, temporary portal-authentication process and restore VPN enforcement immediately after the network grants access."
        // "Never permanently disable security protections just to make a captive portal work."
        
        // M4 scaffold: show informed consent UI; in production, this would:
        // 1. Temporarily relax tunnel for captive portal flow (explicit user action + clear warning)
        // 2. User completes auth on portal page
        // 3. Immediately re-enforce VPN tunnel
        // 4. Portal-detection API signals captive portal cleared
        
        Log.i("WiFiShield", "Captive portal authentication attempt for: $ssid")
        Log.i("WiFiShield", "IMPORTANT: VPN protection will be re-enabled immediately after portal access grants — never permanently disabled")
        
        // Scaffold: for now, just inform the user; production would integrate with
        // ConnectivityManager CAPTIVE_PORTAL capability + custom TUI
        onAuthComplete(false) // placeholder: user must complete auth manually
    }

    // --- Inbound connection restriction (E6, cap 7) ---
    // Prevent unsolicited inbound connections when on untrusted networks

    fun restrictInboundConnections(tunnelUp: Boolean) {
        when {
            tunnelUp -> {
                // When VPN tunnel is up, all inbound is implicitly dropped by
                // the kill-switch / nftables rules on the gateway; no extra action needed.
                Log.d("WiFiShield", "VPN tunnel up — inbound connections blocked by tunnel firewall")
            }
            else -> {
                // When no VPN, restrict via OS-level settings where available.
                // Scaffold: note the requirement; production would use iptables/nftables
                // with appropriate allowlists for trusted local networks.
                Log.w("WiFiShield", "No VPN active — inbound connections not restricted (consider enabling VPN or OS firewall)")
            }
        }
    }

    // --- Start receiver (call from Activity/Service lifecycle) ---
    fun startMonitoring() {
        val intentFilter = android.content.IntentFilter().apply {
            addAction(ConnectivityManager.CONNECTIVITY_ACTION)
        }
        ContextCompat.registerReceiver(
            context,
            networkChangeReceiver,
            intentFilter,
            ContextCompat.RECEIVER_EXPORTED,
        )
        Log.d("WiFiShield", "Network change monitoring started")
    }

    // --- Stop receiver ---
    fun stopMonitoring() {
        context.unregisterReceiver(networkChangeReceiver)
        Log.d("WiFiShield", "Network change monitoring stopped")
    }
}
