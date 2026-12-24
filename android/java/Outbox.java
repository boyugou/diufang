package app.diufang;

import android.content.ClipData;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.util.Base64;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/** Lends the file that is being shared to the app the player picks. */
public final class Outbox extends ContentProvider {
  private static File file(Context c, String name) {
    return new File(new File(c.getCacheDir(), "outbox"), name.replaceAll("[/\\\\\\p{Cntrl}]", "_"));
  }

  /** The share sheet with a text, or a file, or both. */
  static Intent send(Context c, String title, String text, String name, String type, String base64) throws IOException {
    Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain");
    if (!title.isEmpty()) i.putExtra(Intent.EXTRA_SUBJECT, title);
    if (!text.isEmpty()) i.putExtra(Intent.EXTRA_TEXT, text);
    Intent sheet = Intent.createChooser(i, null);
    if (name.isEmpty()) return sheet;

    File f = file(c, name);
    f.getParentFile().mkdirs();
    try (OutputStream out = new FileOutputStream(f)) {
      out.write(Base64.decode(base64, Base64.DEFAULT));
    }
    Uri uri = new Uri.Builder().scheme("content").authority(c.getPackageName() + ".outbox").appendPath(f.getName()).build();
    i.setDataAndType(null, type.isEmpty() ? "application/octet-stream" : type)
        .putExtra(Intent.EXTRA_STREAM, uri)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        .setClipData(ClipData.newRawUri(f.getName(), uri));
    Intent save = new Intent(c, Save.class).setDataAndType(uri, i.getType());
    return Intent.createChooser(i, null).putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] {save});
  }

  @Override
  public boolean onCreate() {
    return true;
  }

  @Override
  public String getType(Uri uri) {
    String name = uri.getLastPathSegment();
    String type = android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substring(name.lastIndexOf('.') + 1));
    return type == null ? "application/octet-stream" : type;
  }

  @Override
  public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
    return ParcelFileDescriptor.open(file(getContext(), uri.getLastPathSegment()), ParcelFileDescriptor.MODE_READ_ONLY);
  }

  @Override
  public Cursor query(Uri uri, String[] columns, String where, String[] args, String order) {
    File f = file(getContext(), uri.getLastPathSegment());
    MatrixCursor c = new MatrixCursor(new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
    c.addRow(new Object[] {f.getName(), f.length()});
    return c;
  }

  @Override
  public Uri insert(Uri uri, ContentValues values) {
    throw new UnsupportedOperationException();
  }

  @Override
  public int update(Uri uri, ContentValues values, String where, String[] args) {
    throw new UnsupportedOperationException();
  }

  @Override
  public int delete(Uri uri, String where, String[] args) {
    throw new UnsupportedOperationException();
  }
}
