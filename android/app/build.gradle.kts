plugins {
    id("com.android.application")
}

// Адрес сайта, который открывает приложение.
// Переопределить: gradle assembleDebug -PgdzStartUrl=https://ваш-домен/
val gdzStartUrl = (project.findProperty("gdzStartUrl") as String?) ?: "https://ai-by74jj-preview.freebuff.site/"

android {
    namespace = "ru.gdzai.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "ru.gdzai.app"
        minSdk = 24
        targetSdk = 35
        versionCode = 2
        versionName = "1.1.0"
        buildConfigField("String", "START_URL", "\"$gdzStartUrl\"")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

}
