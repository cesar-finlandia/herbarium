package app.herbarium.field

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

// Tells the web side when the network comes back or goes away, so the sync can start without waiting for a timer. Events: `online`, `offline`. Method: status.
@CapacitorPlugin(name = "ShellConnectivity")
class ShellConnectivityPlugin : Plugin() {
    private lateinit var manager: ConnectivityManager
    private val callback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            notifyListeners("online", JSObject(), true)
        }

        override fun onLost(network: Network) {
            notifyListeners("offline", JSObject(), true)
        }
    }

    override fun load() {
        manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        manager.registerDefaultNetworkCallback(callback)
    }

    override fun handleOnDestroy() {
        manager.unregisterNetworkCallback(callback)
    }

    @PluginMethod
    fun status(call: PluginCall) {
        call.resolve(JSObject().put("online", manager.activeNetwork != null))
    }
}
