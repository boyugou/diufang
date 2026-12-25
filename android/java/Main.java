package app.diufang;

import static android.os.Build.VERSION.SDK_INT;

import android.Manifest;
import android.app.Activity;
import android.app.ActivityManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Insets;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.TypedValue;
import android.view.DisplayCutout;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebBackForwardList;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;
import android.window.SplashScreenView;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Arrays;

/** The one window of the app. The game is the page in it; what a phone expects beyond that is done here. */
@SuppressWarnings("deprecation") // what replaced it is not on older phones
public final class Main extends Activity {
  private static final String WAY = "way";
  private static final String SCENE = "scene";

  private FrameLayout root;
  private WebView page;
  /** bare ground with the icon on it, until the page has painted its own loading screen */
  private View cover;
  /** says why there is no game */
  private View sorry;
  private Touch touch;
  /** the pages that led to the one to begin with, which comes last; null once they are in the history of the page */
  private volatile String next;
  private int losses;
  private boolean started;
  private boolean visible;
  /** there is somewhere to go back to inside the game */
  private boolean deep;
  private Object back;
  private boolean full = true;
  /** the ground the player has chosen to play on */
  private String scene;
  /** top, right, bottom, left, in CSS pixels */
  private volatile String insets = "0 0 0 0";
  private ValueCallback<Uri[]> chosen;
  /** the page waits for the player to allow the camera */
  private PermissionRequest asked;

