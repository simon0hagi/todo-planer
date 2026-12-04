// Oberfläche (Compose), Alarme, Teilen. Greift auf Daten nur über die Schnittstellen
// Repository/SyncControl aus :core zu; die Umsetzung wird in TodoApp verdrahtet.
plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

// Release-Signatur nur aus Umgebungsvariablen, nie aus Dateien im Repo (docs/OPERATIONS.md).
// Werte werden nie ausgegeben; Meldungen nennen nur Variablennamen und den Pfad der Schlüsseldatei.
val releaseSigningVariables =
    listOf("TODO_KEYSTORE_PATH", "TODO_KEYSTORE_PASSWORD", "TODO_KEY_ALIAS", "TODO_KEY_PASSWORD")
val releaseSigningEnv: Map<String, String?> =
    releaseSigningVariables.associateWith { name ->
        providers.environmentVariable(name).orNull?.takeIf { it.isNotBlank() }
    }
val releaseSigningProblem: String? = run {
    val missing = releaseSigningEnv.filterValues { it == null }.keys
    val keystore = releaseSigningEnv["TODO_KEYSTORE_PATH"]?.let(::File)
    when {
        missing.isNotEmpty() ->
            "Release-Build braucht die Signatur aus Umgebungsvariablen. Es fehlt: ${missing.joinToString()}. " +
                "Am einfachsten android\\release.ps1 ausführen (fragt die Passwörter verdeckt ab)."
        keystore == null || !keystore.isFile ->
            "Release-Build: Schlüsseldatei nicht gefunden: ${keystore?.absolutePath} (TODO_KEYSTORE_PATH)."
        else -> null
    }
}

android {
    namespace = "de.todoplaner.app"
    compileSdk = 37

    defaultConfig {
        applicationId = "de.todoplaner.app"
        minSdk = 26
        targetSdk = 36
        versionCode = 10800
        versionName = "1.8.0"
    }

    signingConfigs {
        // Nur wenn alle Variablen gesetzt sind und die Datei existiert; sonst bricht
        // checkReleaseSigning (unten) einen Release-Build ab. Debug und Tests brauchen nichts.
        if (releaseSigningProblem == null) {
            create("release") {
                storeFile = file(releaseSigningEnv.getValue("TODO_KEYSTORE_PATH")!!)
                storePassword = releaseSigningEnv.getValue("TODO_KEYSTORE_PASSWORD")
                keyAlias = releaseSigningEnv.getValue("TODO_KEY_ALIAS")
                keyPassword = releaseSigningEnv.getValue("TODO_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            // Keine Verkleinerung (OPERATIONS.md): keine Fehler durch entfernte Klassen bei Serialisierung und Room.
            isMinifyEnabled = false
            isShrinkResources = false
            signingConfig = signingConfigs.findByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        // VERSION_NAME/VERSION_CODE für „Version …“ in den Einstellungen (einzige Quelle: defaultConfig).
        buildConfig = true
    }

    // English base resources and German in values-de must have the same keys (AP31, W26).
    lint {
        error += setOf("MissingTranslation", "ExtraTranslation")
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
        // Robolectric (Alarme, Benachrichtigungen) braucht das zusammengeführte Manifest.
        unitTests.isIncludeAndroidResources = true
    }
}

// Bricht nur Release-Pakete ab (APK und Bundle), nicht `test` (testReleaseUnitTest braucht kein
// Paket), nicht assembleDebug und nicht die IDE-Synchronisierung.
val checkReleaseSigning by tasks.registering {
    group = "verification"
    description = "Prüft, dass die Release-Signatur aus den Umgebungsvariablen vollständig ist."
    val problem = releaseSigningProblem
    doLast {
        if (problem != null) throw GradleException(problem)
    }
}
tasks.configureEach {
    if (name == "packageRelease" || name == "packageReleaseBundle" || name == "signReleaseBundle") {
        dependsOn(checkReleaseSigning)
    }
}

dependencies {
    implementation(project(":data"))

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.navigation.compose)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.ui.tooling.preview)
    implementation(libs.compose.material3)
    implementation(libs.compose.material.icons.extended)
    implementation(libs.play.services.code.scanner)
    debugImplementation(libs.compose.ui.tooling)

    testImplementation(libs.junit4)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.robolectric)
}
