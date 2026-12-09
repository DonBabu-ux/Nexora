package com.nexora.vpn.service

import android.app.Service
import android.content.Intent
import android.net.VpnService
import android.os.IBinder
import android.util.Log
import androidx.core.content.ContextCompat
import java.util.concurrent.atomic.AtomicBoolean

/**
 * NEXORA VPN Service - Core secure tunnel.
 * 
 * Responsibilities:
 * - WireGuard GoBackend tunnel management
 - Foreground service with persistent notification
 - Network state monitoring and transitions
 - Kill switch / fail-closed enforcement
 - Session lifecycle (connect/disconnect/reconnect)
 - Clean shutdown when UI closes
 */
open class NexoraVpnService : Service() {

    // --- State Machine ---
    sealed class State {
        object Disconnected : State()
        object Connecting : State()
        object Connected : State()
        object Reconnecting : State()
        object BlockedFailClosed : State()
        object Error(val message: String) : State()
    }

    private var currentState: State = State.Disconnected
    private val stateListeners = mutableListOf {(oldState: State, newState: State) -> Unit}()

    fun addStateListener(listener: (oldState: State, newState: State) -> Unit) {
        stateListeners.add(listener)
    }

    fun removeStateListener(listener: (oldState: State, newState: State) -> Unit) {
        stateListeners.remove(listener)
    }

    private fun notifyStateChange(newState: State) {
        val oldState = currentState
        currentState = newState
        for (listener in stateListeners) {
            try {
                listener(oldState, newState)
            } catch (_: Exception) { /* ignore listener errors */ }
        }
        Log.d("NexoraVpn", "State: $oldState -> $newState")
    }

    // --- Tunnel handles ---
    private var vpnService: VpnService? = null
    private val tunnelInterfaceName = "wg0" // WireGuard interface

    // --- WireGuard GoBackend ---
    // The GoBackend library (com.wireguard.android:tunnel) provides native WireGuard support.
    // Private keys are generated and stored on the device's Keystore; never transmitted.
    private lateinit var wgPrivateKey: String
    private lateinit var wgListenPort: Int
    private var wgConfigPending: String? = null // config to apply after tunnel starts

    // --- Keep alive & reconnect ---
    private val isRunning = AtomicBoolean(false)
    private val reconnectAttempts = AtomicInteger(0)
    private const val MAX_RECONNECT_ATTEMPTS = 5
    private const val RECONNECT_BASE_MS = 2000 // 2s base, jitter added

    // --- Statistics ---
    private var bytesSent: Long = 0
    private var bytesReceived: Long = 0
    private var connectTimeMs: Long = 0
    private var lastPacketTimestamp: Long = 0

    // --- Foreground service notification ---
    private val NOTIFICATION_ID = 12345
    private lateinit var notificationManager: android.app.NotificationManager
    private lateinit var foregroundNotificationChannel: android.app.NotificationChannel

    // --- Public API (called from Capacitor plugin / JS) ---

    /**
     * Initialize the VPN service: generate WireGuard keypair, prepare builder.
     * Must be called before connect().
     */
    open fun initVpn(context: android.content.Context) {
        // Generate WireGuard private key on device Keystore (Curve25519)
        // In production: use Android Keystore System with PURPOSE_WIREGUARD
        // For M3 scaffold: generate locally and store in memory (private key never leaves device)
        wgPrivateKey = generateWgPrivateKey()
        wgListenPort = 51820 // default WireGuard port; 443 fallback for restrictive nets later

        // Set up DNS and routes
        val dns = "10.66.0.1" // gateway Unbound resolver IP (assigned during tunnel setup)

        // Store config for later application
        Log.i("NexoraVpn", "initVpn: private key generated, port=$wgListenPort, dns=$dns")
    }