  @Override
  protected void onCreate(Bundle before) {
    scene = getPreferences(MODE_PRIVATE).getString(SCENE, "");
    setTheme(themeOf(scene));
    super.onCreate(before);
    setVolumeControlStream(AudioManager.STREAM_MUSIC);
    touch = new Touch(this);
    root = new FrameLayout(this);
    root.setOnApplyWindowInsetsListener((v, in) -> {
      spread(in);
      return in;
    });
    setContentView(root);
    if (SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
    // The cover shows the same picture as the start screen of the system, so there is nothing to animate between them.
    if (SDK_INT >= 31) getSplashScreen().setOnExitAnimationListener(SplashScreenView::remove);
    bars();
    next = before == null ? "" : before.getString(WAY, "");
  }

  private static int themeOf(String scene) {
    switch (scene) {
      case "snow": return R.style.snow;
      case "lamp": return R.style.lamp;
      case "slate": return R.style.slate;
      case "brick": return R.style.brick;
      case "wheat": return R.style.wheat;
      case "shore": return R.style.shore;
      case "rain": return R.style.rain;
      case "kang": return R.style.kang;
      case "lantern": return R.style.lantern;
      default: return R.style.loess;
    }
  }

  static int ground(Context c) {
    TypedValue v = new TypedValue();
    c.getTheme().resolveAttribute(android.R.attr.colorBackground, v, true);
    return v.data;
  }

  private void clear() {
    root.removeAllViews();
    if (page != null) page.destroy();
    page = null;
    cover = sorry = null;
    started = false;
  }

  private void open() {
    clear();
    // The oldest WebView that understands the page. scripts/apk.mjs takes it from vite.config.ts.
    int oldest = getResources().getInteger(R.integer.chrome);
    try {
      page = new WebView(this);
    } catch (RuntimeException e) {
      // There is no WebView on this phone, or it is being updated at this moment.
      say(Notice.outdated(this, 0, oldest));
      return;
    }
    WebSettings s = page.getSettings();
    int version = Site.versionIn(s.getUserAgentString());
    boolean draws = getSystemService(ActivityManager.class).getDeviceConfigurationInfo().reqGlEsVersion >= 0x30000;
    if (version < oldest || !draws) {
      clear();
      say(draws ? Notice.outdated(this, version, oldest) : Notice.graphics(this));
      return;
    }
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setGeolocationEnabled(false);
    s.setBlockNetworkLoads(true);
    text();
    page.setWebViewClient(new Site(this));
    page.setWebChromeClient(new Doors());
    page.addJavascriptInterface(new Phone(), "phone");
    page.setBackgroundColor(ground(this));
    page.setOverScrollMode(View.OVER_SCROLL_NEVER);
    page.setVerticalScrollBarEnabled(false);
    page.setHorizontalScrollBarEnabled(false);
    root.addView(page);
    cover = new View(this);
    cover.setBackgroundResource(R.drawable.start);
    root.addView(cover);
    page.requestFocus();
    page.loadUrl(Site.HOME + next.substring(next.lastIndexOf(' ') + 1));
  }

  /** From here on the page can be seen. Its loading screen has the same ground. */
  void uncover() {
    View c = cover;
    if (c == null) return;
    cover = null;
    c.animate().alpha(0).setDuration(300).withEndAction(() -> root.removeView(c));
  }

  private void say(View notice) {
    if (sorry != null) return;
    root.addView(sorry = notice);
    bars();
  }

  /** The addresses of the pages that led to where the player is, which comes last. */
  private String way() {
    String before = next;
    if (before != null) return before;
    WebBackForwardList pages = page.copyBackForwardList();
    StringBuilder way = new StringBuilder();
    for (int i = 0; i <= pages.getCurrentIndex(); i++) {
      String url = pages.getItemAtIndex(i).getUrl();
      way.append(url.indexOf('#') < 0 ? "#/" : url.substring(url.indexOf('#'))).append(' ');
    }
    return way.toString().trim();
  }

  /** Says something to the page. */
  private void tell(String js) {
    if (page != null) page.evaluateJavascript(js, null);
  }

  // ---- coming and going ----

  @Override
  protected void onStart() {
    super.onStart();
    visible = true;
    // Without a page this is the start, or somebody comes back who may have updated what was too old.
    if (page == null) open();
    else page.onResume();
  }

  @Override
  protected void onStop() {
    visible = false;
    if (page != null) page.onPause();
    super.onStop();
  }

  @Override
  protected void onSaveInstanceState(Bundle out) {
    super.onSaveInstanceState(out);
    out.putString(WAY, way());
  }

  @Override
  protected void onDestroy() {
    clear();
    super.onDestroy();
  }

  /** The process of the page is gone, mostly because its memory was needed. The game goes on where it was. */
  void lose() {
    next = way();
    clear();
    full = true;
    bars();
    if (++losses > 2) say(Notice.broken(this, "render process gone"));
    else if (visible) open();
  }

  // ---- the frame around the page ----

  /** The page lies behind the system bars and the camera, and is told how far they reach in. The keyboard pushes it up. */
  private void spread(WindowInsets in) {
    int top, right, bottom, left, keyboard;
    if (SDK_INT >= 30) {
      Insets bars = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
      top = bars.top;
      right = bars.right;
      bottom = bars.bottom;
      left = bars.left;
      keyboard = in.getInsets(WindowInsets.Type.ime()).bottom;
    } else {
      top = in.getSystemWindowInsetTop();
      right = in.getSystemWindowInsetRight();
      bottom = in.getSystemWindowInsetBottom();
      left = in.getSystemWindowInsetLeft();
      // The window keeps the size of the bars alone to itself on older versions, so it has to be asked for.
      keyboard = bottom > root.getRootWindowInsets().getStableInsetBottom() ? bottom : 0;
      DisplayCutout cutout = SDK_INT >= 28 ? in.getDisplayCutout() : null;
      if (cutout != null) {
        top = Math.max(top, cutout.getSafeInsetTop());
        right = Math.max(right, cutout.getSafeInsetRight());
        bottom = Math.max(bottom, cutout.getSafeInsetBottom());
        left = Math.max(left, cutout.getSafeInsetLeft());
      }
    }
    root.setPadding(0, 0, 0, keyboard);
    float px = getResources().getDisplayMetrics().density;
    insets = top / px + " " + right / px + " " + Math.max(0, bottom - keyboard) / px + " " + left / px;
    tell("window.onInsets?.('" + insets + "')");
  }

  /**
   * In a game and on the first page the system bars are out of the way; a swipe from the edge brings
   * them back for a moment. Without the navigation bar there is no back gesture either, which would
   * otherwise get hold of stones dragged from the edge of the board. When an app does this for the
   * first time, Android explains it to the player; as the first page does it too, that never
   * happens in the middle of a game.
   */
  private void bars() {
    TypedValue bright = new TypedValue();
    boolean darkIcons = getTheme().resolveAttribute(android.R.attr.windowLightStatusBar, bright, true) && bright.data != 0;
    boolean hidden = full && sorry == null;
    int flags = darkIcons ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | (SDK_INT >= 26 ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0) : 0;
    if (SDK_INT >= 30) {
      WindowInsetsController c = getWindow().getInsetsController();
      int all = WindowInsets.Type.systemBars();
      int dark = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
      c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
      c.setSystemBarsAppearance(darkIcons ? dark : 0, dark);
      if (hidden) c.hide(all);
      else c.show(all);
    } else {
      flags |= View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
      if (hidden) flags |= View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
    }
    // Android 11 has the new way already, but takes the colour of the icons only from the old one.
    if (SDK_INT <= 30) getWindow().getDecorView().setSystemUiVisibility(flags);
  }

  @Override
  public void onWindowFocusChanged(boolean focused) {
    super.onWindowFocusChanged(focused);
    // Before Android 11, a dialog or the keyboard brings the bars back for good.
    if (focused && SDK_INT < 30) bars();
  }

  /** Pages for reading have text as large as the player wants it on this phone, up to what they can hold. The menu and the board fill the screen exactly. */
  private void text() {
    if (page == null) return;
    int zoom = full ? 100 : Math.round(100 * Math.max(1, Math.min(1.3f, getResources().getConfiguration().fontScale)));
    page.getSettings().setTextZoom(zoom);
    tell("document.documentElement.style.setProperty('--zoom', " + zoom / 100f + ")");
  }

  @Override
  public void onConfigurationChanged(Configuration now) {
    super.onConfigurationChanged(now);
    text();
  }

  // ---- the back button ----

  /** On the first page the system keeps the back button, and leaves the app with its own animation. */
  private void setDeep(boolean on) {
    if (on == deep) return;
    deep = on;
    if (SDK_INT < 33) return;
    OnBackInvokedDispatcher d = getOnBackInvokedDispatcher();
    if (back == null) back = (OnBackInvokedCallback) this::goBack;
    if (on) d.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, (OnBackInvokedCallback) back);
    else d.unregisterOnBackInvokedCallback((OnBackInvokedCallback) back);
  }

