package app.cifrado

import android.graphics.Bitmap
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.TextView
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import java.io.ByteArrayOutputStream
import org.junit.Assert.*
import org.junit.Test

class CompanionTest {
    @Test fun nativeRoundTrips() {
        val cm = Core.call(Core.CREATE)
        val pa = Core.call(Core.CREATE)
        val other = Core.call(Core.CREATE)
        val cmCard = Core.call(Core.EXPORT,cm)
        val paCard = Core.call(Core.EXPORT,pa)
        assertEquals(64, Core.fingerprint(cmCard).length)
        val plain = "Hello Pa 🌅".toByteArray()
        val file = Core.call(Core.SEAL,cm,paCard,plain)
        assertArrayEquals(plain,Core.call(Core.UNSEAL,pa,cmCard,file))
        assertTrue(runCatching { Core.call(Core.UNSEAL,other,cmCard,file) }.isFailure)
        assertTrue(runCatching { Core.call(Core.UNSEAL,pa,paCard,file) }.isFailure)
        file[file.lastIndex] = (file.last().toInt() xor 1).toByte()
        assertTrue(runCatching { Core.call(Core.UNSEAL,pa,cmCard,file) }.isFailure)
        val png = ByteArrayOutputStream()
        Bitmap.createBitmap(128,128,Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.PNG,100,png)
        val cover = Core.call(Core.PROTECT,cm,paCard,png.toByteArray(),plain)
        assertArrayEquals(plain,Core.call(Core.OPEN,pa,cmCard,cover))
        assertTrue(runCatching { Core.call(Core.OPEN,other,cmCard,cover) }.isFailure)
    }

