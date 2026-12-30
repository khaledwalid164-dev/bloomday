package app.bloomday.companion;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final String HANDLE_BACK =
        "typeof window.__bloomHandleBack === 'function' ? window.__bloomHandleBack() : false";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() == null ? null : getBridge().getWebView();
                if (webView == null) {
                    dispatchDefault();
                    return;
                }
                webView.evaluateJavascript(HANDLE_BACK, result -> {
                    if (!"true".equals(result) && !isFinishing() && !isDestroyed()) {
                        dispatchDefault();
                    }
                });
            }

            private void dispatchDefault() {
                setEnabled(false);
                try {
                    getOnBackPressedDispatcher().onBackPressed();
                } finally {
                    setEnabled(true);
                }
            }
        });
    }
}
