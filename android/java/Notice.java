package app.diufang;

import static android.os.Build.VERSION.SDK_INT;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.view.Gravity;
import android.view.View;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/** What the player reads when the game cannot start: what is wrong and what helps, in both languages. */
final class Notice extends ScrollView {
  private static final int INK = 0xff15120f;
  private static final int PAPER = 0xfff5f1e9;
  private static final int SOFT = 0xb3f5f1e9;

  /** The WebView is older than `oldest`; `version` is 0 if there is none at all. */
  static View outdated(Context c, int version, int oldest) {
    String name = nameOf(c);
    if (version == 0) {
      return new Notice(c, true, "",
          "手机里缺一样东西", "丢方要靠「" + name + "」画出棋盘。这部手机上没有它，或者它正在更新。等一会儿再打开；还不行，就到应用商店里装上。",
          "Something is missing", "Diufang draws its board with “" + name + "”. It is not on this phone, or it is being updated right now. Try again in a moment. If that does not help, install it from your app store.");
    }
    return new Notice(c, true, "",
        "先更新一样东西", "丢方要靠手机里的「" + name + "」画出棋盘。它现在是第 " + version + " 版，太旧了，要第 " + oldest + " 版以上。到应用商店里把它更新了，商店里没有，就更新手机系统。完了再打开就能下。",
        "One thing to update first", "Diufang draws its board with “" + name + "”, which is already on your phone. Version " + version + " is too old for that; it takes " + oldest + " or newer. Update it in your app store or, if it is not there, update the phone’s system. Then open the game again.");
  }

  static View graphics(Context c) {
    return new Notice(c, false, "",
        "这部手机画不出来", "丢方的地面和石子是立体的，要用 OpenGL ES 3.0 来画，这部手机的显卡没有。得换一部新些的手机才能下。",
        "This phone cannot draw the game", "The ground and the stones are drawn in 3D with OpenGL ES 3.0, which the graphics chip of this phone does not have. The game needs a newer phone.");
  }

  static View broken(Context c, String why) {
    String name = nameOf(c);
    return new Notice(c, true, why,
        "游戏没打开", "关掉再开一次。还不行，就把手机重启一下，或者到应用商店里更新「" + name + "」。",
        "The game did not start", "Close it and open it again. If that does not help, restart the phone, or update “" + name + "” in your app store.");
  }

  private Notice(Context c, boolean update, String small, String... text) {
    super(c);
    setFillViewport(true);
    setBackgroundColor(Main.ground(c));
    LinearLayout sheet = new LinearLayout(c);
    sheet.setOrientation(LinearLayout.VERTICAL);
    sheet.setPadding(dp(24), dp(22), dp(24), dp(24));
    GradientDrawable field = new GradientDrawable();
    field.setColor(INK);
    field.setStroke(dp(3), PAPER);
    sheet.setBackground(field);
    for (int i = 0; i < text.length; i += 2) {
      if (i > 0) line(sheet);
      write(sheet, text[i], 26, PAPER).setTypeface(Typeface.SERIF);
      write(sheet, text[i + 1], 16, SOFT);
    }
    if (!small.isEmpty()) write(sheet, small, 12, SOFT);
    if (update) store(sheet);
    FrameLayout middle = new FrameLayout(c);
    middle.setPadding(dp(20), dp(48), dp(20), dp(48));
    middle.addView(sheet, new FrameLayout.LayoutParams(Math.min(dp(480), getResources().getDisplayMetrics().widthPixels - dp(40)), LayoutParams.WRAP_CONTENT, Gravity.CENTER));
    addView(middle);
  }

  private int dp(float n) {
    return Math.round(n * getResources().getDisplayMetrics().density);
  }

  private TextView write(LinearLayout to, String text, int size, int colour) {
    TextView t = new TextView(getContext());
    t.setText(text);
    t.setTextSize(size);
    t.setTextColor(colour);
    t.setLineSpacing(0, 1.3f);
    t.setPadding(0, dp(4), 0, dp(4));
    to.addView(t);
    return t;
  }

  private void line(LinearLayout to) {
    View v = new View(getContext());
    v.setBackgroundColor(0x38f5f1e9);
    LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, dp(1));
    p.setMargins(0, dp(14), 0, dp(10));
    to.addView(v, p);
  }

  /** The button that opens the app store at the right page, on phones that have a store. */
  private void store(LinearLayout to) {
    PackageInfo p = component();
    Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + (p == null ? "com.google.android.webview" : p.packageName)));
    if (i.resolveActivity(getContext().getPackageManager()) == null) return;
    TextView b = write(to, "去更新  Update", 20, Color.WHITE);
    b.setTypeface(Typeface.SERIF);
    b.setGravity(Gravity.CENTER);
    b.setPadding(0, dp(12), 0, dp(12));
    b.setBackgroundColor(getContext().getColor(R.color.red));
    ((LinearLayout.LayoutParams) b.getLayoutParams()).topMargin = dp(16);
    b.setOnClickListener((v) -> getContext().startActivity(i));
  }

  /** The app that draws web pages on this phone, as far as Android tells. */
  private static PackageInfo component() {
    return SDK_INT >= 26 ? WebView.getCurrentWebViewPackage() : null;
  }

  private static String nameOf(Context c) {
    PackageInfo p = component();
    return p == null ? "Android System WebView" : p.applicationInfo.loadLabel(c.getPackageManager()).toString();
  }
}
