package de.todoplaner.app

import android.app.Application

/** Hält die Abhängigkeiten der App. AP6 tauscht hier nur [createContainer] aus. */
class TodoApp : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = createContainer()
    }

    private fun createContainer(): AppContainer = InMemoryAppContainer(this)
}
