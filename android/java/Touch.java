package app.diufang;

import static android.os.Build.VERSION.SDK_INT;
import static android.os.VibrationEffect.Composition.PRIMITIVE_CLICK;
import static android.os.VibrationEffect.Composition.PRIMITIVE_TICK;

import android.content.Context;
import android.media.AudioAttributes;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;

/** What a stone feels like in the hand: a tap when it lands, and three when a square is closed, the last one firm. */
@SuppressWarnings("deprecation") // what replaced it is not on older phones
final class Touch {
  private final Vibrator motor;

  Touch(Context c) {
    motor = SDK_INT >= 31 ? c.getSystemService(VibratorManager.class).getDefaultVibrator() : c.getSystemService(Vibrator.class);
  }

  boolean works() {
    return motor.hasVibrator();
  }

  /** `kind` is "place", "form" for a square, or "line" for a whole line. */
  void play(String kind) {
    boolean place = kind.equals("place");
    boolean line = kind.equals("line");
    if (SDK_INT < 26) {
      motor.vibrate(place ? new long[] {0, 14} : new long[] {0, 12, 45, 12, 45, line ? 60 : 30}, -1);
      return;
    }
    VibrationEffect e;
    if (SDK_INT >= 30 && motor.areAllPrimitivesSupported(PRIMITIVE_CLICK, PRIMITIVE_TICK)) {
      VibrationEffect.Composition c = VibrationEffect.startComposition();
      if (place) c.addPrimitive(PRIMITIVE_CLICK, 0.55f);
      else {
        c.addPrimitive(PRIMITIVE_TICK, 0.5f).addPrimitive(PRIMITIVE_TICK, 0.75f, 45).addPrimitive(PRIMITIVE_CLICK, 1, 45);
        if (line) c.addPrimitive(PRIMITIVE_CLICK, 1, 60);
      }
      e = c.compose();
    } else if (place) {
      e = SDK_INT >= 29 ? VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK) : VibrationEffect.createOneShot(14, 130);
    } else {
      e = VibrationEffect.createWaveform(new long[] {0, 12, 45, 12, 45, line ? 60 : 30}, new int[] {0, 90, 0, 130, 0, 255}, -1);
    }
    // It belongs to the sounds of the game, so it follows the phone's setting for those, not the one for the keyboard.
    if (SDK_INT >= 33) motor.vibrate(e, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_MEDIA));
    else motor.vibrate(e, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).build());
  }
}
