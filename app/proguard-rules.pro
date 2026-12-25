# Cosmos Shield — règles R8 (phase 1)
# Pont JavaScript : les méthodes @JavascriptInterface sont appelées par
# nom depuis la WebView, elles ne doivent ni être renommées ni supprimées.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.cosmos.shield.NativeBridge { *; }
# Classes référencées par le manifeste (activité, service, receivers,
# provider) : R8 les garde normalement via les règles AAPT, ceinture
# et bretelles car elles sont instanciées par le système.
-keep class com.cosmos.shield.MainActivity { *; }
-keep class com.cosmos.shield.ShieldService { *; }
-keep class com.cosmos.shield.ReminderReceiver { *; }
-keep class com.cosmos.shield.BootReceiver { *; }
-keep class com.cosmos.shield.CoverFileProvider { *; }