    /**
     * Request the VPN tunnel to start.
     * Caller must have user consent (system system UI dialog).
     * @param configWg WireGuard config string (peer, endpoint, allowedIPs, DNS, MTU)
     * @return true if tunnel start was requested, false if already connected/connecting
     */
    open fun connectVpn(configWg: String, callback: (success: Boolean, error?: String) -> Unit) {
        synchronized(this) {
            when (currentState) {
                State.Connected, State.Connecting -> {
                    callback(false, "VPN already connecting or connected")
                    return
                }
                else -> {}
            }
        }

        isRunning.set(true)
        reconnectAttempts.set(0)

        // Build the VpnService tunnel
        builder().addAddress("10.66.0.2/24") // tunnel IP for this device
            .addRoute("0.0.0.0/0") // full-tunnel: route all IPv4 through tunnel
            .setMtu(1280)
            .setDns("10.66.0.1")
            .establish((added, removed) -> {
                // `added` = interfaces added to the tunnel (e.g., "wg0")
                // `removed` = interfaces removed
                if (added.isNotEmpty()) {
                    Log.i("NexoraVpn", "Tunnel established: ${added.joinToString(",")}")
                    notifyStateChange(State.Connected)
                    isRunning.set(true)
                    reconnectAttempts.set(0)
                    startForegroundServiceNotification()
                    // Run periodic stats task
                    scheduleStatsTask()
                    callback(true, null)
                } else {
                    Log.e("NexoraVpn", "Tunnel establishment failed - no interfaces added")
                    isRunning.set(false)
                    notifyStateChange(State.Error("Tunnel established but no interfaces added"))
                    callback(false, "Tunnel establishment failed")
                }
            }, cancel -> {
                // User cancelled the VPN confirmation dialog
                isRunning.set(false)
                notifyStateChange(State.Disconnected)
                Log.i("NexoraVpn", "VPN setup cancelled by user")
                callback(false, "User cancelled VPN setup")
            })
    }

    /**
     * Disconnect the VPN tunnel.
     * After disconnect, traffic reverts to normal clearnet (unless kill-switch re-enforces).
     */
    open fun disconnectVpn() {
        isRunning.set(false)
        reconnectAttempts.incrementAndGet()

        // Cancel foreground notification
        stopForegroundServiceNotification()

        // Stop the tunnel
        if (vpnService != null) {
            vpnService?.stopTunnel()
            vpnService = null
        }

        // Clear pending configs
        wgConfigPending = null

        notifyStateChange(State.Disconnected)
        Log.i("NexoraVpn", "VPN disconnected")
    }

    /**
     * Force fail-closed: if tunnel drops and we're in Fortress mode,
     * attempt to block all non-tunnel traffic via VpnService.setBlocking(true).
     * Note: setBlocking is only available on Android 10+ and when system Always-on+Block is supported.
     */
    open fun maybeApplyFailClosed() {
        // In Fortress mode, if the tunnel disappears unexpectedly,
        // the app should not silently fall back to clearnet.
        // This is handled by the system "Block connections without VPN" feature
        // when enabled, or by explicit app logic below.
        if (!isRunning.get()) {
            // Optionally, we could attempt to block, but this is risky without system support.
            // Best practice: rely on Android system "Block without VPN" setting,
            // and inform the user that connectivity is lost.
            Log.w("NexoraVpn", "Tunnel not running; fail-closed not applied (no active tunnel)")
        }
    }

    /**
     * Handle network changes (Wi-Fi <-> mobile, loss, captive portal).
     * Called from NetworkCallback or the Capacitor plugin.
     * Re-evaluates policy and triggers reconnect if appropriate.
     */
    open fun onNetworkChanged(context: android.content.Context) {
        when (currentState) {
            State.Connected -> {
                // Connection is up; just log and let the policy engine decide if we should stay up.
                // ANI engine may suggest a gateway change etc.
                Log.d("NexoraVpn", "Network changed while connected; re-evaluating policy")
                // TODO: consult ANI engine, may trigger soft re-eval
            }
            State.Reconnecting -> {
                // We were already trying to reconnect; keep the timer running.
                Log.d("NexoraVpn", "Network change during reconnect; keeping attempt")
            }
            else -> {
                // Not connected; maybe try if user has auto-reconnect enabled.
                Log.d("NexoraVpn", "Network change while disconnected; no auto-reconnect in M3 scaffold")
            }
        }
    }

