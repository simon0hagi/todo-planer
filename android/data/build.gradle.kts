// Lokale Datenbank, Abgleich, Schlüsselablage (AP6). Kennt keine Oberfläche.
plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.ksp)
}

android {
    namespace = "de.todoplaner.data"
    compileSdk = 37

    defaultConfig {
        minSdk = 26
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    testOptions {
        unitTests {
            // Robolectric braucht das zusammengeführte Manifest (WorkManager, Berechtigungen).
            isIncludeAndroidResources = true
            all { test ->
                // Der Testserver (server/dev/server.js) liegt außerhalb des Android-Projekts.
                val serverDir = rootProject.layout.projectDirectory.dir("../server")
                test.systemProperty("serverDir", serverDir.asFile.absolutePath)
                test.inputs.dir(serverDir.dir("src"))
                test.inputs.dir(serverDir.dir("dev"))
                test.maxHeapSize = "1g"
            }
        }
    }
}

ksp {
    arg("room.schemaLocation", "$projectDir/schemas")
}

dependencies {
    api(project(":core"))

    implementation(libs.room.runtime)
    ksp(libs.room.compiler)
    implementation(libs.androidx.work.runtime)
    implementation(libs.androidx.lifecycle.process)

    testImplementation(libs.junit4)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.robolectric)
    testImplementation(libs.androidx.work.testing)
}
