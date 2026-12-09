package com.nexora.vpn.setup

import android.app.Activity
import android.content.Intent
import android.net.VpnService
import android.os.Bundle
import android.util.Log
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import android.widget.Toast

/**
 * VpnSetupActivity — prompts the user to confirm VPN tunnel establishment.
 * This is the UI layer that sits above NexoraVpnService.
 * 
 * Flow:
 * 1. Capacitor plugin calls this activity via launchVpnSetup().
 * 2. ActivityResultLauncher contracts the system VPN confirm dialog.
 * 3. On user confirmation, NexoraVpnService.connectVpn() is called.
 * 4. On cancellation, the app informs the user and returns to home.
 */
class VpnSetupActivity : Activity() {

    // Contract for the system VPN confirmation result
    private val vpnResultLauncher: ActivityResultLauncher<Intent> = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            // User accepted the VPN profile; proceed to start the tunnel.
            Log.i("VpnSetup", "User accepted VPN configuration")
            // TODO: retrieve the configured NexoraVpnService instance and call connectVpn()
            // In the Capacitor plugin flow, the plugin holds the service binder and calls connectVpn().
            Toast.makeText(this, "VPN configuration accepted – connecting…", Toast.LENGTH_LONG).show()
        } else {
            // User declined the VPN profile.
            Log.w("VpnSetup", "User declined VPN configuration")
            Toast.makeText(this, "VPN setup cancelled by user", Toast.LENGTH_LONG).show()
            // Return to main screen; the app may offer to retry or explain why VPN is needed.
            finish()
        }
    }

    /** Invoked from the Capacitor plugin or native code to start the VPN setup flow. */
    fun launchVpnSetup(service: com.nexora.vpn.service.NexoraVpnService) {
        // Build an Intent that asks the user to confirm the VPN profile.
        // The system will display the configured local address, remote endpoint, and data usage warning.
        val vpnservice = android.net.VpnService.prepare(this)
        if (vpnservice) {
            // VPN is already configured and ready for the user to accept.
            val confirmIntent = vpnservice.createVpnConfirmationIntent()
            vpnResultLauncher.launch(confirmIntent)
        } else {
            // VPN is not yet configured; the user must add it in System Settings first.
            // We can prompt them, or the Capacitor plugin can handle the "prepare" flow.
            Log.w("VpnSetup", "VPN not prepared; user must add VPN profile in Settings first")
            Toast.makeText(this, "Please add NEXORA VPN in Settings → Network & Internet → VPN first", Toast.LENGTH_LONG).show()
            finish()
        }
    }

    // Called when the activity is created; this is the main entry point.
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // No UI layout needed — we just prompt the system VPN confirm dialog.
        // The Capacitor plugin typically calls launchVpnSetup() after the backend
        // has registered the WireGuard config with the control plane.
        // For now, just finish with a message; the real flow is plugin-driven.
        Log.d("VpnSetup", "VpnSetupActivity created (plugin-driven flow expected)")
        // Example: if we had a pre-configured config from intent extras:
        // val config = intent.getStringExtra("wg_config")
        // if (config != null) { /* proceed */ }
        finish()
    }
}
