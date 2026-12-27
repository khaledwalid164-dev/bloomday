package app.bloomday.companion;

import static org.junit.Assert.*;

import android.content.Context;
import android.content.Intent;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;

/**
 * Instrumented Android smoke tests for BloomDay (BD-31).
 *
 * Verifies the actual application package ID ({@code app.bloomday.companion}),
 * launchable main activity intent, and local offline storage availability.
 *
 * NOTE: Executing this suite requires an attached Android emulator or physical device
 * ({@code ./gradlew connectedDebugAndroidTest}). Real-device upgrade, offline, and
 * notification delivery checks (BD-26, BD-31) remain HOLD until run on target hardware.
 */
@RunWith(AndroidJUnit4.class)
public class BloomDayInstrumentedTest {

    @Test
    public void appContextUsesBloomDayPackage() {
        Context appContext = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("app.bloomday.companion", appContext.getPackageName());
    }

    @Test
    public void appHasLaunchableActivity() {
        Context appContext = InstrumentationRegistry.getInstrumentation().getTargetContext();
        Intent launchIntent = appContext.getPackageManager()
                .getLaunchIntentForPackage("app.bloomday.companion");
        assertNotNull("Expected launch intent for app.bloomday.companion", launchIntent);
    }

    @Test
    public void offlineFilesDirectoryIsAvailable() {
        Context appContext = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertNotNull(appContext.getFilesDir());
        assertTrue("Expected internal files directory to exist", appContext.getFilesDir().exists());
    }
}
