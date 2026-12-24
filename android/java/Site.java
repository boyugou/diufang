package app.diufang;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** The address the game lives at. It exists only in this app: its files come out of the package, and nothing else is let in. */
final class Site extends WebViewClient {
  private static final String HOST = "appassets.androidplatform.net";
  /**
   * Google keeps this name free for exactly this use. Games and settings are stored under it,
   * so changing it would lose them.
   */
  static final String HOME = "https://" + HOST + "/";

  private final Main main;

  Site(Main main) {
    this.main = main;
  }

  /** The Chrome version a WebView is made from, or 0. */
  static int versionIn(String userAgent) {
    Matcher m = Pattern.compile("Chrome/(\\d+)").matcher(userAgent);
    return m.find() ? Integer.parseInt(m.group(1)) : 0;
  }

  private static boolean isHome(Uri u) {
    return "https".equals(u.getScheme()) && HOST.equals(u.getHost());
  }

  @Override
  public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
    Uri u = request.getUrl();
    if (!isHome(u)) return answer("text/plain", 403, "Forbidden", new ByteArrayInputStream(new byte[0]));
    String path = u.getPath().endsWith("/") ? u.getPath() + "index.html" : u.getPath();
    try {
      return answer(typeOf(path), 200, "OK", main.getAssets().open("web" + path));
    } catch (IOException e) {
      return answer("text/plain", 404, "Not Found", new ByteArrayInputStream(new byte[0]));
    }
  }

  private static WebResourceResponse answer(String type, int code, String reason, InputStream body) {
    return new WebResourceResponse(type, type.startsWith("text/") ? "utf-8" : null, code, reason, Collections.emptyMap(), body);
  }

  private static String typeOf(String path) {
    switch (path.substring(path.lastIndexOf('.') + 1)) {
      case "html": return "text/html";
      case "js": return "text/javascript";
      case "css": return "text/css";
      case "json": return "application/json";
      case "wasm": return "application/wasm";
      case "woff2": return "font/woff2";
      case "webp": return "image/webp";
      case "png": return "image/png";
      case "svg": return "image/svg+xml";
      default: return "application/octet-stream";
    }
  }

  @Override
  public void onPageCommitVisible(WebView view, String url) {
    main.uncover();
  }

  /** Links that lead out of the game open in the browser. */
  @Override
  public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
    Uri u = request.getUrl();
    if (isHome(u)) return false;
    if (u.getScheme() != null && u.getScheme().matches("https?|mailto")) {
      try {
        main.startActivity(new Intent(Intent.ACTION_VIEW, u));
      } catch (ActivityNotFoundException e) {
        // a phone without a browser
      }
    }
    return true;
  }

  @Override
  public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
    main.lose();
    return true;
  }
}
