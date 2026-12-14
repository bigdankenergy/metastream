import org.gradle.api.Project

/** OAuth/app credentials from environment variables; empty means the app shows "no client ID". */
fun Project.credential(name: String): String =
    System.getenv(name).orEmpty().trim().replace("\"", "")
