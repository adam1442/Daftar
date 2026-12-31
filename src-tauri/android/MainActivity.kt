// Replaces gen/android/app/src/main/java/app/daftar/workspace/MainActivity.kt.
package app.daftar.workspace

import android.os.Bundle
import android.view.View
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    // Old system WebViews do not report system bars or the keyboard to CSS, so the content view is
    // inset natively and the insets are consumed (CSS env(safe-area-inset-*) is then 0: no doubling).
    val content = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val box = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or
          WindowInsetsCompat.Type.displayCutout() or
          WindowInsetsCompat.Type.ime()
      )
      view.setPadding(box.left, box.top, box.right, box.bottom)
      WindowInsetsCompat.CONSUMED
    }
  }
}
