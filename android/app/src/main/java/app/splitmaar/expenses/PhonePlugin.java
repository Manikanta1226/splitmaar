package app.splitmaar.expenses;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Environment;
import android.util.Base64;
import android.widget.Toast;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import androidx.core.content.IntentCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.LinkedHashMap;
import java.util.Map;

/** What a web page cannot do on a phone. Used by src/platform/phone.ts. */
@CapacitorPlugin(name = "Phone")
public class PhonePlugin extends Plugin {

    @Override
    public void load() {
        // The page has used the photos of the last time. Here they would only take up space.
        File folder = getContext().getExternalFilesDir(Environment.DIRECTORY_PICTURES);
        File[] photos = folder == null ? null : folder.listFiles();
        if (photos != null) for (File photo : photos) photo.delete();
    }

    /** The share menu of another app. The page may not be ready yet, so the event waits for it. */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        // Opened again from the list of recent apps: that was handled the first time.
        boolean isOld = (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (isOld || !Intent.ACTION_SEND.equals(intent.getAction())) return;

        CharSequence title = intent.getCharSequenceExtra(Intent.EXTRA_SUBJECT);
        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        Uri photo = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class);
        execute(() -> {
            JSObject shared = new JSObject();
            shared.put("text", ((title == null ? "" : title + "\n") + (text == null ? "" : text)).trim());
            // Another kind of address could name a file that belongs to this app.
            if (photo != null && "content".equals(photo.getScheme())) {
                try {
                    shared.put("photo", copy(photo).getAbsolutePath());
                } catch (IOException | SecurityException problem) {
                    Logger.error("The shared photo could not be read", problem);
                    shared.put("photo", "");
                }
            }
            notifyListeners("shared", shared, true);
        });
    }

    private File copy(Uri from) throws IOException {
        File file = new File(getContext().getCacheDir(), "shared-photo");
        try (InputStream in = getContext().getContentResolver().openInputStream(from); OutputStream out = new FileOutputStream(file)) {
            if (in == null) throw new IOException("Nothing to read");
            byte[] part = new byte[64 * 1024];
            for (int length = in.read(part); length > 0; length = in.read(part)) out.write(part, 0, length);
        }
        return file;
    }

    /** The UPI apps on this phone. The same address has to be under "queries" in the manifest. */
    @PluginMethod
    public void upiApps(PluginCall call) {
        PackageManager packages = getContext().getPackageManager();
        Intent payment = new Intent(Intent.ACTION_VIEW, Uri.parse("upi://pay"));
        Map<String, String> names = new LinkedHashMap<>();
        for (ResolveInfo found : packages.queryIntentActivities(payment, PackageManager.MATCH_DEFAULT_ONLY)) {
            ApplicationInfo app = found.activityInfo.applicationInfo;
            if (packages.getLaunchIntentForPackage(app.packageName) != null) names.put(app.packageName, app.loadLabel(packages).toString());
        }
        JSArray apps = new JSArray();
        names.forEach((id, name) -> apps.put(new JSObject().put("id", id).put("name", name)));
        call.resolve(new JSObject().put("apps", apps));
    }

    /** Opens another app, the same way as its icon. */
    @PluginMethod
    public void openApp(PluginCall call) {
        Intent intent = getContext().getPackageManager().getLaunchIntentForPackage(call.getString("id", ""));
        if (intent == null) {
            call.reject("This app is no longer on the phone", "NO_APP");
            return;
        }
        getActivity().startActivity(intent);
        call.resolve();
    }

    /** Gives a picture to one other app, as the share menu does. The content is a PNG in Base64. */
    @PluginMethod
    public void sendPicture(PluginCall call) {
        // Other apps may read this folder, see file_paths.xml.
        File file = new File(getContext().getCacheDir(), "shared/upi-qr-code.png");
        try {
            file.getParentFile().mkdirs();
            try (OutputStream out = new FileOutputStream(file)) {
                out.write(Base64.decode(call.getString("content", ""), Base64.DEFAULT));
            }
            Uri picture = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent intent = new Intent(Intent.ACTION_SEND)
                .setPackage(call.getString("id"))
                .setType("image/png")
                .putExtra(Intent.EXTRA_STREAM, picture)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            // The permission to read it goes only to what is in here.
            intent.setClipData(ClipData.newRawUri(null, picture));
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException problem) {
            call.reject("This app takes no pictures", "NO_APP");
        } catch (IOException problem) {
            call.reject("The picture could not be written", problem);
        }
    }

    /** Asks where to save a file. The content is in Base64. */
    @PluginMethod
    public void saveFile(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("type"))
            .putExtra(Intent.EXTRA_TITLE, call.getString("name"));
        try {
            startActivityForResult(call, intent, "placeChosen");
        } catch (ActivityNotFoundException problem) {
            call.reject("This phone has no app for files", "NO_APP");
        }
    }

    @ActivityCallback
    private void placeChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri place = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || place == null) {
            call.resolve();
            return;
        }
        try (OutputStream out = getContext().getContentResolver().openOutputStream(place)) {
            if (out == null) throw new IOException("Nothing to write to");
            out.write(Base64.decode(call.getString("content", ""), Base64.DEFAULT));
            Toast.makeText(getContext(), R.string.file_saved, Toast.LENGTH_SHORT).show();
            call.resolve();
        } catch (IOException problem) {
            call.reject("The file could not be saved", problem);
        }
    }
}
