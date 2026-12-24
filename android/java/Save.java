package app.diufang;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** "Save to phone" in the share sheet: asks where to, and puts the file there. */
public final class Save extends Activity {
  @Override
  protected void onCreate(Bundle before) {
    super.onCreate(before);
    if (before != null) return;
    Intent where = new Intent(Intent.ACTION_CREATE_DOCUMENT)
        .addCategory(Intent.CATEGORY_OPENABLE)
        .setType(getIntent().getType())
        .putExtra(Intent.EXTRA_TITLE, getIntent().getData().getLastPathSegment());
    try {
      startActivityForResult(where, 1);
    } catch (ActivityNotFoundException e) {
      finish();
    }
  }

  @Override
  protected void onActivityResult(int request, int result, Intent data) {
    Uri to = data == null ? null : data.getData();
    if (to != null) {
      try (InputStream in = getContentResolver().openInputStream(getIntent().getData()); OutputStream out = getContentResolver().openOutputStream(to)) {
        byte[] some = new byte[8192];
        for (int n; (n = in.read(some)) > 0; ) out.write(some, 0, n);
      } catch (IOException e) {
        // no room left on the phone, which the system has already told the player
      }
    }
    finish();
  }
}
