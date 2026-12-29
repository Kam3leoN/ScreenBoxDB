package app.screenbox.db

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.util.Base64
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.window.OnBackInvokedDispatcher
import java.io.OutputStream

/** L'administration en plein écran. Aucun secret ici : on se connecte dans la page. */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var panne: View
    private var attente: ValueCallback<Array<Uri>>? = null
    private var enPanne = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(etat: Bundle?) {
        super.onCreate(etat)
        web = WebView(this).apply {
            setBackgroundColor(getColor(R.color.fond))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            webViewClient = Navigation()
            webChromeClient = Fichiers()
            addJavascriptInterface(Pont(), "ScreenBoxAndroid")
        }
        panne = ecranDePanne()
        val racine = FrameLayout(this)
        racine.addView(web)
        racine.addView(panne)
        racine.setOnApplyWindowInsetsListener { v, i ->
            if (Build.VERSION.SDK_INT >= 30) {
                val b = i.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                v.setPadding(b.left, b.top, b.right, b.bottom)
                WindowInsets.CONSUMED
            } else {
                @Suppress("DEPRECATION")
                v.setPadding(i.systemWindowInsetLeft, i.systemWindowInsetTop, i.systemWindowInsetRight, i.systemWindowInsetBottom)
                @Suppress("DEPRECATION")
                i.consumeSystemWindowInsets()
            }
        }
        setContentView(racine)
        if (Build.VERSION.SDK_INT >= 33)
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { reculer() }
        if (etat == null || web.restoreState(etat) == null) web.loadUrl(BuildConfig.ADRESSE)
    }

    override fun onSaveInstanceState(etat: Bundle) {
        super.onSaveInstanceState(etat)
        web.saveState(etat)
    }

    override fun onPause() {
        super.onPause()
        CookieManager.getInstance().flush()
    }

    override fun onDestroy() {
        (web.parent as? FrameLayout)?.removeView(web)
        web.destroy()
        super.onDestroy()
    }

    @Deprecated("Android 12 et avant")
    @SuppressLint("GestureBackNavigation")
    override fun onBackPressed() = reculer()

    /** Ferme d'abord une fenêtre ouverte dans la page, puis recule d'une page, puis quitte. */
    private fun reculer() {
        val fermer = "(()=>{const d=[...document.querySelectorAll('dialog[open]')].pop();" +
            "if(!d)return false;d.dispatchEvent(new Event('cancel',{cancelable:true}));return true})()"
        web.evaluateJavascript(fermer) { fait ->
            when {
                fait == "true" -> Unit
                web.canGoBack() && !enPanne -> web.goBack()
                else -> moveTaskToBack(true)
            }
        }
    }

    private fun ecranDePanne(): View {
        val marge = (24 * resources.displayMetrics.density).toInt()
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(marge, marge, marge, marge)
            setBackgroundColor(getColor(R.color.fond))
            visibility = View.GONE
            addView(TextView(context).apply {
                text = "Hors ligne"
                textSize = 28f
                gravity = Gravity.CENTER
            })
            addView(TextView(context).apply {
                text = "Vérifiez votre réseau, puis réessayez."
                textSize = 16f
                gravity = Gravity.CENTER
                setPadding(0, marge / 2, 0, marge)
            })
            addView(Button(context).apply {
                text = "Réessayer"
                isAllCaps = false
                setOnClickListener {
                    enPanne = false
                    web.reload()
                }
            }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, marge * 2))
        }
    }

    private inner class Navigation : WebViewClient() {
        /** Seule l'administration s'ouvre ici ; le reste part dans le navigateur. */
        override fun shouldOverrideUrlLoading(v: WebView, q: WebResourceRequest): Boolean {
            val ici = Uri.parse(BuildConfig.ADRESSE)
            if (q.url.scheme == "https" && q.url.host == ici.host) return false
            if (q.url.scheme == "https")
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, q.url))
                } catch (_: ActivityNotFoundException) {
                }
            return true
        }

        override fun onReceivedError(v: WebView, q: WebResourceRequest, e: WebResourceError) {
            if (!q.isForMainFrame) return
            enPanne = true
            panne.visibility = View.VISIBLE
        }

        override fun onPageFinished(v: WebView, url: String) {
            if (!enPanne) panne.visibility = View.GONE
        }
    }

    private inner class Fichiers : WebChromeClient() {
        override fun onShowFileChooser(v: WebView, retour: ValueCallback<Array<Uri>>, p: FileChooserParams): Boolean {
            attente?.onReceiveValue(null)
            attente = retour
            val types = p.acceptTypes.flatMap { it.split(',') }.map { it.trim() }.filter { '/' in it }
            val choix = Intent(Intent.ACTION_GET_CONTENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = types.singleOrNull() ?: "*/*"
                if (types.size > 1) putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
                putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
            }
            return try {
                @Suppress("DEPRECATION")
                startActivityForResult(choix, CHOIX)
                true
            } catch (_: ActivityNotFoundException) {
                attente = null
                false
            }
        }
    }

    @Deprecated("Suffit ici, sans dépendance")
    override fun onActivityResult(demande: Int, resultat: Int, d: Intent?) {
        if (demande != CHOIX) return
        val liste = d?.clipData?.let { c -> List(c.itemCount) { c.getItemAt(it).uri } } ?: listOfNotNull(d?.data)
        attente?.onReceiveValue(if (resultat == RESULT_OK && liste.isNotEmpty()) liste.toTypedArray() else null)
        attente = null
    }

    /** Reçoit un fichier de la page, par morceaux, et le range dans Téléchargements. */
    private inner class Pont {
        private var uri: Uri? = null
        private var flux: OutputStream? = null

        @JavascriptInterface
        @Synchronized
        fun debut(nom: String, mime: String): String = try {
            abandonner()
            val propre = nom.replace(Regex("[^\\p{L}\\p{N} ._-]"), "_").trimStart('.').take(120).ifEmpty { "fichier" }
            val u = contentResolver.insert(
                MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, propre)
                    put(MediaStore.Downloads.MIME_TYPE, mime.substringBefore(';'))
                    put(MediaStore.Downloads.IS_PENDING, 1)
                },
            )!!
            uri = u
            flux = contentResolver.openOutputStream(u)!!
            ""
        } catch (_: Exception) {
            abandonner()
            "Écriture impossible dans Téléchargements."
        }

        @JavascriptInterface
        @Synchronized
        fun morceau(base64: String): Boolean = try {
            flux!!.write(Base64.decode(base64, Base64.DEFAULT))
            true
        } catch (_: Exception) {
            abandonner()
            false
        }

        @JavascriptInterface
        @Synchronized
        fun fin(): Boolean = try {
            flux!!.close()
            contentResolver.update(uri!!, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
            flux = null
            uri = null
            true
        } catch (_: Exception) {
            abandonner()
            false
        }

        private fun abandonner() {
            runCatching { flux?.close() }
            uri?.let { runCatching { contentResolver.delete(it, null, null) } }
            flux = null
            uri = null
        }
    }

    private companion object {
        const val CHOIX = 1
    }
}
