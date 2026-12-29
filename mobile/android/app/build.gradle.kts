import groovy.json.JsonSlurper

plugins {
    id("com.android.application")
}

val frontend = rootDir.resolve("../../frontend")
val appVersion = (JsonSlurper().parse(frontend.resolve("package.json")) as Map<*, *>)["version"] as String

/** The built interface becomes part of the app, so that it opens without a connection. */
abstract class CopyInterface : DefaultTask() {
    @get:InputDirectory
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val built: DirectoryProperty

    @get:OutputDirectory
    abstract val assets: DirectoryProperty

    @get:Inject
    abstract val files: FileSystemOperations

    @TaskAction
    fun copy() {
        files.sync {
            from(built) {
                // The app itself is what the service worker is for in a browser.
                exclude("sw.js", "workbox-*.js", "share-target.js", "**/*.map")
            }
            into(assets.dir("public"))
        }
        // The server sends these rules with its pages, but this page comes from the app. Maps
        // come from the server that its owner has chosen, so the rules for pictures are missing.
        // Very old versions of the WebView would need the bridge as a script in the page, but
        // they cannot show the interface anyway.
        val page = assets.file("public/index.html").get().asFile
        val rules = "script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; " +
            "object-src 'none'; frame-src 'none'; base-uri 'self'; form-action 'self'"
        val text = page.readText()
        check("<head>" in text) { "The page of the interface has no head." }
        page.writeText(
            text.replaceFirst("<head>", "<head>\n    <meta http-equiv=\"Content-Security-Policy\" content=\"$rules\" />"),
        )
    }
}

val copyInterface = tasks.register<CopyInterface>("copyInterface") {
    built = frontend.resolve("dist")
}

android {
    // Java on a computer drops headers with `Sec-`, Android sends them.
    testOptions { unitTests.all { it.systemProperty("sun.net.http.allowRestrictedHeaders", "true") } }

    sourceSets["main"].jniLibs.srcDir(layout.buildDirectory.dir("renderer").get().asFile)
    namespace = "io.github.jome92.arciva"
    compileSdk = 37

    defaultConfig {
        applicationId = "io.github.jome92.arciva"
        minSdk = 26
        targetSdk = 37
        versionName = appVersion
        versionCode = appVersion.split(".").map(String::toInt).let { (major, minor, patch) ->
            major * 1_000_000 + minor * 1_000 + patch
        }
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    androidResources {
        // Without this, files whose names start with an underscore would be left out.
        ignoreAssetsPattern = "!.svn:!.git:!.ds_store:!*.scc:.*:!CVS:!thumbs.db:!picasa.ini:!*~"
    }
    // Without a key, the app for a release stays unsigned, and no device installs it.
    val keystore = providers.environmentVariable("ARCIVA_KEYSTORE").orNull
    if (keystore != null) {
        val password = providers.environmentVariable("ARCIVA_KEYSTORE_PASSWORD").get()
        signingConfigs.create("release") {
            storeFile = file(keystore)
            storePassword = password
            keyAlias = "arciva"
            keyPassword = password
        }
        buildTypes.getByName("release") { signingConfig = signingConfigs.getByName("release") }
    }
    // A separate installation whose manifest removes network access, including permissions
    // requested by libraries. Keep the release key when one was supplied.
    buildTypes.create("localOnly") {
        initWith(buildTypes.getByName("release"))
        applicationIdSuffix = ".local"
        matchingFallbacks += "release"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }
    lint {
        warningsAsErrors = false
        abortOnError = true
    }
}

androidComponents {
    onVariants { variant ->
        variant.sources.assets?.addGeneratedSourceDirectory(copyInterface, CopyInterface::assets)
    }
}

dependencies {
    implementation("com.capacitorjs:core:9.2.1")
    implementation("androidx.activity:activity:1.13.0")
    implementation("androidx.appcompat:appcompat:1.8.0")
    implementation("androidx.core:core-ktx:1.20.0")
    // The same version that Capacitor brings.
    implementation("androidx.webkit:webkit:1.17.1")
    implementation("androidx.work:work-runtime:2.12.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("com.squareup.okhttp3:mockwebserver:5.5.1")
    // The one of Android is empty outside of a device.
    testImplementation("org.json:json:20261213")
    androidTestImplementation("androidx.exifinterface:exifinterface:1.4.2")
    androidTestImplementation("androidx.test:runner:1.7.0")
    androidTestImplementation("androidx.test.ext:junit:1.3.0")
    androidTestImplementation("com.squareup.okhttp3:mockwebserver:5.5.1")
}
