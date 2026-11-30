package app.herbarium.field

import android.os.Bundle
import android.webkit.CookieManager
import com.getcapacitor.BridgeActivity

// The activity of every app of @fp/android-shell: it registers the plugins of the declared capabilities before the bridge starts. Generated into the host project; never edited by hand.
class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(ShellConnectivityPlugin::class.java)
        registerPlugin(ShellHybridInferencePlugin::class.java)
        super.onCreate(savedInstanceState)
    }

    // The web view keeps a new cookie in memory and writes it to disk some seconds later; an app the system ends in between would lose the sign-in. Write it whenever the app leaves the screen.
    override fun onPause() {
        super.onPause()
        CookieManager.getInstance().flush()
    }

    override fun onStop() {
        super.onStop()
        CookieManager.getInstance().flush()
    }
}
