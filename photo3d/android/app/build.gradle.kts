plugins { id("com.android.application") }

android {
    namespace = "com.gasplanet.photo3d"
    compileSdk = 34
    defaultConfig {
        applicationId = "com.gasplanet.photo3d"
        minSdk = 29
        targetSdk = 32          // what Quest headsets expect of an installed app
        versionCode = (System.getenv("BUILD_NUMBER") ?: "1").toInt()
        versionName = System.getenv("BUILD_NAME") ?: "dev"
    }
    // A fixed DEBUG key with Android's published password, so a new build installs
    // over the old one. Not a secret, and never to be used for a store release.
    signingConfigs {
        getByName("debug") {
            storeFile = file("../photo3d-debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }
    // The page itself is ../../app; there is no second copy to fall out of step.
    sourceSets.getByName("main").assets.srcDir("../../app")
    androidResources { noCompress += listOf("onnx", "wasm") }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    lint { abortOnError = false }
}
