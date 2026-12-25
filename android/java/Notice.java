package app.diufang;

import static android.os.Build.VERSION.SDK_INT;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.text.TextDirectionHeuristics;
import android.view.Gravity;
import android.view.View;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/** What the player reads when the game cannot start: what is wrong and what helps, in the language of the phone. The sentences stand in src/content/phone.ts. */
final class Notice extends ScrollView {
  private static final int INK = 0xff15120f;
  private static final int PAPER = 0xfff5f1e9;
  private static final int SOFT = 0xb3f5f1e9;

  /** The WebView is older than `oldest`; `version` is 0 if there is none at all. */
  static View outdated(Context c, int version, int oldest) {
    return new Notice(c, true, c.getString(version == 0 ? R.string.missing : R.string.outdated, nameOf(c), version, oldest), "");
  }

  static View graphics(Context c) {
    return new Notice(c, false, c.getString(R.string.graphics), "");
  }

  static View broken(Context c, String why) {
    return new Notice(c, true, c.getString(R.string.broken, nameOf(c)), why);
  }

  private Notice(Context c, boolean update, String text, String small) {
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
    // Arabic goes from the right, even where a line begins with a name in other letters.
    boolean right = TextDirectionHeuristics.ANYRTL_LTR.isRtl(text, 0, text.length());
    sheet.setLayoutDirection(right ? LAYOUT_DIRECTION_RTL : LAYOUT_DIRECTION_LTR);
    write(sheet, c.getString(R.string.name), 26, PAPER).setTypeface(Typeface.SERIF);
    write(sheet, text, 16, SOFT).setTextDirection(right ? TEXT_DIRECTION_RTL : TEXT_DIRECTION_LTR);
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
    t.setTextAlignment(TEXT_ALIGNMENT_VIEW_START);
    t.setPadding(0, dp(4), 0, dp(4));
    to.addView(t);
    return t;
  }

  /** The button that opens the app store at the right page, on phones that have a store. */
  private void store(LinearLayout to) {
    PackageInfo p = component();
    Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + (p == null ? "com.google.android.webview" : p.packageName)));
    if (i.resolveActivity(getContext().getPackageManager()) == null) return;
    TextView b = write(to, getContext().getString(R.string.update), 20, Color.WHITE);
    b.setTypeface(Typeface.SERIF);
    b.setTextAlignment(TEXT_ALIGNMENT_CENTER);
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
