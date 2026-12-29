plugins {
    id("com.android.application")
}

android {
    namespace = "app.screenbox.db"
    compileSdk = 37

    defaultConfig {
        applicationId = "app.screenbox.db"
        minSdk = 29
        targetSdk = 37
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "ADRESSE", "\"https://screenbox-db.vercel.app\"")
    }
    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

// L'APK de test va directement à la racine du projet Android.
val apk = layout.buildDirectory.file("outputs/apk/debug/app-debug.apk")
val cible = rootDir.resolve("ScreenBoxDB.apk")
tasks.matching { it.name == "assembleDebug" }.configureEach {
    doLast { apk.get().asFile.copyTo(cible, overwrite = true) }
}