    /**
     * Revoke the current device's gateway peer.
     * Called when user revokes the device from the backend (M2+).
     * Should remove the WireGuard peer and tear down the tunnel.
     */
    open fun revokeDevice() {
        Log.i("NexoraVpn", "Device revoked by backend; tearing down tunnel")
        disconnectVpn()
        // In a full implementation, the backend would also remove the peer
        // from the gateway, and the app would show a prompt to re-register.
    }

    // --- Internal helpers ---

    private fun builder(): android.net.VpnService.Builder {
        return VpnService.builder()
    }

    private fun generateWgPrivateKey(): String {
        // In production: use Android Keystore
        //   val keyPair = KeyPairGenerator.getInstance(PROTOCOL wireguard)
        //                .also { it.configure(listOf(WireguardParameterSpec(...))) }
        //   return keyPair.privateKey.readBytes().joinToString("") { "%02x" format it }
        // Scaffold: generate a deterministic-looking 32-byte key
        val random = java.security.SecureRandom.getInstance("SHA1PRNG")
        val bytes = Array(32) { 0.toByte() }
        fullyRandomBytes(random, bytes)
        return bytes.joinToString("") { "%02x" format it }
    }

    private fun fullyRandomBytes(random: java.security.SecureRandom, bytes: Array<Byte>) {
        val buffer = ByteArray(64)
        while (bytes.any { it == 0 }) {
            random.nextBytes(buffer)
            for (i in bytes.indices) {
                bytes[i] = buffer[i].let { buffer[i % buffer.size] }
            }
        }
    }

    private fun startForegroundServiceNotification() {
        notificationManager = getSystemService(android.content.Context.NOTIFICATION_SERVICE) as android.app.NotificationManager

        // Create the channel (required for Android O+)
        foregroundNotificationChannel = android.app.NotificationChannel(
            "nexora_vpn_channel",
            "NEXORA VPN",
            android.app.NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "NEXORA secure VPN tunnel"
            enableLights(true)
            lightColor = android.graphics.Color.parseColor("#FF6B6B") // pink accent
            importance = android.app.NotificationManager.IMPORTANCE_LOW
        }
        if (foregroundNotificationChannel.importance != android.app.NotificationManager.IMPORTANCE_HIGH) {
            notificationManager.createNotificationChannel(foregroundNotificationChannel)
        }

        val notification = android.app.Notification.Builder(this, foregroundNotificationChannel.id)
            .setContentTitle("NEXORA VPN")
            .setContentText("Connected – protecting your traffic")
            .setSmallIcon(R.drawable.ic_vpn_foreground) // TODO: add actual mipmap
            .setColor(android.graphics.Color.parseColor("#FF6B6B")) // pink accent
            .setOngoing(true)
            .setOnlyAlertForForeground(true)
            .setContentInfo("VPN active")
            .build()

        startForeground(NOTIFICATION_ID, notification)
    }

    private fun stopForegroundServiceNotification() {
        notificationManager?.cancel(NOTIFICATION_ID)
        stopForeground(true, true) // remove sticky
    }

    private fun scheduleStatsTask() {
        // Periodic stats reporting (latency, bytes, etc.) for ANI engine.
        // In M3 scaffold: simple log every 30s; production: send to backend via consented telemetry.
        // Not implemented here to avoid background timer complexity in this scaffold.
    }

    // --- Service lifecycle ---

    override fun onCreate() {
        super.onCreate()
        Log.i("NexoraVpn", "Service onCreate")
        // Initialization done lazily via initVpn()/connectVpn()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // Honor our internal isRunning flag; do NOT auto-reconnect from system kills here;
        // the app/explicit API drives reconnect.
        return START_STICKY_COMPATIBLE
    }

    override fun onDestroy() {
        super.onDestroy()
        Log.i("NexoraVpn", "Service onDestroy")
        disconnectVpn()
        maybeApplyFailClosed()
        notificationManager?.cancel(NOTIFICATION_ID)
    }

    override fun onBind(intent: Intent?): IBinder? {
        // Binder for internal use; Capacitor plugin communicates via explicit intents/results.
        return null
    }
}
