plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.cosmos.shield"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.cosmos.shield"
        minSdk = 26
        targetSdk = 34
        // Numéro de build GitHub Actions : chaque APK est une vraie mise à jour.
        versionCode = System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull() ?: 1
        versionName = "1.0"
    }

    signingConfigs {
        // Signature stable si un keystore est fourni (secret GitHub Actions
        // ANDROID_KEYSTORE_BASE64, voir le workflow). Sans lui, repli sur la
        // clé debug, qui change à chaque machine et force une réinstallation.
        create("release") {
            val ks = file("../keystore.p12")
            if (ks.exists()) {
                storeFile = ks
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS") ?: "cosmosshield"
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
                    ?: System.getenv("ANDROID_KEYSTORE_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = if (file("../keystore.p12").exists()) {
                signingConfigs.getByName("release")
            } else {
                signingConfigs.getByName("debug")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }

    lint {
        abortOnError = false
        checkReleaseBuilds = false
    }
}

// Aucune dépendance externe : tout repose sur l'API Android native.
dependencies { }
