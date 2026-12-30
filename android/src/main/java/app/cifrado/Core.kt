package app.cifrado

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

object Core {
    init { System.loadLibrary("cifrado") }
    const val CREATE = 0
    const val EXPORT = 1
    const val PRINT = 2
    const val SEAL = 3
    const val UNSEAL = 4
    const val PROTECT = 5
    const val OPEN = 6
    private external fun run(op: Int, key: ByteArray, card: ByteArray, data: ByteArray, text: ByteArray): ByteArray?
    fun call(op: Int, key: ByteArray = byteArrayOf(), card: ByteArray = byteArrayOf(),
             data: ByteArray = byteArrayOf(), text: ByteArray = byteArrayOf()): ByteArray =
        run(op, key, card, data, text) ?: error("Invalid input or verification failed")
    fun fingerprint(card: ByteArray) = call(PRINT, card = card).decodeToString()
}

// Android Keystore holds the wrapping key. An encrypted record cannot be renamed.
class Vault(context: Context) {
    // All activities share one identity. Serialize first-use creation and contact writes.
    private companion object {
        val lock = Any()
    }
    private val prefs = context.getSharedPreferences("vault", Context.MODE_PRIVATE)
    private val alias = "cifrado-wrap-v1"
    private val key: SecretKey by lazy {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        store.getKey(alias, null) as? SecretKey ?: run {
            check(prefs.all.isEmpty())
            val gen = KeyGenerator.getInstance("AES", "AndroidKeyStore")
            gen.init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build())
            gen.generateKey()
        }
    }
    fun save(name: String, data: ByteArray) = synchronized(lock) {
        require(!prefs.contains(name))
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key)
        cipher.updateAAD(name.toByteArray())
        check(cipher.iv.size == 12)
        val encoded = Base64.encodeToString(cipher.iv + cipher.doFinal(data), Base64.NO_WRAP)
        check(prefs.edit().putString(name, encoded).commit())
    }
    fun read(name: String): ByteArray = synchronized(lock) {
        val bytes = Base64.decode(requireNotNull(prefs.getString(name, null)), Base64.NO_WRAP)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, bytes, 0, 12))
        cipher.updateAAD(name.toByteArray())
        cipher.doFinal(bytes, 12, bytes.size - 12)
    }
    fun contacts() = prefs.all.keys.filter { it.startsWith("peer/") }.map { it.drop(5) }.sorted()
    fun identity(): ByteArray = synchronized(lock) {
        if (!prefs.contains("identity")) {
            val newKey = Core.call(Core.CREATE)
            try { save("identity", newKey) } finally { newKey.fill(0) }
        }
        read("identity")
    }
}
