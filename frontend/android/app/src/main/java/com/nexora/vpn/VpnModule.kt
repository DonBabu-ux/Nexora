package com.nexora.vpn

import android.app.Activity
import android.content.Intent
import android.net.VpnService
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.facebook.react.bridge.*
import com.facebook.react.module.annotations.ReactModule
import com.nexora.vpn.service.NexoraVpnService
import com.wireguard.crypto.KeyPair
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

@ReactModule(name = VpnModule.NAME)
class VpnModule(private val reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext), ActivityEventListener {

    companion object { const val NAME = "NexoraVpn"; private const val REQ_VPN = 1001; private const val SECRET_KEY_ALIAS = "nexora_secret_store_v1" }

    private var pendingConfig: String? = null
    private var pendingPromise: Promise? = null

    init { reactContext.addActivityEventListener(this) }

    override fun getName(): String = NAME

    @ReactMethod
    fun generateKeyPair(promise: Promise) {
        try {
            val kp = KeyPair()
            val map = Arguments.createMap().apply {
                putString("privateKey", kp.privateKey.toBase64())
                putString("publicKey", kp.publicKey.toBase64())
            }
            // IMPORTANT: private key is returned to JS only for local storage on-device; never send to server.
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("KEYGEN_FAILED", e.message, e)
        }
    }

    @ReactMethod
    fun prepare(promise: Promise) {
        val activity = reactContext.currentActivity ?: return promise.reject("NO_ACTIVITY", "No activity")
        val intent = VpnService.prepare(activity)
        if (intent == null) promise.resolve(true) else {
            pendingPromise = promise
            activity.startActivityForResult(intent, REQ_VPN)
        }
    }

    @ReactMethod
    fun connect(config: String, promise: Promise) {
        val activity = reactContext.currentActivity ?: return promise.reject("NO_ACTIVITY", "No activity")
        val intent = VpnService.prepare(activity)
        if (intent != null) {
            pendingConfig = config
            pendingPromise = promise
            activity.startActivityForResult(intent, REQ_VPN)
            return
        }
        startVpn(config, promise)
    }

    private fun startVpn(config: String, promise: Promise) {
        try {
            val ctx = reactContext.applicationContext
            val svcIntent = Intent(ctx, NexoraVpnService::class.java).apply {
                action = NexoraVpnService.ACTION_CONNECT
                putExtra(NexoraVpnService.EXTRA_CONFIG, config)
            }
            ctx.startForegroundService(svcIntent)
            promise.resolve(Arguments.createMap().apply { putBoolean("started", true) })
        } catch (e: Exception) {
            promise.reject("START_FAILED", e.message, e)
        }
    }

    @ReactMethod
    fun openVpnSettings(promise: Promise) {
        try {
            val intent = Intent(android.provider.Settings.ACTION_SECURITY_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            reactContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SETTINGS_FAILED", e.message, e)
        }
    }

    @ReactMethod
    fun disconnect(promise: Promise) {
        val ctx = reactContext.applicationContext
        val svcIntent = Intent(ctx, NexoraVpnService::class.java).apply { action = NexoraVpnService.ACTION_DISCONNECT }
        ctx.startService(svcIntent)
        promise.resolve(true)
    }

    @ReactMethod
    fun getStatus(promise: Promise) {
        promise.resolve(Arguments.createMap().apply {
            putString("state", NexoraVpnService.currentStateName())
            putBoolean("running", NexoraVpnService.isRunning())
            // Live GoBackend counters (0 until first post-handshake sample).
            putDouble("rxBytes", NexoraVpnService.lastRxBytes.toDouble())
            putDouble("txBytes", NexoraVpnService.lastTxBytes.toDouble())
            putDouble("handshakeEpochMs", NexoraVpnService.lastHandshakeEpochMs.toDouble())
        })
    }

    override fun onActivityResult(activity: Activity?, requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode != REQ_VPN) return
        val p = pendingPromise ?: return
        pendingPromise = null
        if (resultCode == Activity.RESULT_OK) {
            val cfg = pendingConfig
            pendingConfig = null
            if (cfg != null) startVpn(cfg, p) else p.resolve(true)
        } else {
            pendingConfig = null
            p.reject("VPN_DENIED", "VPN permission denied")
        }
    }

    override fun onNewIntent(intent: Intent?) {}

    // --- Keystore-backed secret storage (M3.8 U-6) -------------------------
    // Values are AES-GCM encrypted with an AndroidKeyStore key and stored as
    // "iv:ciphertext" (base64) in app-private SharedPreferences. Used by JS
    // device identity for the WG private key and Ed25519 PoP secret. Plaintext
    // values exist only transiently in memory on-device and are never logged.

    private fun securePrefs() = reactContext.getSharedPreferences("nexora_secure_secrets", android.content.Context.MODE_PRIVATE)

    private fun getOrCreateSecretKey(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore")
        ks.load(null)
        val existing = ks.getEntry(SECRET_KEY_ALIAS, null) as? KeyStore.SecretKeyEntry
        if (existing != null) return existing.secretKey
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        val spec = KeyGenParameterSpec.Builder(
            SECRET_KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        gen.init(spec)
        return gen.generateKey() as SecretKey
    }

    @ReactMethod
    fun secureSet(key: String, value: String, promise: Promise) {
        try {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateSecretKey())
            val iv = Base64.encodeToString(cipher.iv, Base64.NO_WRAP)
            val ct = Base64.encodeToString(cipher.doFinal(value.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
            securePrefs().edit().putString(key, "$iv:$ct").apply()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SECURE_STORE_FAILED", e.message, e)
        }
    }

    @ReactMethod
    fun secureGet(key: String, promise: Promise) {
        try {
            val raw = securePrefs().getString(key, null)
            if (raw == null) {
                promise.resolve(null)
                return
            }
            val parts = raw.split(":", limit = 2)
            if (parts.size != 2) {
                promise.resolve(null)
                return
            }
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(
                Cipher.DECRYPT_MODE,
                getOrCreateSecretKey(),
                GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)),
            )
            promise.resolve(String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), Charsets.UTF_8))
        } catch (e: Exception) {
            // Key invalidated (e.g. lock-screen change): treat as absent so JS
            // can regenerate identity instead of crashing.
            promise.resolve(null)
        }
    }

    @ReactMethod
    fun secureDelete(key: String, promise: Promise) {
        try {
            securePrefs().edit().remove(key).apply()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SECURE_STORE_FAILED", e.message, e)
        }
    }
}
