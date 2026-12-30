package com.openjarvis.desktop

import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Settings
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

private const val DEVICE_APPS_PREFS = "openjarvis-device-apps"
private const val LAUNCH_PACKAGES = "launch-packages"
private const val ACCESS_PACKAGES = "access-packages"

@InvokeArg
class PackageListArgs {
    var packages: Array<String> = emptyArray()
}

@InvokeArg
class PackageArgs {
    var packageName: String? = null
}

@InvokeArg
class AppActionArgs {
    var packageName: String? = null
    var action: String? = null
    var elementIndex: Int = -1
    var elementLabel: String? = null
    var text: String? = null
}

@TauriPlugin
class DeviceAppsPlugin(private val activity: Activity) : Plugin(activity) {
    private val preferences =
        activity.getSharedPreferences(DEVICE_APPS_PREFS, Context.MODE_PRIVATE)

    @Command
    fun listApps(invoke: Invoke) {
        val result = JSArray()
        for ((packageName, label) in launchableApps()) {
            result.put(
                JSObject().apply {
                    put("packageName", packageName)
                    put("label", label)
                },
            )
        }
        invoke.resolve(JSObject().put("apps", result))
    }

    @Command
    fun getSelectedApps(invoke: Invoke) {
        val accessible = accessiblePackages()
        val result = JSArray()
        for ((packageName, label) in launchableApps()) {
            if (packageName in launchPackages()) {
                result.put(
                    JSObject().apply {
                        put("packageName", packageName)
                        put("label", label)
                        put("accessibilityEnabled", packageName in accessible)
                    },
                )
            }
        }
        invoke.resolve(JSObject().put("apps", result))
    }

    @Command
    fun setLaunchPackages(invoke: Invoke) {
        val args = invoke.parseArgs(PackageListArgs::class.java)
        val installed = launchableApps().keys
        if (args.packages.any { it !in installed }) {
            invoke.reject("Only installed launchable apps can be selected")
            return
        }
        val selected = args.packages.toSet()
        val accessible = accessiblePackages().intersect(selected)
        preferences.edit()
            .putStringSet(LAUNCH_PACKAGES, selected)
            .putStringSet(ACCESS_PACKAGES, accessible)
            .apply()
        OpenJarvisAccessibilityService.refreshPackageFilter()
        invoke.resolve()
    }

    @Command
    fun setAccessiblePackages(invoke: Invoke) {
        val args = invoke.parseArgs(PackageListArgs::class.java)
        val selected = launchPackages()
        if (args.packages.any { it !in selected }) {
            invoke.reject("Accessibility access can only be enabled for selected apps")
            return
        }
        preferences.edit().putStringSet(ACCESS_PACKAGES, args.packages.toSet()).apply()
        OpenJarvisAccessibilityService.refreshPackageFilter()
        invoke.resolve()
    }

    @Command
    fun launchApp(invoke: Invoke) {
        val packageName = invoke.parseArgs(PackageArgs::class.java).packageName
        if (packageName.isNullOrBlank() || packageName !in launchPackages()) {
            invoke.reject("This app is not enabled for launching in OpenJarvis settings")
            return
        }
        val intent = activity.packageManager.getLaunchIntentForPackage(packageName)
        if (intent == null) {
            invoke.reject("The selected app is no longer installed")
            return
        }
        activity.startActivity(intent)
        invoke.resolve()
    }

    @Command
    fun isAccessibilityEnabled(invoke: Invoke) {
        val component = ComponentName(activity, OpenJarvisAccessibilityService::class.java)
            .flattenToString()
        val enabledServices = Settings.Secure.getString(
            activity.contentResolver,
            Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES,
        ).orEmpty()
        val enabled = Settings.Secure.getInt(
            activity.contentResolver,
            Settings.Secure.ACCESSIBILITY_ENABLED,
            0,
        ) == 1 && enabledServices.split(':').any { it.equals(component, ignoreCase = true) }
        invoke.resolve(JSObject().apply { put("enabled", enabled) })
    }

    @Command
    fun openAccessibilitySettings(invoke: Invoke) {
        activity.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        invoke.resolve()
    }

    @Command
    fun readAppScreen(invoke: Invoke) {
        val packageName = invoke.parseArgs(PackageArgs::class.java).packageName
        if (packageName.isNullOrBlank() || packageName !in accessiblePackages()) {
            invoke.reject("Accessibility access is not enabled for this app")
            return
        }
        try {
            invoke.resolve(
                JSObject.fromJSONObject(OpenJarvisAccessibilityService.readScreen(packageName)),
            )
        } catch (error: Exception) {
            invoke.reject(error.message ?: "Could not read the selected app screen")
        }
    }

    @Command
    fun performAppAction(invoke: Invoke) {
        val args = invoke.parseArgs(AppActionArgs::class.java)
        val packageName = args.packageName
        if (packageName.isNullOrBlank() || packageName !in accessiblePackages()) {
            invoke.reject("Accessibility access is not enabled for this app")
            return
        }
        try {
            OpenJarvisAccessibilityService.performAction(
                packageName,
                args.action.orEmpty(),
                args.elementIndex,
                args.elementLabel.orEmpty(),
                args.text.orEmpty(),
            )
            invoke.resolve()
        } catch (error: Exception) {
            invoke.reject(error.message ?: "The selected app action failed")
        }
    }

    private fun launchableApps(): Map<String, String> {
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        @Suppress("DEPRECATION")
        val resolved = activity.packageManager.queryIntentActivities(
            intent,
            PackageManager.MATCH_DEFAULT_ONLY,
        )
        return resolved
            .mapNotNull { item ->
                val info = item.activityInfo ?: return@mapNotNull null
                if (info.packageName == activity.packageName) return@mapNotNull null
                info.packageName to info.loadLabel(activity.packageManager).toString()
            }
            .distinctBy { it.first }
            .sortedBy { it.second.lowercase() }
            .toMap()
    }

    private fun launchPackages(): Set<String> =
        preferences.getStringSet(LAUNCH_PACKAGES, emptySet()).orEmpty().toSet()

    private fun accessiblePackages(): Set<String> =
        preferences.getStringSet(ACCESS_PACKAGES, emptySet()).orEmpty().toSet()
}
