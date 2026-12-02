package com.venomhomesolutions.tracker;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.util.AtomicFile;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final int EXPORT = 1;
    private static final int IMPORT = 2;
    private static final int QUOTE = 3;
    private static final int MAX_BYTES = 16 * 1024 * 1024;
    private static final int BACKGROUND = Color.rgb(20, 20, 20);
    private static final String APP_ORIGIN = "https://venom-workbench.invalid";
    private WebView web;
    private AtomicFile records;
    private String pendingQuote;

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(BACKGROUND);
        getWindow().setNavigationBarColor(BACKGROUND);
        records = new AtomicFile(getFileStreamPath("records.json"));
        if (state != null) pendingQuote = state.getString("pendingQuote");

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(BACKGROUND);
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
        }

        web = new WebView(this);
        web.setBackgroundColor(BACKGROUND);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setBlockNetworkLoads(true);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return localAsset(request);
            }
        });
        web.addJavascriptInterface(new Storage(), "VenomStorage");
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        web.loadUrl(APP_ORIGIN + "/index.html");
    }

    private WebResourceResponse localAsset(WebResourceRequest request) {
        String url = request.getUrl().toString();
        if ("GET".equals(request.getMethod()) && url.startsWith(APP_ORIGIN + "/")) {
            String name = url.substring(APP_ORIGIN.length() + 1);
            String type;
            switch (name) {
                case "index.html": type = "text/html"; break;
                case "style.css": type = "text/css"; break;
                case "ledger.js":
                case "app.js": type = "text/javascript"; break;
                case "logo.png": type = "image/png"; break;
                default: type = null;
            }
            if (type != null) {
                try {
                    return new WebResourceResponse(type, type.startsWith("text/") ? "UTF-8" : null,
                            getAssets().open(name));
                } catch (java.io.IOException ignored) {
                    // Report a missing asset without falling back to the network.
                }
            }
        }
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    public final class Storage {
        @JavascriptInterface
        public String read() {
            synchronized (records) {
                try {
                    return new String(records.readFully(), StandardCharsets.UTF_8);
                } catch (FileNotFoundException e) {
                    return "";
                } catch (Exception e) {
                    return null;
                }
            }
        }

        @JavascriptInterface
        public boolean save(String value) {
            byte[] data = value.getBytes(StandardCharsets.UTF_8);
            if (data.length > MAX_BYTES) return false;
            synchronized (records) {
                FileOutputStream output = null;
                try {
                    output = records.startWrite();
                    output.write(data);
                    records.finishWrite(output);
                    return true;
                } catch (Exception e) {
                    if (output != null) records.failWrite(output);
                    return false;
                }
            }
        }

        @JavascriptInterface
        public void chooseBackup(boolean restore) {
            runOnUiThread(() -> {
                Intent intent = new Intent(restore ? Intent.ACTION_OPEN_DOCUMENT : Intent.ACTION_CREATE_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType(restore ? "*/*" : "application/json");
                if (!restore) intent.putExtra(Intent.EXTRA_TITLE, "venom-jobs-backup.json");
                openPicker(intent, restore ? IMPORT : EXPORT);
            });
        }

        @JavascriptInterface
        public void chooseQuote(String payload) {
            if (payload == null || payload.length() > 160000) {
                notifyWeb("announce", "Could not prepare the quote.");
                return;
            }
            runOnUiThread(() -> {
                try {
                    String number = new JSONObject(payload).getString("number");
                    if (!number.matches("[a-zA-Z0-9-]{1,36}")) throw new IllegalArgumentException();
                    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("application/pdf");
                    intent.putExtra(Intent.EXTRA_TITLE, "Quote-" + number + ".pdf");
                    pendingQuote = payload;
                    openPicker(intent, QUOTE);
                } catch (Exception e) {
                    notifyWeb("announce", "Could not prepare the quote.");
                }
            });
        }
    }

    private void openPicker(Intent intent, int requestCode) {
        try {
            startActivityForResult(intent, requestCode);
        } catch (ActivityNotFoundException e) {
            if (requestCode == QUOTE) pendingQuote = null;
            notifyWeb("announce", "The phone’s file picker is unavailable.");
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putString("pendingQuote", pendingQuote);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != IMPORT && requestCode != EXPORT && requestCode != QUOTE) return;
        final String quote = requestCode == QUOTE ? pendingQuote : null;
        if (requestCode == QUOTE) pendingQuote = null;
        if (resultCode != RESULT_OK || data == null || data.getData() == null) return;
        final android.net.Uri file = data.getData();
        new Thread(() -> {
            try {
                if (requestCode == QUOTE) {
                    if (quote == null) throw new IllegalStateException();
                    try (OutputStream output = getContentResolver().openOutputStream(file, "wt")) {
                        if (output == null) throw new IllegalStateException();
                        QuotePdf.write(getAssets(), new JSONObject(quote), output);
                    }
                    notifyWeb("announce", "Quote PDF saved.");
                } else if (requestCode == IMPORT) {
                    try (InputStream input = getContentResolver().openInputStream(file)) {
                        if (input == null) throw new IllegalStateException();
                        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                        byte[] chunk = new byte[8192];
                        int count;
                        while ((count = input.read(chunk)) != -1) {
                            if (buffer.size() + count > MAX_BYTES) throw new IllegalArgumentException();
                            buffer.write(chunk, 0, count);
                        }
                        notifyWeb("offerRestore", new String(buffer.toByteArray(), StandardCharsets.UTF_8));
                    }
                } else {
                    String snapshot = new Storage().read();
                    if (snapshot == null) throw new IllegalStateException();
                    if (snapshot.isEmpty()) snapshot = "{\"version\":1,\"jobs\":[],\"helpers\":[]}";
                    try (OutputStream output = getContentResolver().openOutputStream(file, "wt")) {
                        if (output == null) throw new IllegalStateException();
                        output.write(snapshot.getBytes(StandardCharsets.UTF_8));
                    }
                    notifyWeb("announce", "Backup saved.");
                }
            } catch (Exception e) {
                String message = requestCode == QUOTE ? "Could not save the quote PDF."
                        : "Could not " + (requestCode == IMPORT ? "read" : "save") + " the backup file.";
                notifyWeb("announce", message);
            }
        }).start();
    }

    private void notifyWeb(String callback, String value) {
        String literal = JSONObject.quote(value).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
        runOnUiThread(() -> web.evaluateJavascript("window." + callback + "(" + literal + ")", null));
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.appBack()", result -> {
            if (!"true".equals(result)) finish();
        });
    }
}
