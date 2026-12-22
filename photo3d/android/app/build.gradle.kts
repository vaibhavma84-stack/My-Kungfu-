plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.mykungfu.photo3d"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.mykungfu.photo3d"
        // Android 10: the first that can write to Downloads with no permission.
        minSdk = 29
        targetSdk = 34
        versionCode = (System.getenv("BUILD_NUMBER") ?: "1").toInt()
        versionName = System.getenv("BUILD_NAME") ?: "dev"
    }

    // A committed DEBUG key, as for the other two apps: every build must carry
    // the same signature or Android refuses to install it over the last one.
    // It is not a secret and must never publish anything to a store.
    signingConfigs {
        getByName("debug") {
            storeFile = file("../photo3d-debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.2")
}