  private void goBack() {
    tell("window.onBack?.()");
  }

  @Override
  public void onBackPressed() {
    if (deep) goBack();
    // From Android 12 on the system does the same: the window stays as it is and is there again at once.
    else if (!moveTaskToBack(false)) super.onBackPressed();
  }

  // ---- files and the camera ----

  /** What the page may reach outside itself, each time through a question the system asks the player. */
  private final class Doors extends WebChromeClient {
    @Override
    public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> then, FileChooserParams wanted) {
      if (chosen != null) chosen.onReceiveValue(null);
      chosen = then;
      Intent files = wanted.createIntent();
      if (Arrays.asList(wanted.getAcceptTypes()).contains("image/*")) {
        // Newer phones have a window for photos, with the latest in front. The one for files often begins in an empty folder.
        if (SDK_INT >= 33 && opens(new Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*"))) return true;
        files.putExtra(DocumentsContract.EXTRA_INITIAL_URI, DocumentsContract.buildRootUri("com.android.providers.media.documents", "images_root"));
      }
      if (opens(files)) return true;
      chosen = null;
      return false;
    }

    private boolean opens(Intent window) {
      try {
        startActivityForResult(window, 1);
        return true;
      } catch (ActivityNotFoundException e) {
        return false;
      }
    }

    /** What a video shows while it has no picture, such as the view of the camera. Otherwise that is a large grey play button. */
    @Override
    public Bitmap getDefaultVideoPoster() {
      return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
    }

    /** In online play the camera reads the code on the other phone. That is all that is ever granted. */
    @Override
    public void onPermissionRequest(PermissionRequest request) {
      asked = request;
      if (!Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) allow(false);
      else if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) allow(true);
      else requestPermissions(new String[] {Manifest.permission.CAMERA}, 2);
    }

    @Override
    public void onPermissionRequestCanceled(PermissionRequest request) {
      asked = null;
    }
  }

