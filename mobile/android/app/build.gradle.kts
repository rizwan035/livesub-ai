plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val liveSubApiUrl = providers.gradleProperty("livesubApiUrl").orNull
val defaultApiUrl = liveSubApiUrl ?: "http://10.0.2.2:8000"

android {
    namespace = "com.livesub.ai"
    compileSdk = 35

    buildFeatures {
        buildConfig = true
    }

    defaultConfig {
        applicationId = "com.livesub.ai"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
        buildConfigField(
            "String",
            "DEFAULT_API_URL",
            "\"${defaultApiUrl.replace("\\", "\\\\").replace("\"", "\\\"")}\""
        )
        manifestPlaceholders["usesCleartextTraffic"] = "false"
    }

    buildTypes {
        getByName("debug") {
            manifestPlaceholders["usesCleartextTraffic"] = "true"
        }
        getByName("release") {
            manifestPlaceholders["usesCleartextTraffic"] = "false"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }

    kotlinOptions {
        jvmTarget = "11"
    }
}

val verifyReleaseApiUrl = tasks.register("verifyReleaseApiUrl") {
    doLast {
        if (liveSubApiUrl.isNullOrBlank() || !liveSubApiUrl.startsWith("https://")) {
            throw GradleException(
                "Set -PlivesubApiUrl=https://your-api-domain before building a release APK."
            )
        }
    }
}

tasks.configureEach {
    if (name == "preReleaseBuild") dependsOn(verifyReleaseApiUrl)
}
