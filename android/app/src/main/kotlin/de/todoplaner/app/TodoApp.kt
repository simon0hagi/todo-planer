package de.todoplaner.app

import android.app.Application

/** Hält die Abhängigkeiten der App: Datenbank und Abgleich aus `:data`, einmal je Prozess. */
class TodoApp : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = createContainer()
    }

    private fun createContainer(): AppContainer = DataAppContainer(this)
}