    @Test fun keystorePersistsAndRejectsReplacement() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val first = Vault(context)
        val key = first.identity()
        assertArrayEquals(key,Vault(context).identity())
        val name = "test/" + java.util.UUID.randomUUID()
        first.save(name,byteArrayOf(1))
        assertArrayEquals(byteArrayOf(1), Vault(context).read(name))
        assertTrue(runCatching { first.save(name,byteArrayOf(2)) }.isFailure)
    }

    private fun visible(v: View): List<TextView> = when(v) {
        is TextView -> listOf(v)
        is ViewGroup -> (0 until v.childCount).flatMap { visible(v.getChildAt(it)) }
        else -> emptyList()
    }

    @Test fun firstExchangeScreens() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                val root = activity.window.decorView
                fun tap(name: String) = visible(root).filterIsInstance<Button>().first { it.text.toString()==name }.performClick()
                tap("Verify a contact")
                tap("Compare fingerprints")
                assertTrue(visible(root).any { it.text.startsWith("Choose a card and") })
                tap("←  Home")
                tap("My public card")
                assertTrue(visible(root).any { it.text.toString()=="My public card" })
            }
        }
    }

    private fun awaitLabel(scenario: ActivityScenario<MainActivity>, expected: String) {
        val deadline = android.os.SystemClock.elapsedRealtime() + 12000
        while (android.os.SystemClock.elapsedRealtime() < deadline) {
            var found = false
            scenario.onActivity { activity ->
                found = visible(activity.window.decorView).any { it.text.toString() == expected }
            }
            if (found) return
            android.os.SystemClock.sleep(60)
        }
        fail("Expected screen text: $expected")
    }

    private fun tap(activity: MainActivity, name: String) {
        visible(activity.window.decorView).filterIsInstance<Button>()
            .first { it.text.toString() == name }.performClick()
    }

    // Exercise the same content URI and ACTION_SEND path used by a file manager.
    @Test fun sharedCardAndEncryptedPhoto() {
        org.junit.Assume.assumeTrue(android.os.Build.VERSION.SDK_INT >= 29)
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val resolver = context.contentResolver
        val name = "Sender" + java.util.UUID.randomUUID().toString().take(8)
        fun receive(bytes: ByteArray, test: (ActivityScenario<MainActivity>) -> Unit) {
            val info = android.content.ContentValues().apply {
                put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, "$name.bin")
                put(android.provider.MediaStore.MediaColumns.MIME_TYPE, "application/octet-stream")
            }
            val uri = requireNotNull(resolver.insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, info))
            try {
                requireNotNull(resolver.openOutputStream(uri)).use { it.write(bytes) }
                val intent = android.content.Intent(context, MainActivity::class.java).apply {
                    action = android.content.Intent.ACTION_SEND
                    type = "application/octet-stream"
                    putExtra(android.content.Intent.EXTRA_STREAM,uri)
                    addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK or android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                ActivityScenario.launch<MainActivity>(intent).use { test(it) }
            } finally {
                resolver.delete(uri,null,null)
            }
        }
        val sender = Core.call(Core.CREATE)
        val card = Core.call(Core.EXPORT,sender)
        val vault = Vault(context)
        val recipient = Core.call(Core.EXPORT,vault.identity())
        try {
            receive(card) { scenario ->
                scenario.onActivity { activity ->
                    tap(activity,"Verify a contact")
                    visible(activity.window.decorView).filterIsInstance<android.widget.EditText>().single().setText(name)
                    tap(activity,"Compare fingerprints")
                }
                awaitLabel(scenario,"Compare with $name")
                scenario.onActivity { activity ->
                    tap(activity,"Trust $name")
                    assertFalse(vault.contacts().contains(name))
                    val views = visible(activity.window.decorView)
                    assertTrue(views.any { it.text.toString().filterNot(Char::isWhitespace) == Core.fingerprint(card) })
                    views.filterIsInstance<android.widget.CheckBox>().single().performClick()
                    tap(activity,"Trust $name")
                }
                awaitLabel(scenario,"Verified $name")
            }
            val photo = ByteArrayOutputStream()
            Bitmap.createBitmap(2048,128,Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.PNG,100,photo)
            val sealed = Core.call(Core.SEAL,sender,recipient,photo.toByteArray())
            fun open(scenario: ActivityScenario<MainActivity>) {
                scenario.onActivity { activity ->
                    tap(activity,"Open protected file or PNG")
                    tap(activity,"Verify and open")
                    assertTrue(visible(activity.window.decorView).any { it.text.toString()=="Choose the expected sender." })
                    val spinners = ArrayList<android.widget.Spinner>()

                    fun visit(v: View) {
                        if (v is android.widget.Spinner) spinners.add(v)
                        else if (v is ViewGroup) for (i in 0 until v.childCount) visit(v.getChildAt(i))
                    }
                    visit(activity.window.decorView)
                    spinners.single().setSelection(vault.contacts().indexOf(name)+1)
                    tap(activity,"Verify and open")
                }
            }
            receive(sealed) { scenario ->
                open(scenario)
                awaitLabel(scenario,"From $name")
                awaitLabel(scenario,"Save private copy")
                scenario.onActivity { activity ->
                    val photos = arrayListOf<View>()
                    activity.window.decorView.findViewsWithText(photos,"Verified photo",View.FIND_VIEWS_WITH_CONTENT_DESCRIPTION)
                    val preview = photos.single() as android.widget.ImageView
                    val image = preview.drawable as android.graphics.drawable.BitmapDrawable
                    assertEquals(1024, image.bitmap.width)
                    assertEquals(64, image.bitmap.height)
                }
            }
            sealed[sealed.lastIndex] = (sealed.last().toInt() xor 1).toByte()
            receive(sealed) { scenario ->
                open(scenario)
                awaitLabel(scenario,"Cannot verify. Check the sender and original file.")
                scenario.onActivity { activity ->
                    assertFalse(visible(activity.window.decorView).any { it.text.toString()=="From $name" })
                }
            }
        } finally {
            context.getSharedPreferences("vault", android.content.Context.MODE_PRIVATE)
                .edit().remove("peer/$name").commit()
        }
    }
}
