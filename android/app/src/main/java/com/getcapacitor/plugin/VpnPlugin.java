package com.getcapacitor.plugin;

import android.content.Intent;
import androidx.annotation.NonNull;
import com.getcapacitor.JSCallback;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.RequestForumOutput;

/**
 * NEXORA VPN Plugin — Bridge between React (JavaScript) and native Android VPN service.
 * 
 * This plugin mediates all VPN operations:
 * - prepareVpn(): system VPN confirm dialog + service init
 * - connectVpn(): initiate the WireGuard tunnel
 * - disconnectVpn(): tear down the tunnel
 * - getStatus(): return current tunnel state, latency, IP, etc.
 * - rotateIp(): request a new gateway peer (IP rotation)
 * - setMode(): apply a security mode policy (Everyday/Fortress/Max Privacy/Economy)
 * - runDiagnostics(): Leak Sentinel checks
 */
public class VpnPlugin extends Plugin {

    private static final String CHANNEL = "nexora/vpn";
    private NexoraVpnServiceHelper helper;

    @Override
    public void loadReferrer(Intent intent) {
        // Not used for VPN
    }

    @Override
    public void onStart() {
        super.onStart();
        // Initialize the helper that talks to the foreground service
        helper = new NexoraVpnServiceHelper(getContext());
    }

    @Override
    public void onDestroy() {
        helper = null;
        super.onDestroy();
    }

    @Override
    public String getChannel() {
        return CHANNEL;
    }

    // ---------- Public API methods (called from JavaScript via Bridge) ----------

    @Plugin.Admin @RequestForumOutput
    public void prepareVpn(JSCallback callback) {
        // Ask the system if VPN is already configured.
        // If not, we need to prompt the user to add it in Settings first.
        // The actual profile configuration (WireGuard peer, endpoint) is set
        // by the app before calling this; this just checks readiness.
        boolean ready = helper.isVpnReady();
        callback.invoke(ready);
    }

    @Plugin.Admin @RequestForumOutput
    public void connectVpn(PluginCall call) {
        // Request parameters
        var config = call.getString("config");
        if (config == null || config.isEmpty()) {
            call.reject("Missing WireGuard config");
            return;
        }

        // Delegate to the helper which talks to the foreground service
        helper.connectVpn(config, (success, error) -> {
            if (success) {
                call.resolve();
            } else {
                call.reject(error != null ? error : "Unknown connect error");
            }
        });
    }

    @Plugin.Admin @RequestForumOutput
    public void disconnectVpn(JSCallback callback) {
        helper.disconnectVpn(callback);
    }

    @Plugin.Admin @RequestForumOutput
    public void getStatus(JSCallback callback) {
        var status = helper.getVpnStatus();
        callback.invoke(status);
    }

    @Plugin.Admin @RequestForumOutput
    public void rotateIp(PluginCall call) {
        var policy = call.getString("policy"); // "stable", "rotate", "geoshift"
        helper.rotateIp(policy, call);
    }

    @Plugin.Admin @RequestForumOutput
    public void setMode(PluginCall call) {
        var mode = call.getString("mode"); // "everyday", "fortress", "maxPrivacy", "economy"
        helper.setMode(mode, call);
    }

    @Plugin.Admin @RequestForumOutput
    public void runDiagnostics(JSCallback callback) {
        helper.runDiagnostics(call);
    }
