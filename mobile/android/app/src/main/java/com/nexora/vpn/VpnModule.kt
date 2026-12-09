package com.nexora.vpn

import android.app.Activity
import android.content.Intent
import android.net.VpnService
import com.facebook.react.bridge.*
import com.facebook.react.module.annotations.ReactModule
import com.nexora.vpn.service.NexoraVpnService
import com.wireguard.crypto.KeyPair

@ReactModule(name = VpnModule.NAME)
class VpnModule(private val reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext), ActivityEventListener {

    companion object { const val NAME = "NexoraVpn"; private const val REQ_VPN = 1001 }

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
}
