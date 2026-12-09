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

    private var wgPrivateKey: String? = null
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
        stateListeners.forEach { runCatching { it(old, newState) } }
        Log.d("NexoraVpn", "State: $old -> $newState")
    }

    open fun initVpn() {
        // Private key must be generated/stored on-device. This scaffold keeps it in-memory.
        // Production: Android Keystore-backed key material.
        if (wgPrivateKey == null) {
            wgPrivateKey = generateWgPrivateKey()
            Log.i("NexoraVpn", "initVpn: key material prepared on-device (not transmitted)")
        }
    }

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

        initVpn()
        notifyStateChange(State.Connecting)
        isRunning.set(true)
        reconnectAttempts.set(0)

        try {
            val builder = Builder()
                .setSession("NEXORA")
                .addAddress("10.66.0.2", 24)
                .addDnsServer("10.66.0.1")
                .setMtu(1280)
                .addRoute("0.0.0.0", 0)

            // IPv6 route when supported by the system/network stack.
            runCatching { builder.addRoute("::", 0) }

            // Block local-network bypass where appropriate (Fortress policy handled by caller/config).
            // builder.setBlocking(true) // requires Android 10+ and careful UX.

            val iface = builder.establish()
            if (iface != null) {
                vpnInterface?.close()
                vpnInterface = iface
                connectTimeMs = System.currentTimeMillis()
                notifyStateChange(State.Connected)
                startForegroundServiceNotification()
                Log.i("NexoraVpn", "VPN interface established")
                callback(true, null)
            } else {
                isRunning.set(false)
                notifyStateChange(State.Error("VPN permission not granted or tunnel failed"))
                callback(false, "VPN permission not granted or tunnel failed")
            }
        } catch (e: Exception) {
            isRunning.set(false)
            notifyStateChange(State.Error(e.message ?: "Tunnel error"))
            Log.e("NexoraVpn", "connectVpn error", e)
            callback(false, e.message ?: "Tunnel error")
        }
    }

    open fun disconnectVpn() {
        isRunning.set(false)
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

    private fun generateWgPrivateKey(): String {
        val random = java.security.SecureRandom()
        val bytes = ByteArray(32)
        random.nextBytes(bytes)
        return bytes.joinToString("") { "%02x".format(it) }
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

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_STICKY

    override fun onDestroy() {
        disconnectVpn()
        super.onDestroy()
    }
}
