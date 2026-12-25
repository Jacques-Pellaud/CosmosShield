plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.cosmos.shield"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.cosmos.shield"
        minSdk = 26
        targetSdk = 36
        // Numéro de build GitHub Actions : chaque APK est une vraie mise à jour.
        versionCode = System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull() ?: 1
        versionName = "1.2.0"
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
            // Phase 1 : R8 + shrink resources (règles de garde dans
            // proguard-rules.pro pour le pont JS et le manifeste).
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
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

dependencies {
    // Phase 3 : ComponentActivity (Activity Result API, OnBackPressedDispatcher).
    // Seule dépendance, le reste repose sur l'API Android native.
    implementation("androidx.activity:activity:1.10.1")
}