  private void allow(boolean camera) {
    if (asked == null) return;
    if (camera) asked.grant(new String[] {PermissionRequest.RESOURCE_VIDEO_CAPTURE});
    else asked.deny();
    asked = null;
  }

  @Override
  public void onRequestPermissionsResult(int request, String[] names, int[] results) {
    allow(results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED);
  }

  @Override
  protected void onActivityResult(int request, int result, Intent data) {
    if (chosen == null) return;
    chosen.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
    chosen = null;
  }

  // ---- what the page can ask for; src/android.ts is the other half ----

  private final class Phone {
    @JavascriptInterface
    public String insets() {
      return insets;
    }

    /**
     * After the app was closed in the background: the pages that led to this one, which comes last. The
     * page asks for them once. From then on they are in its history, also when it loads again.
     */
    @JavascriptInterface
    public String way() {
      String way = next;
      next = null;
      return way == null ? "" : way;
    }

    /** The first picture is there. */
    @JavascriptInterface
    public void ready() {
      runOnUiThread(() -> {
        losses = 0;
        started = true;
        if (sorry == null) return;
        // Something went wrong on the way, but not badly enough to stop it.
        root.removeView(sorry);
        sorry = null;
        bars();
      });
    }

    /** The page could not start. */
    @JavascriptInterface
    public void failed(String why) {
      runOnUiThread(() -> {
        if (!started) say(Notice.broken(Main.this, why));
      });
    }

    /** Where the player is: with a page to go back to, where the whole screen is wanted, and on which ground. */
    @JavascriptInterface
    public void at(boolean isDeep, boolean isFull, String isScene) {
      runOnUiThread(() -> {
        setDeep(isDeep);
        full = isFull;
        if (!isScene.equals(scene)) {
          scene = isScene;
          getPreferences(MODE_PRIVATE).edit().putString(SCENE, scene).apply();
          if (SDK_INT >= 31) getSplashScreen().setSplashScreenTheme(themeOf(scene));
          setTheme(themeOf(scene));
        }
        bars();
        text();
      });
    }

    @JavascriptInterface
    public void awake(boolean on) {
      runOnUiThread(() -> {
        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
      });
    }

    @JavascriptInterface
    public boolean canVibrate() {
      return touch.works();
    }

    @JavascriptInterface
    public void vibrate(String kind) {
      touch.play(kind);
    }

    /** Opens the share sheet with a text, or a file, or both. The bytes of the file come as base64. */
    @JavascriptInterface
    public void share(String title, String text, String name, String type, String bytes) {
      try {
        startActivity(Outbox.send(Main.this, title, text, name, type, bytes));
      } catch (IOException e) {
        // no room left on the phone, which the system has already told the player
      }
    }

    /** Puts a picture among the player's own. False if that did not work, or would take a permission, as before Android 10. */
    @JavascriptInterface
    public boolean keep(String name, String type, String bytes) {
      if (SDK_INT < 29) return false;
      ContentResolver all = getContentResolver();
      ContentValues about = new ContentValues();
      about.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
      about.put(MediaStore.MediaColumns.MIME_TYPE, type);
      about.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/" + getString(R.string.name));
      Uri picture = null;
      try {
        picture = all.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, about);
        try (OutputStream out = all.openOutputStream(picture)) {
          out.write(Base64.decode(bytes, Base64.DEFAULT));
        }
        return true;
      } catch (IOException | RuntimeException e) {
        // no room left, or a gallery with ideas of its own
        if (picture != null) all.delete(picture, null, null);
        return false;
      }
    }

    @JavascriptInterface
    public void copy(String text) {
      getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText(getString(R.string.name), text));
    }

    @JavascriptInterface
    public String paste() {
      ClipData clip = getSystemService(ClipboardManager.class).getPrimaryClip();
      return clip == null || clip.getItemCount() == 0 ? "" : clip.getItemAt(0).coerceToText(Main.this).toString();
    }
  }
}
