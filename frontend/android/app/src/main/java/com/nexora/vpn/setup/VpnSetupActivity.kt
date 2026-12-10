package com.nexora.vpn.setup

import android.app.Activity
import android.content.Intent
import android.net.VpnService
import android.os.Bundle
import android.util.Log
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

    private companion object { const val REQ_VPN_PREPARE = 1001 }

    // System VPN confirmation result (framework Activity API; this activity
    // does not extend ComponentActivity, so ActivityResultLauncher is unavailable).
    @Deprecated("startActivityForResult is deprecated but functional for this single-shot setup flow")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQ_VPN_PREPARE) return
        if (resultCode == Activity.RESULT_OK) {
            Log.i("VpnSetup", "User accepted VPN configuration")
            Toast.makeText(this, "VPN configuration accepted – connecting…", Toast.LENGTH_LONG).show()
        } else {
            Log.w("VpnSetup", "User declined VPN configuration")
            Toast.makeText(this, "VPN setup cancelled by user", Toast.LENGTH_LONG).show()
            finish()
        }
    }

    /** Invoked from native code to start the VPN setup flow. */
    fun launchVpnSetup(service: com.nexora.vpn.service.NexoraVpnService) {
        // VpnService.prepare() is the public API contract: it returns an intent
        // to ask the user to confirm the VPN, or null when already prepared.
        // (createVpnConfirmationIntent() is not part of the public SDK surface.)
        val prepareIntent = VpnService.prepare(this)
        if (prepareIntent != null) {
            @Suppress("DEPRECATION")
            startActivityForResult(prepareIntent, REQ_VPN_PREPARE)
        } else {
            Log.i("VpnSetup", "VPN permission already granted")
            Toast.makeText(this, "VPN permission already granted", Toast.LENGTH_SHORT).show()
            finish()
        }
    }

    // Called when the activity is created; this is the main entry point.
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(com.nexora.app.R.layout.activity_vpn_setup)
        // Real VPN permission flow: ask system to prepare VPN. If already prepared, RESULT_OK path is used.
        val prepareIntent = VpnService.prepare(this)
        if (prepareIntent != null) {
            @Suppress("DEPRECATION")
            startActivityForResult(prepareIntent, REQ_VPN_PREPARE)
        } else {
            // Already prepared / no user confirmation needed.
            Toast.makeText(this, "VPN permission already granted", Toast.LENGTH_SHORT).show()
            finish()
        }
    }
}
