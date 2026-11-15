pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode = RepositoriesMode.FAIL_ON_PROJECT_REPOS
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "todo-planer"

// core: reine Kotlin-Logik ohne Android (AP5)
// data: Room, Abgleich, Schlüsselablage (AP6)
// app:  Compose-Oberfläche, Alarme, Teilen (AP7 ff.)
include(":core", ":data", ":app")
