package de.todoplaner.app.ui.settings

import android.content.Context
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning

/**
 * QR-Code über den Google Code Scanner lesen (Google Play-Dienste; braucht keine
 * Kamera-Berechtigung, die App sieht nur das Ergebnis). Der Inhalt wird nicht protokolliert.
 */
object QrScanner {
    fun scan(
        context: Context,
        onResult: (String?) -> Unit,
        onUnavailable: () -> Unit,
    ) {
        val options = GmsBarcodeScannerOptions.Builder()
            .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
            .build()
        runCatching {
            GmsBarcodeScanning.getClient(context, options)
                .startScan()
                .addOnSuccessListener { barcode -> onResult(barcode.rawValue) }
                .addOnCanceledListener { }
                .addOnFailureListener { onUnavailable() }
        }.onFailure { onUnavailable() }
    }
}
