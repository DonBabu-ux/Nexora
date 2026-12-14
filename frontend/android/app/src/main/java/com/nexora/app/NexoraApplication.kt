package com.nexora.app

import android.app.Application
import android.util.Log
import com.nexora.vpn.service.NexoraVpnService

/**
 * Application-level holder for the VPN service instance.
 * The Capacitor plugin accesses this to call initVpn/connectVpn/disconnectVpn.
 * In a full implementation, this would use a ServiceStarter/IntentService pattern
 * or a bounded service, but for M3 scaffold we keep it simple.
 */
class NexoraApplication : Application() {

    // Singleton reference; safely published after onCreate()
    private var vpnService: NexoraVpnService? = null

    fun setVpnService(service: NexoraVpnService) {
        vpnService = service
    }

    fun getVpnService(): NexoraVpnService? = vpnService

    override fun onCreate() {
        super.onCreate()
        Log.i("NexoraApplication", "Kenya Konnect application started")
        // Network callbacks are registered by NexoraVpnService itself (onCreate).
    }
}
