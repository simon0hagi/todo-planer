import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// Reine Kotlin-Logik: keine Android-Abhängigkeit, keine Uhr, kein Netz (docs/LOGIC.md).
plugins {
    alias(libs.plugins.kotlin.jvm)
    alias(libs.plugins.kotlin.serialization)
}

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}

kotlin {
    compilerOptions {
        jvmTarget = JvmTarget.JVM_17
    }
}

dependencies {
    // api: Die Typen tauchen in den öffentlichen Schnittstellen auf (Template.content, StateFlow).
    api(libs.kotlinx.serialization.json)
    api(libs.kotlinx.coroutines.core)

    testImplementation(kotlin("test"))
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

val specDir = rootProject.layout.projectDirectory.dir("../spec")

tasks.test {
    useJUnitPlatform()
    // Gemeinsame Testfälle liegen außerhalb des Android-Projekts.
    systemProperty("specDir", specDir.asFile.absolutePath)
    inputs.dir(specDir)
}
