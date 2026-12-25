pluginManagement {
    repositories {
        // AGP vient de google(), Kotlin de mavenCentral() : pas besoin
        // du portail Gradle (une source de résolution en moins).
        google()
        mavenCentral()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "CosmosShield"
include(":app")
