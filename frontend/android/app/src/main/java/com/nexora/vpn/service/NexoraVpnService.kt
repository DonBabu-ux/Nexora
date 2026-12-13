package com.nexora.vpn.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import com.nexora.app.R
import com.wireguard.android.backend.GoBackend
import com.wireguard.android.backend.Tunnel
import com.wireguard.config.Config
import java.io.BufferedReader
import java.io.StringReader
import java.security.KeyStore
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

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
        private const val CONFIG_KEY_ALIAS = "nexora_tunnel_config_key_v1"
        @Volatile private var stateName: String = "DISCONNECTED"
        @Volatile private var running: Boolean = false
        fun currentStateName(): String = stateName
        fun isRunning(): Boolean = running

        // Latest GoBackend peer counters (updated by the stats sampler while
        // CONNECTED; 0 = not yet measured). Surfaced via VpnModule.getStatus.
        @Volatile var lastRxBytes: Long = 0
        @Volatile var lastTxBytes: Long = 0
        @Volatile var lastHandshakeEpochMs: Long = 0
    }

    sealed class State {
        object Disconnected : State()
        object Connecting : State()
        object Connected : State()
        object Reconnecting : State()
        object Disconnecting : State()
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
    private var lastConfig: String? = null
    private var networkCallback: ConnectivityManager.NetworkCallback? = null

    private var wifiShield: com.nexora.vpn.wifishield.WiFiShieldManager? = null

    override fun onCreate() {
        super.onCreate()
        registerNetworkCallback()
        runCatching {
            val shield = com.nexora.vpn.wifishield.WiFiShieldManager(this, this)
            shield.startMonitoring()
            wifiShield = shield
        }.onFailure { Log.w("NexoraVpn", "WiFiShield start failed", it) }
    }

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

    private val sampling = AtomicBoolean(false)

    /** Background sampler: keeps companion byte/handshake counters fresh while CONNECTED. */
    private fun startStatsSampler() {
        if (!sampling.compareAndSet(false, true)) return
        Thread {
            while (isRunning.get() && currentState is State.Connected) {
                runCatching {
                    val b = backend ?: return@runCatching
                    val t = tunnel ?: return@runCatching
                    val stats = b.getStatistics(t)
                    var rx = 0L
                    var tx = 0L
                    var latestHandshake = 0L
                    for (peer in stats.peers()) {
                        val ps = stats.peer(peer) ?: continue
                        rx += ps.rxBytes()
                        tx += ps.txBytes()
                        if (ps.latestHandshakeEpochMillis() > latestHandshake) latestHandshake = ps.latestHandshakeEpochMillis()
                    }
                    lastRxBytes = rx
                    lastTxBytes = tx
                    if (latestHandshake > 0) lastHandshakeEpochMs = latestHandshake
                }
                try { Thread.sleep(2000) } catch (_: InterruptedException) { break }
            }
            sampling.set(false)
        }.apply { isDaemon = true }.start()
    }

    open fun connectVpn(configWg: String, callback: (Boolean, String?) -> Unit) {
        synchronized(this) {
            val active = currentState is State.Connected || currentState is State.Connecting
            if (active && tunnel != null) {
                // Config switch (e.g. GeoShift to a new gateway while the old
                // tunnel is up): tear the current tunnel DOWN first, then fall
                // through and establish the new config with the same
                // handshake gate. Never report the old tunnel as the new one.
                Log.i("NexoraVpn", "Config switch requested while active; tearing down current tunnel first")
                runCatching { backend?.setState(tunnel!!, Tunnel.State.DOWN, null) }
                tunnel = null
            }
        }

        if (configWg.isBlank()) {
            callback(false, "Missing WireGuard config")
            return
        }

        notifyStateChange(State.Connecting)
        isRunning.set(true)
        reconnectAttempts.set(0)

        lastConfig = configWg
        storeLastConfig(configWg)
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
                val startedAt = System.currentTimeMillis()
                backend!!.setState(t, Tunnel.State.UP, config)
                // U-1: interface UP is not proof of connectivity. Only report
                // CONNECTED after GoBackend statistics show a real handshake
                // (recent latestHandshake + received bytes) with the peer.
                if (!waitForHandshake(backend!!, t, startedAt)) {
                    runCatching { backend!!.setState(t, Tunnel.State.DOWN, null) }
                    tunnel = null
                    isRunning.set(false)
                    val msg = "Tunnel interface started but no WireGuard handshake was confirmed within 15s (gateway may be unreachable or UDP blocked)"
                    notifyStateChange(State.Error(msg))
                    callback(false, msg)
                    return@Thread
                }
                connectTimeMs = System.currentTimeMillis()
                notifyStateChange(State.Connected)
                startStatsSampler()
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
        if (currentState is State.Disconnected && tunnel == null) {
            isRunning.set(false)
            return
        }
        notifyStateChange(State.Disconnecting)
        isRunning.set(false)
        // Actually tear the GoBackend tunnel down. Closing vpnInterface alone
        // does nothing on the GoBackend path (the interface is managed by
        // GoBackend, vpnInterface is never assigned there). Only report
        // DISCONNECTED after GoBackend confirms the interface is DOWN.
        val t = tunnel
        val b = backend
        var confirmedDown = t == null || b == null
        runCatching { if (t != null && b != null) b.setState(t, Tunnel.State.DOWN, null) }
        if (t != null && b != null) {
            val deadline = System.currentTimeMillis() + 3000
            while (System.currentTimeMillis() < deadline) {
                val st = runCatching { b.getState(t) }.getOrNull()
                if (st == Tunnel.State.DOWN) { confirmedDown = true; break }
                try { Thread.sleep(150) } catch (_: InterruptedException) { break }
            }
        }
        tunnel = null
        runCatching { vpnInterface?.close() }
        vpnInterface = null
        stopForegroundServiceNotification()
        if (confirmedDown) {
            notifyStateChange(State.Disconnected)
            Log.i("NexoraVpn", "VPN disconnected (GoBackend DOWN confirmed)")
        } else {
            notifyStateChange(State.Error("Tunnel did not confirm DOWN within 3s"))
            Log.w("NexoraVpn", "Disconnect unconfirmed: GoBackend state did not reach DOWN")
        }
    }

    open fun onNetworkChanged() {
        Log.d("NexoraVpn", "Network changed; state=$currentState")
        // Full implementation: consult ANI/policy and trigger controlled reconnect when connected.
    }

    open fun revokeDevice() {
        Log.i("NexoraVpn", "Device revoked; tearing down tunnel")
        disconnectVpn()
    }

    /**
     * Polls GoBackend statistics until a peer shows a recent handshake with
     * received bytes, or the deadline passes. API verified against
     * wireguard-android tunnel 1.0.20230706 (Statistics.PeerStats).
     */
    private fun waitForHandshake(backend: GoBackend, tunnel: Tunnel, startedAtMs: Long): Boolean {
        val deadline = System.currentTimeMillis() + 15000
        while (System.currentTimeMillis() < deadline) {
            val ok = runCatching {
                val stats = backend.getStatistics(tunnel)
                val now = System.currentTimeMillis()
                stats.peers().any { peer ->
                    val ps = stats.peer(peer)
                    ps != null &&
                        ps.latestHandshakeEpochMillis() >= startedAtMs - 5000 &&
                        ps.latestHandshakeEpochMillis() <= now + 5000 &&
                        ps.rxBytes() > 0
                }
            }.getOrDefault(false)
            if (ok) return true
            Thread.sleep(500)
        }
        return false
    }

    // --- U-3: network-change handling -------------------------------------
    // GoBackend rebinds its socket to new underlying networks itself; our job
    // is to notice if the tunnel ended up DOWN after a transition and re-up it
    // with the last config (kept in memory + encrypted at rest for U-2).

    private fun registerNetworkCallback() {
        runCatching {
            val cm = getSystemService(ConnectivityManager::class.java) ?: return
            val cb = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    Log.d("NexoraVpn", "Network available; checking tunnel state")
                    handleNetworkChange()
                }
                override fun onLost(network: Network) {
                    Log.d("NexoraVpn", "Network lost; GoBackend will rebind or state will be checked on next available")
                }
            }
            val request = NetworkRequest.Builder()
                .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .build()
            cm.registerNetworkCallback(request, cb)
            networkCallback = cb
        }
    }

    private fun unregisterNetworkCallback() {
        runCatching {
            val cm = getSystemService(ConnectivityManager::class.java)
            networkCallback?.let { cm?.unregisterNetworkCallback(it) }
            networkCallback = null
        }
    }

    private fun handleNetworkChange() {
        onNetworkChanged()
        val t = tunnel ?: return
        val b = backend ?: return
        val cfg = lastConfig ?: return
        if (!isRunning.get()) return
        Thread {
            runCatching {
                if (b.getState(t) != Tunnel.State.UP) {
                    notifyStateChange(State.Reconnecting)
                    val startedAt = System.currentTimeMillis()
                    val parsed = Config.parse(BufferedReader(StringReader(cfg)))
                    b.setState(t, Tunnel.State.UP, parsed)
                    // Same evidence bar as a fresh connect: no CONNECTED
                    // report until a real handshake is observed again.
                    if (waitForHandshake(b, t, startedAt)) {
                        notifyStateChange(State.Connected)
                        startStatsSampler()
                        Log.i("NexoraVpn", "Tunnel re-established after network change (handshake confirmed)")
                    } else {
                        runCatching { b.setState(t, Tunnel.State.DOWN, null) }
                        isRunning.set(false)
                        notifyStateChange(State.Error("Tunnel re-up after network change produced no handshake within 15s"))
                        Log.w("NexoraVpn", "Network-change re-up failed handshake check; tunnel torn down")
                    }
                }
            }.onFailure { Log.e("NexoraVpn", "Network-change re-up failed", it) }
        }.start()
    }

    // --- U-2: encrypted last-config persistence for process-death restore --
    // The config contains the client private key, so at rest it is AES-GCM
    // encrypted with an AndroidKeyStore key (app-private prefs, no backup).

    private fun tunnelPrefs() = getSharedPreferences("nexora_tunnel", MODE_PRIVATE)

    private fun getOrCreateConfigKey(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore")
        ks.load(null)
        val existing = ks.getEntry(CONFIG_KEY_ALIAS, null) as? KeyStore.SecretKeyEntry
        if (existing != null) return existing.secretKey
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        val spec = KeyGenParameterSpec.Builder(
            CONFIG_KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        gen.init(spec)
        return gen.generateKey() as SecretKey
    }

    private fun storeLastConfig(config: String) {
        runCatching {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateConfigKey())
            val iv = Base64.encodeToString(cipher.iv, Base64.NO_WRAP)
            val ct = Base64.encodeToString(cipher.doFinal(config.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
            tunnelPrefs().edit().putString("last_config_enc", "$iv:$ct").apply()
        }
    }

    private fun loadLastConfig(): String? {
        return try {
            val raw = tunnelPrefs().getString("last_config_enc", null) ?: return null
            val parts = raw.split(":", limit = 2)
            if (parts.size != 2) return null
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(
                Cipher.DECRYPT_MODE,
                getOrCreateConfigKey(),
                GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)),
            )
            String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), Charsets.UTF_8)
        } catch (e: Exception) {
            Log.e("NexoraVpn", "Failed to load persisted tunnel config", e)
            null
        }
    }

    private fun clearLastConfig() {
        runCatching { tunnelPrefs().edit().remove("last_config_enc").apply() }
    }

    private fun startForegroundServiceNotification() {
        notificationManager = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(channelId, "Kenya Konnect VPN", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Kenya Konnect secure VPN tunnel status"
            }
            notificationManager.createNotificationChannel(channel)
        }

        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, channelId)
        } else {
            @Suppress("DEPRECATION") Notification.Builder(this)
        }

        val notification = builder
            .setContentTitle("Kenya Konnect")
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
            ACTION_DISCONNECT -> {
                // Explicit user disconnect: do not auto-restore on restart.
                clearLastConfig()
                lastConfig = null
                disconnectVpn()
            }
            else -> {
                // START_STICKY redelivery after process death (null intent):
                // restore the encrypted last config if present.
                if (!isRunning.get()) {
                    val restored = loadLastConfig()
                    if (!restored.isNullOrBlank()) {
                        Log.i("NexoraVpn", "Restoring tunnel from persisted config after restart")
                        lastConfig = restored
                        connectVpn(restored) { ok, err -> Log.i("NexoraVpn", "restore connect result ok=$ok err=$err") }
                    }
                }
            }
        }
        return START_STICKY
    }

    override fun onDestroy() {
        runCatching { wifiShield?.stopMonitoring() }
        wifiShield = null
        unregisterNetworkCallback()
        disconnectVpn()
        super.onDestroy()
    }
}
