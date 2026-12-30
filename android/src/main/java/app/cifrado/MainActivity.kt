package app.cifrado

import android.app.Activity
import android.app.KeyguardManager
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.text.InputType
import android.view.View
import android.view.WindowManager
import android.widget.*
import androidx.core.content.FileProvider
import androidx.core.content.IntentCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import java.io.File
import java.util.concurrent.Executors

class MainActivity : Activity() {
    private val vault by lazy { Vault(this) }
    private val worker = Executors.newSingleThreadExecutor()
    private lateinit var panel: LinearLayout
    private lateinit var status: TextView
    private var pending: ByteArray? = null
    private var incoming: Uri? = null
    private var selected: Uri? = null
    private var pickAction: ((Uri) -> Unit)? = null
    private var busy = false
    private var externalFlow = false
    private var generation = 0
    private val cancelAuth = android.os.CancellationSignal()
    private var unlocked = false
    private var privateText: TextView? = null
    private val ink = Color.rgb(60, 36, 23)
    private val copper = Color.rgb(133, 66, 32)
    private val cream = Color.rgb(252, 246, 235)
    private val sand = Color.rgb(240, 225, 204)
    private val limit = 8 * 1024 * 1024
    private val invitation = "Cifrado setup and installation\nhttps://github.com/chethan-9817/_cifraado_/tree/feature/companion/android"
    private fun dp(n: Int) = (resources.displayMetrics.density * n).toInt()

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        val scroll = ScrollView(this).apply {
            setBackgroundColor(cream)
            ViewCompat.setOnApplyWindowInsetsListener(this) { v, inset ->
                val safe = inset.getInsets(WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
                v.setPadding(safe.left, safe.top, safe.right, safe.bottom)
                inset
            }
        }
        panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24),dp(26),dp(24),dp(32))
        }
        scroll.addView(panel)
        setContentView(scroll)
        incoming = when (intent.action) {
            Intent.ACTION_SEND -> IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)
            Intent.ACTION_VIEW -> intent.data
            else -> null
        }?.takeIf { it.scheme == "content" && it.authority != "$packageName.share" }
        val lock = getSystemService(KeyguardManager::class.java)
        if (lock.isDeviceSecure && android.os.Build.VERSION.SDK_INT >= 30) {
            val options = android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_STRONG or
                android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL
            android.hardware.biometrics.BiometricPrompt.Builder(this)
                .setTitle("Unlock Cifrado")
                .setAllowedAuthenticators(options)
                .build().authenticate(cancelAuth, mainExecutor,
                    object : android.hardware.biometrics.BiometricPrompt.AuthenticationCallback() {
                        override fun onAuthenticationSucceeded(result: android.hardware.biometrics.BiometricPrompt.AuthenticationResult) {
                            if (!isDestroyed && !isFinishing) {
                                unlocked = true
                                home()
                            }
                        }
                        override fun onAuthenticationError(code: Int, message: CharSequence) {
                            finish()
                        }
                    })
        } else if (lock.isDeviceSecure) {
            startActivityForResult(lock.createConfirmDeviceCredentialIntent("Unlock Cifrado", "Confirm your screen lock"), 3)
        } else {
            unlocked = true
            home()
        }
    }

    private fun label(value: String, size: Float = 16f, bold: Boolean = false): TextView {
        val view = TextView(this).apply {
            text = value
            textSize = size
            setTextColor(if (bold) ink else copper)
            if (bold) setTypeface(Typeface.DEFAULT, Typeface.BOLD)
            setLineSpacing(dp(3).toFloat(), 1f)
            setPadding(0,dp(6),0,dp(6))
            isSaveEnabled = false
        }
        panel.addView(view)
        return view
    }

    private fun button(title: String, primary: Boolean = false, action: () -> Unit) {
        val b = Button(this).apply {
            text = title
            isAllCaps = false
            textSize = 16f
            setTextColor(if (primary) cream else ink)
            background = GradientDrawable().apply {
                cornerRadius = dp(15).toFloat()
                setColor(if (primary) copper else sand)
            }
            setOnClickListener { if (!busy && unlocked) action() }
        }
        panel.addView(b, LinearLayout.LayoutParams(-1,dp(54)).apply { topMargin=dp(10) })
    }

    private fun field(hintText: String, lines: Int = 1): EditText {
        val edit = EditText(this).apply {
            hint = hintText
            setTextColor(ink)
            setHintTextColor(copper)
            setMinLines(lines)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS or
                (if (lines > 1) InputType.TYPE_TEXT_FLAG_MULTI_LINE else 0)
            isSaveEnabled = false
            importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        }
        panel.addView(edit)
        return edit
    }

    private fun page(title: String, subtitle: String, back: Boolean = true) {
        generation++
        pending?.fill(0)
        pending = null
        privateText?.text = ""
        privateText = null
        panel.removeAllViews()
        label("▣   C I F R A D O     /     COMPANION",13f,true)
        label(title,31f,true)
        label(subtitle)
        if (back) button("←  Home") { home() }
        status = label("",14f,true)
        status.accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        (panel.parent as ScrollView).scrollTo(0,0)
    }

    private fun home() {
        selected = null
        pickAction = null
        val count = vault.contacts().size
        page("Private exchange", "Offline   ·   $count verified contacts",false)
        if (!getSystemService(KeyguardManager::class.java).isDeviceSecure)
            label("No screen lock. Set one before using private data.",14f)
        if (incoming != null) label("Shared file ready. Choose how to use it below.",16f,true)
        label("01    Connect",19f,true)
        button("My public card",count==0) { myCard() }
        button("Verify a contact") { verify() }
        label("02    Protect",19f,true)
        button("Private photo or document",count>0) { exchange(Core.SEAL) }
        button("Private text in a public PNG") { exchange(Core.PROTECT) }
        label("03    Receive",19f,true)
        button("Open protected file or PNG") { exchange(Core.UNSEAL) }
        button("Invite someone") {
            externalFlow = true
            startActivityForResult(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
                type="text/plain"
                putExtra(Intent.EXTRA_TEXT,invitation)
            },"Share setup instructions"),4)
        }
        label("Research build  •  Use sample data",13f)
    }

    private fun work(failure: String, task: () -> ByteArray, done: (ByteArray) -> Unit) {
        if (busy) return
        busy = true
        status.text = getString(R.string.working)
        val screen = generation
        worker.execute {
            val result = runCatching(task)
            runOnUiThread {
                busy = false
                if (screen != generation || isDestroyed || isFinishing) {
                    result.getOrNull()?.fill(0)
                } else {
                    status.text = ""
                    result.onSuccess(done).onFailure { status.text = failure }
                }
            }
        }
    }

    private fun myCard() {
        page("My public card","Send this card to your contact. Compare the full fingerprint in person. Your private keys stay on this device.")
        work("Could not access your device key.",{
            val key = vault.identity()
            try { Core.call(Core.EXPORT,key) } finally { key.fill(0) }
        }) { card ->
            val fp = Core.fingerprint(card)
            fingerprint(fp)
            button("Share public card",true) { share(card,"contact.pub") }
            button("Save public card") { save(card,"contact.pub") }
            label("Clearing app data or uninstalling loses your keys. Existing messages cannot be recovered.",14f)
        }
    }

    private fun verify() {
        page("Verify a contact","Choose their .pub card, then compare both screens together in person.")
        val name = field("Local name, e.g. Pa")
        choose()
        button("Compare fingerprints",true) {
            val alias = name.text.toString().trim()
            val uri = selected
            if (uri == null || !alias.matches(Regex("[a-zA-Z0-9]{1,32}")) ||
                vault.contacts().any { it.equals(alias,true) }) {
                status.text = getString(R.string.invalid_card_fields)
                return@button
            }
            work("Invalid public card. Ask your contact to export it again.",{
                read(uri,4096).also { Core.fingerprint(it) }
            }) { card ->
                page("Compare with $alias","Ask them to open My public card on their device. Check every group together. A mismatch means stop.")
                val fp = Core.fingerprint(card)
                fingerprint(fp)
                val check = CheckBox(this).apply {
                    text = getString(R.string.confirm_groups)
                    setTextColor(ink)
                    isSaveEnabled = false
                }
                panel.addView(check)
                button("Trust $alias",true) {
                    if (check.isChecked) {
                        work("Contact could not be saved.",{
                            vault.save("peer/$alias",card)
                            byteArrayOf()
                        }) {
                            incoming = null
                            home()
                            status.text = getString(R.string.verified_name, alias)
                        }
                    } else status.text = getString(R.string.verify_first)
                }
                button("Mismatch — discard") { incoming = null; home() }
            }
        }
    }

    private fun fingerprint(fp: String) {
        val groups = fp.chunked(8).chunked(2).joinToString("\n") { it.joinToString("   ") }
        label(groups,18f,true).apply {
            typeface = Typeface.MONOSPACE
            setTextIsSelectable(true)
            setLineSpacing(dp(7).toFloat(),1f)
        }
    }
    private fun choose() {
        selected = incoming
        val indicator = label(if (selected == null) "No file chosen" else "Shared file selected",14f)
        button("Choose a file") {
            pickAction = {
                selected = it
                indicator.text = getString(R.string.selected)
            }
            externalFlow = true
            startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "*/*"
            },1)
        }
    }

    private fun exchange(mode: Int) {
        val opening = mode == Core.UNSEAL
        val writing = mode == Core.PROTECT
        page(when {
            opening -> "Open attachment"
            writing -> "Private message"
            else -> "Protect a file"
        },when {
            opening -> "Select the expected sender and the original attachment. Verification happens before display."
            writing -> "Only your text is private. Choose a public RGB PNG up to 4096 × 4096. Send it as a file."
            else -> "The whole file is encrypted, including metadata. The recipient gets the original bytes. Maximum 8 MiB."
        })
        val contacts = vault.contacts()
        if (contacts.isEmpty()) {
            label("First exchange public cards and verify each other.")
            button("Get started",true) { myCard() }
            return
        }
        label(if (opening) "Expected sender" else "Recipient",16f,true)
        val peer = Spinner(this)
        peer.adapter = ArrayAdapter(this,android.R.layout.simple_spinner_dropdown_item,
            listOf("Select a verified contact") + contacts)
        panel.addView(peer,LinearLayout.LayoutParams(-1,dp(52)))
        choose()
        val draft = if (writing) field("Write a private message",3) else null
        if (draft != null) privateText = draft
        button(if (opening) "Verify and open" else "Protect",true) {
            val file = selected
            val alias = contacts.getOrNull(peer.selectedItemPosition - 1)
            if (alias == null) {
                status.text = if (opening) "Choose the expected sender." else "Choose the recipient."
                return@button
            }
            if (file == null || (writing && draft?.text.isNullOrBlank())) {
                status.text = getString(R.string.complete_fields)
                return@button
            }
            if ((draft?.length() ?: 0) > 65536) {
                status.text = getString(R.string.too_long)
                return@button
            }
            val text = draft?.text?.toString()?.toByteArray() ?: byteArrayOf()
            var op = mode
            work(if (opening) "Cannot verify. Check the sender and original file."
                 else "Check the file size, format and capacity.",{
                val bytes = read(file, if(opening) 32*1024*1024 else limit)
                if (opening && bytes.take(4) == listOf<Byte>(-119,80,78,71)) op = Core.OPEN
                val card = vault.read("peer/$alias")
                val key = vault.identity()
                try { Core.call(op,key,card,bytes,text) }
                finally { key.fill(0); bytes.fill(0); text.fill(0) }
            }) { output ->
                incoming = null
                page(if (opening) "From $alias" else "For $alias",
                    if (opening) "Signature verified" else "Send the original as an attachment. Do not compress it.")
                when(op) {
                    Core.OPEN -> {
                        privateText = label(output.decodeToString(),21f,true)
                        output.fill(0)
                    }
                    Core.UNSEAL -> recovered(output)
                    else -> {
                        val filename = if (writing) "message.png" else "attachment.cifrado"
                        label(filename,20f,true)
                        button("Share attachment",true) { share(output,filename) }
                        button("Save attachment") { save(output,filename) }
                    }
                }
            }
        }
    }

    private fun recovered(bytes: ByteArray) {
        pending = bytes
        val bounds = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
        android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.size,bounds)
        val name = when(bounds.outMimeType) {
            "image/jpeg" -> "photo.jpg"
            "image/png" -> "photo.png"
            "image/webp" -> "photo.webp"
            else -> if (bytes.size >= 5 && String(bytes,0,5,Charsets.US_ASCII)=="%PDF-") "document.pdf" else "recovered.bin"
        }
        if (name.startsWith("photo.") && bounds.outWidth in 1..16384 && bounds.outHeight in 1..16384) {
            // BitmapFactory accepts zero as a default, but our scale calculation needs a positive divisor.
            val options = android.graphics.BitmapFactory.Options().apply { inSampleSize = 1 }
            while (maxOf(bounds.outWidth,bounds.outHeight) / options.inSampleSize > 1024) {
                options.inSampleSize *= 2
            }
            android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.size,options)?.let { bitmap ->
                panel.addView(ImageView(this).apply {
                    adjustViewBounds = true
                    maxHeight = dp(320)
                    setImageBitmap(bitmap)
                    contentDescription = "Verified photo"
                },LinearLayout.LayoutParams(-1,-2))
            }
        }
        label("Saving creates an unencrypted copy. Check the extension and only open trusted files.")
        button("Save private copy",true) { save(bytes,name) }
    }

    private fun read(uri: Uri, maximum: Int): ByteArray {
        require(uri.scheme=="content" && uri.authority != "$packageName.share")
        requireNotNull(contentResolver.openInputStream(uri)).use { stream ->
            val out = java.io.ByteArrayOutputStream()
            val buffer = ByteArray(16384)
            while (true) {
                val n = stream.read(buffer)
                if (n < 0) break
                require(out.size()+n <= maximum)
                out.write(buffer,0,n)
            }
            require(out.size()>0)
            return out.toByteArray()
        }
    }

    private fun share(data: ByteArray, filename: String) {
        work("Unable to prepare the attachment.",{
            val folder = File(cacheDir,"outbox")
            folder.mkdirs()
            folder.listFiles()?.filter { System.currentTimeMillis()-it.lastModified()>86400000 }?.forEach { it.delete() }
            val file = File(folder,java.util.UUID.randomUUID().toString()+"-"+filename)
            file.writeBytes(data)
            FileProvider.getUriForFile(this,"$packageName.share",file).toString().toByteArray()
        }) {
            val uri = Uri.parse(it.decodeToString())
            val send = Intent(Intent.ACTION_SEND).apply {
                type = "application/octet-stream"
                putExtra(Intent.EXTRA_STREAM,uri)
                clipData = android.content.ClipData.newUri(contentResolver,"Cifrado",uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            externalFlow = true
            startActivityForResult(Intent.createChooser(send,"Share as a file"),4)
        }
    }

    private fun save(bytes: ByteArray, name: String) {
        pending = bytes
        externalFlow = true
        startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            type = if (name.endsWith(".png")) "image/png" else "application/octet-stream"
            addCategory(Intent.CATEGORY_OPENABLE)
            putExtra(Intent.EXTRA_TITLE,name)
        },2)
    }

    override fun onActivityResult(requestCode: Int,resultCode: Int,data: Intent?) {
        super.onActivityResult(requestCode,resultCode,data)
        externalFlow = false
        if (requestCode==3) {
            if (resultCode!=RESULT_OK) { finish(); return }
            unlocked = true
            home()
            return
        }
        if (!unlocked || resultCode!=RESULT_OK) return
        val uri = data?.data ?: return
        if (requestCode==1) pickAction?.invoke(uri)
        if (requestCode==2) pending?.let { bytes ->
            work("Could not save file.",{
                requireNotNull(contentResolver.openOutputStream(uri,"wt")).use { it.write(bytes) }
                byteArrayOf()
            }) { status.text = getString(R.string.saved) }
        }
    }

    override fun onStop() {
        super.onStop()
        if (unlocked && !externalFlow && !isChangingConfigurations) {
            unlocked = false
            privateText?.text = ""
            finish()
        }
    }

    override fun onDestroy() {
        pending?.fill(0)
        cancelAuth.cancel()
        worker.shutdown()
        super.onDestroy()
    }
}
