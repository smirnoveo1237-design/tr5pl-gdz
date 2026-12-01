package ru.gdzai.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.animation.AccelerateDecelerateInterpolator;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

/**
 * Нативная оболочка ГДЗ AI: сайт открывается в WebView, фото выбираются через системный
 * менеджер/камеру, внешние ссылки уходят в браузер.
 *
 * Оформление: градиентный splash с логотипом, тонкая полоса загрузки, экран ошибки сети
 * с кнопкой «Повторить» и выход по двойному нажатию «Назад».
 */
public class MainActivity extends Activity {

    private static final int BG = Color.parseColor("#eef7ff");
    private static final int BRAND = Color.parseColor("#1f7fe0");
    private static final int BRAND_DEEP = Color.parseColor("#1657c4");
    private static final int TILE_LIGHT = Color.parseColor("#4ac6f2");
    private static final int CARD = Color.parseColor("#ffffff");
    private static final int INK = Color.parseColor("#0f2438");
    private static final int MUTED = Color.parseColor("#567896");
    private static final int REQ_FILE = 1001;
    private static final long EXIT_DELAY_MS = 2000L;

    private WebView webView;
    private ProgressBar progress;
    private View splash;
    private View errorView;
    private TextView errorDetail;
    private ValueCallback<Uri[]> fileCallback;
    private String startHost = "";
    private long lastBackPress = 0;
    private boolean firstLoadDone = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(BG);
        getWindow().setNavigationBarColor(BG);
        // Светлая тема: тёмные иконки системных панелей.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            getWindow().setStatusBarContrastEnforced(false);
            getWindow().setNavigationBarContrastEnforced(false);
        }

        startHost = Uri.parse(BuildConfig.START_URL).getHost();
        if (startHost == null) startHost = "";

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(BG);

        webView = new WebView(this);
        webView.setBackgroundColor(BG);
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        progress.setProgress(0);
        progress.setVisibility(View.GONE);
        progress.setProgressTintList(ColorStateList.valueOf(BRAND));
        progress.setProgressBackgroundTintList(ColorStateList.valueOf(Color.parseColor("#d3e6f8")));
        FrameLayout.LayoutParams progressParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(3), Gravity.TOP);
        root.addView(progress, progressParams);

        splash = buildSplash();
        root.addView(splash, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        errorView = buildErrorView();
        errorView.setVisibility(View.GONE);
        root.addView(errorView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        root.setOnApplyWindowInsetsListener(this::applyInsets);
        setContentView(root);

        configureWebView();

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
            hideSplash();
        } else {
            webView.loadUrl(BuildConfig.START_URL);
        }
    }

    private WindowInsets applyInsets(View view, WindowInsets insets) {
        int left;
        int top;
        int right;
        int bottom;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars());
            left = bars.left;
            top = bars.top;
            right = bars.right;
            bottom = bars.bottom;
        } else {
            left = insets.getSystemWindowInsetLeft();
            top = insets.getSystemWindowInsetTop();
            right = insets.getSystemWindowInsetRight();
            bottom = insets.getSystemWindowInsetBottom();
        }
        view.setPadding(left, top, right, bottom);
        return insets;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setTextZoom(100);
        settings.setUserAgentString(settings.getUserAgentString() + " tr5plGDZ/1.2");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            settings.setSafeBrowsingEnabled(true);
        }

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                String host = url.getHost();
                String scheme = url.getScheme();
                if (host != null && host.equals(startHost)) return false;
                if ("http".equals(scheme) || "https".equals(scheme) || "tg".equals(scheme) || "mailto".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, url));
                    } catch (Exception ignored) {
                        // Нет приложения, которое откроет ссылку — остаёмся в приложении.
                    }
                    return true;
                }
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                errorView.setVisibility(View.GONE);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (!firstLoadDone) {
                    firstLoadDone = true;
                    hideSplash();
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP && request.isForMainFrame()) {
                    showError(String.valueOf(error.getDescription()));
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                progress.setProgress(newProgress);
                progress.setVisibility(newProgress > 0 && newProgress < 100 ? View.VISIBLE : View.GONE);
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try {
                    Intent pick = params != null ? params.createIntent() : null;
                    if (pick == null) {
                        pick = new Intent(Intent.ACTION_GET_CONTENT);
                        pick.addCategory(Intent.CATEGORY_OPENABLE);
                        pick.setType("image/*");
                    }
                    Intent camera = new Intent(Intent.ACTION_GET_CONTENT);
                    camera.addCategory(Intent.CATEGORY_OPENABLE);
                    camera.setType("image/*");
                    Intent chooser = Intent.createChooser(pick, "Фото задания");
                    chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{camera});
                    startActivityForResult(chooser, REQ_FILE);
                    return true;
                } catch (Exception ignored) {
                    fileCallback = null;
                    return false;
                }
            }
        });
    }

    private View buildSplash() {
        FrameLayout box = new FrameLayout(this);
        box.setBackground(new GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                new int[]{Color.parseColor("#d8ecff"), BG, BG}));

        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER_HORIZONTAL);

        TextView logo = new TextView(this);
        logo.setText("tr5pl");
        logo.setTextColor(Color.WHITE);
        logo.setTextSize(TypedValue.COMPLEX_UNIT_SP, 32);
        logo.setTypeface(Typeface.create("sans-serif-black", Typeface.BOLD));
        logo.setLetterSpacing(0.01f);
        GradientDrawable mark = new GradientDrawable(
                GradientDrawable.Orientation.TL_BR, new int[]{TILE_LIGHT, BRAND, BRAND_DEEP});
        mark.setCornerRadius(dp(22));
        logo.setBackground(mark);
        logo.setPadding(dp(30), dp(14), dp(30), dp(14));
        logo.setShadowLayer(14f, 0f, 6f, Color.parseColor("#332187e2"));
        column.addView(logo);

        TextView badge = new TextView(this);
        badge.setText("GDZ");
        badge.setTextColor(BRAND_DEEP);
        badge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        badge.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        badge.setLetterSpacing(0.16f);
        GradientDrawable badgeBg = new GradientDrawable();
        badgeBg.setColor(Color.parseColor("#e4f2ff"));
        badgeBg.setStroke(dp(1), Color.parseColor("#b5d3ee"));
        badgeBg.setCornerRadius(dp(9));
        badge.setBackground(badgeBg);
        badge.setPadding(dp(12), dp(5), dp(12), dp(5));
        LinearLayout.LayoutParams badgeParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        badgeParams.topMargin = dp(12);
        badge.setLayoutParams(badgeParams);
        column.addView(badge);

        TextView subtitle = new TextView(this);
        subtitle.setText("Решебник с ИИ · фото и текст");
        subtitle.setTextColor(MUTED);
        subtitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        LinearLayout.LayoutParams subtitleParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        subtitleParams.topMargin = dp(18);
        subtitle.setLayoutParams(subtitleParams);
        column.addView(subtitle);

        ProgressBar spinner = new ProgressBar(this);
        spinner.setIndeterminateTintList(ColorStateList.valueOf(BRAND));
        LinearLayout.LayoutParams spinnerParams = new LinearLayout.LayoutParams(dp(30), dp(30));
        spinnerParams.topMargin = dp(28);
        spinner.setLayoutParams(spinnerParams);
        column.addView(spinner);

        FrameLayout.LayoutParams columnParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        columnParams.gravity = Gravity.CENTER;
        box.addView(column, columnParams);
        return box;
    }

    private View buildErrorView() {
        FrameLayout box = new FrameLayout(this);
        box.setBackgroundColor(BG);

        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setGravity(Gravity.CENTER_HORIZONTAL);
        panel.setPadding(dp(26), dp(28), dp(26), dp(26));
        GradientDrawable card = new GradientDrawable();
        card.setColor(CARD);
        card.setCornerRadius(dp(20));
        card.setStroke(dp(1), Color.parseColor("#d3e6f8"));
        panel.setBackground(card);
        panel.setElevation(dp(8));

        TextView emoji = new TextView(this);
        emoji.setText("📡");
        emoji.setTextSize(TypedValue.COMPLEX_UNIT_SP, 34);
        panel.addView(emoji);

        TextView title = new TextView(this);
        title.setText("Нет подключения");
        title.setTextColor(INK);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        title.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        titleParams.topMargin = dp(12);
        title.setLayoutParams(titleParams);
        panel.addView(title);

        errorDetail = new TextView(this);
        errorDetail.setText("Проверьте интернет и попробуйте снова.");
        errorDetail.setTextColor(MUTED);
        errorDetail.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        errorDetail.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams detailParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        detailParams.topMargin = dp(8);
        errorDetail.setLayoutParams(detailParams);
        panel.addView(errorDetail);

        Button retry = new Button(this);
        retry.setText("Повторить");
        retry.setAllCaps(false);
        retry.setTextColor(Color.WHITE);
        retry.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        GradientDrawable buttonBg = new GradientDrawable(
                GradientDrawable.Orientation.LEFT_RIGHT, new int[]{BRAND, TILE_LIGHT});
        buttonBg.setCornerRadius(dp(14));
        retry.setBackground(buttonBg);
        retry.setStateListAnimator(null);
        retry.setElevation(0f);
        retry.setPadding(dp(28), dp(12), dp(28), dp(12));
        LinearLayout.LayoutParams retryParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        retryParams.topMargin = dp(20);
        retry.setLayoutParams(retryParams);
        retry.setOnClickListener(v -> {
            errorView.setVisibility(View.GONE);
            if (webView.getUrl() == null) webView.loadUrl(BuildConfig.START_URL);
            else webView.reload();
        });
        panel.addView(retry);

        FrameLayout.LayoutParams panelParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        panelParams.gravity = Gravity.CENTER;
        panelParams.leftMargin = dp(24);
        panelParams.rightMargin = dp(24);
        box.addView(panel, panelParams);
        return box;
    }

    private void showError(String detail) {
        errorDetail.setText("Проверьте интернет и попробуйте снова." + (detail.isEmpty() ? "" : "\n" + detail));
        errorView.setAlpha(0f);
        errorView.setVisibility(View.VISIBLE);
        errorView.animate().alpha(1f).setDuration(220).start();
        if (!firstLoadDone) {
            firstLoadDone = true;
            hideSplash();
        }
    }

    private void hideSplash() {
        if (splash == null || splash.getVisibility() != View.VISIBLE) return;
        splash.animate()
                .alpha(0f)
                .setDuration(260)
                .setInterpolator(new AccelerateDecelerateInterpolator())
                .withEndAction(() -> splash.setVisibility(View.GONE))
                .start();
        progress.setVisibility(View.GONE);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE) {
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                result = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            }
            if (fileCallback != null) {
                fileCallback.onReceiveValue(result);
                fileCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView.canGoBack()) {
            webView.goBack();
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastBackPress < EXIT_DELAY_MS) {
            super.onBackPressed();
            return;
        }
        lastBackPress = now;
        Toast.makeText(this, "Нажмите «Назад» ещё раз, чтобы выйти", Toast.LENGTH_SHORT).show();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }

    @Override
    protected void onPause() {
        webView.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        webView.onResume();
    }

    @Override
    protected void onDestroy() {
        if (fileCallback != null) {
            fileCallback.onReceiveValue(null);
            fileCallback = null;
        }
        if (webView != null) {
            webView.stopLoading();
            webView.destroy();
        }
        super.onDestroy();
    }

    private int dp(int value) {
        return (int) (value * getResources().getDisplayMetrics().density);
    }
}
