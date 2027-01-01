package app.splitmaar.expenses;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.core.content.ContextCompat;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    private boolean isPageLoaded = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this).setKeepOnScreenCondition(() -> !isPageLoaded);
        registerPlugin(PhonePlugin.class);
        bridgeBuilder.addWebViewListener(
            new WebViewListener() {
                @Override
                public void onPageLoaded(WebView webView) {
                    isPageLoaded = true;
                }
            }
        );
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Without a WebView there is no page, only the message of Capacitor that says so.
        if (bridge == null) isPageLoaded = true;
        // White would flash in dark mode.
        else bridge.getWebView().setBackgroundColor(ContextCompat.getColor(this, R.color.page));
    }
}
