package com.nexora.vpn.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import android.util.Log
import com.nexora.app.R
import com.wireguard.android.backend.GoBackend
import com.wireguard.android.backend.Tunnel
import com.wireguard.config.Config
import java.io.BufferedReader
import java.io.StringReader
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/**
 * NEXORA VPN Service - Android VpnService scaffold.
 *
 * Responsibilities (M3-M8):
 * - VpnService lifecycle + foreground notification
 * - State machine (disconnected/connecting/connected/reconnecting/error)
 * - Establishes a local VPN interface when permission is granted
 * - Kill-switch/fail-closed hooks (system "Block connections without VPN" recommended)
 *
 * NOTE: Full WireGuard GoBackend session wiring (peer config/handshake from gateway)
 * is completed when connected to a provisioned gateway. This service does not fake
 * tunnel security and does not route traffic through the control plane.
 */
open class NexoraVpnService : VpnService() {

    companion object {
        const val ACTION_CONNECT = "com.nexora.vpn.CONNECT"
        const val ACTION_DISCONNECT = "com.nexora.vpn.DISCONNECT"
        const val EXTRA_CONFIG = "wg_config"
        @Volatile private var stateName: String = "DISCONNECTED"
        @Volatile private var running: Boolean = false
        fun currentStateName(): String = stateName
        fun isRunning(): Boolean = running
    }

    sealed class State {
        object Disconnected : State()
        object Connecting : State()
        object Connected : State()
        object Reconnecting : State()
        object BlockedFailClosed : State()
        data class Error(val message: String) : State()
    }

    private var currentState: State = State.Disconnected
    private val stateListeners = mutableListOf<(State, State) -> Unit>()

    private var vpnInterface: ParcelFileDescriptor? = null
    private val isRunning = AtomicBoolean(false)
    private val reconnectAttempts = AtomicInteger(0)
    private var backend: GoBackend? = null
    private var tunnel: Tunnel? = null

    private var wgListenPort: Int = 51820
    private var connectTimeMs: Long = 0

    private val notificationId = 12345
    private val channelId = "nexora_vpn_channel"
    private lateinit var notificationManager: NotificationManager

    fun addStateListener(listener: (State, State) -> Unit) { stateListeners.add(listener) }
    fun removeStateListener(listener: (State, State) -> Unit) { stateListeners.remove(listener) }
    fun getState(): State = currentState

    private fun notifyStateChange(newState: State) {
        val old = currentState
        currentState = newState
        stateName = when(newState){ is State.Error -> "ERROR"; else -> newState::class.simpleName ?: "UNKNOWN" }
        running = newState is State.Connected
        stateListeners.forEach { runCatching { it(old, newState) } }
        Log.d("NexoraVpn", "State: $old -> $newState")
    }

    // NOTE: the WireGuard private key comes from the on-device identity
    // (features/devices/deviceRegistration) inserted into the config template
    // by JS. This service never generates or handles key material itself.

    open fun connectVpn(configWg: String, callback: (Boolean, String?) -> Unit) {
        synchronized(this) {
            when (currentState) {
                State.Connected, State.Connecting -> {
                    callback(false, "VPN already connecting or connected")
                    return
                }
                else -> {}
            }
        }

        if (configWg.isBlank()) {
            callback(false, "Missing WireGuard config")
            return
        }

        notifyStateChange(State.Connecting)
        isRunning.set(true)
        reconnectAttempts.set(0)

        Thread {
            try {
                val config = Config.parse(BufferedReader(StringReader(configWg)))
                if (backend == null) backend = GoBackend(applicationContext)
                val t = object : Tunnel {
                    override fun getName(): String = "nexora0"
                    override fun onStateChange(newState: Tunnel.State) {
                        Log.i("NexoraVpn", "Tunnel state: $newState")
                    }
                }
                tunnel = t
                backend!!.setState(t, Tunnel.State.UP, config)
                connectTimeMs = System.currentTimeMillis()
                notifyStateChange(State.Connected)
                startForegroundServiceNotification()
                callback(true, null)
            } catch (e: Exception) {
                Log.e("NexoraVpn", "connectVpn error", e)
                runCatching { tunnel?.let { backend?.setState(it, Tunnel.State.DOWN, null) } }
                tunnel = null
                isRunning.set(false)
                notifyStateChange(State.Error(e.message ?: "Tunnel error"))
                callback(false, e.message ?: "Tunnel error")
            }
        }.start()
    }

    open fun disconnectVpn() {
        isRunning.set(false)
        // Actually tear the GoBackend tunnel down. Closing vpnInterface alone
        // does nothing on the GoBackend path (the interface is managed by
        // GoBackend, vpnInterface is never assigned there).
        runCatching { tunnel?.let { backend?.setState(it, Tunnel.State.DOWN, null) } }
        tunnel = null
        runCatching { vpnInterface?.close() }
        vpnInterface = null
        stopForegroundServiceNotification()
        notifyStateChange(State.Disconnected)
        Log.i("NexoraVpn", "VPN disconnected")
    }

    open fun onNetworkChanged() {
        Log.d("NexoraVpn", "Network changed; state=$currentState")
        // Full implementation: consult ANI/policy and trigger controlled reconnect when connected.
    }

    open fun revokeDevice() {
        Log.i("NexoraVpn", "Device revoked; tearing down tunnel")
        disconnectVpn()
    }

    private fun startForegroundServiceNotification() {
        notificationManager = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(channelId, "NEXORA VPN", NotificationManager.IMPORTANCE_LOW).apply {
                description = "NEXORA secure VPN tunnel status"
            }
            notificationManager.createNotificationChannel(channel)
        }

        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, channelId)
        } else {
            @Suppress("DEPRECATION") Notification.Builder(this)
        }

        val notification = builder
            .setContentTitle("NEXORA")
            .setContentText("Secure tunnel active")
            .setSmallIcon(R.drawable.ic_launcher_foreground)
            .setOngoing(true)
            .build()

        startForeground(notificationId, notification)
    }

    private fun stopForegroundServiceNotification() {
        try {
            if (::notificationManager.isInitialized) notificationManager.cancel(notificationId)
        } catch (_: Exception) {}
        stopForeground(STOP_FOREGROUND_REMOVE)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_CONNECT -> {
                val cfg = intent.getStringExtra(EXTRA_CONFIG) ?: ""
                connectVpn(cfg) { ok, err -> Log.i("NexoraVpn", "connect result ok=$ok err=$err") }
            }
            ACTION_DISCONNECT -> disconnectVpn()
        }
        return START_STICKY
    }

    override fun onDestroy() {
        disconnectVpn()
        super.onDestroy()
    }
}
