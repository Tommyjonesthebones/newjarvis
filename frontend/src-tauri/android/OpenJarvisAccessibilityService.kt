package com.openjarvis.desktop

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.os.Bundle
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONArray
import org.json.JSONObject

private const val DEVICE_APPS_PREFS = "openjarvis-device-apps"
private const val ACCESS_PACKAGES = "access-packages"
private const val MAX_ELEMENTS = 100
private const val MAX_NODES = 500
private const val MAX_TEXT_LENGTH = 500
private const val MAX_SCREEN_CHARS = 12_000

class OpenJarvisAccessibilityService : AccessibilityService() {
    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
        refreshPackageFilter()
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val packageName = event?.packageName?.toString() ?: return
        activePackage = packageName.takeIf { it in accessiblePackages() }
    }

    override fun onInterrupt() = Unit

    override fun onDestroy() {
        if (instance === this) {
            instance = null
            activePackage = null
        }
        super.onDestroy()
    }

    private fun refreshFilter() {
        serviceInfo = serviceInfo.apply {
            packageNames = accessiblePackages()
                .ifEmpty { setOf("__openjarvis_no_app_selected__") }
                .toTypedArray()
            eventTypes =
                AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED or
                AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED
        }
        if (activePackage !in accessiblePackages()) activePackage = null
    }

    private fun accessiblePackages(): Set<String> =
        getSharedPreferences(DEVICE_APPS_PREFS, MODE_PRIVATE)
            .getStringSet(ACCESS_PACKAGES, emptySet())
            .orEmpty()
            .toSet()

    private fun checkedRoot(packageName: String): AccessibilityNodeInfo {
        check(packageName in accessiblePackages()) {
            "Accessibility access is not enabled for this app"
        }
        check(activePackage == packageName) {
            "Open the selected app first"
        }
        val root = rootInActiveWindow ?: error("No active app screen is available")
        if (root.packageName?.toString() != packageName) {
            root.recycle()
            error("The active screen is not the selected app")
        }
        return root
    }

    private data class ActionableNode(
        val node: AccessibilityNodeInfo,
        val label: String,
    )

    private data class NodeCollection(
        val actionable: List<ActionableNode>,
        val owned: List<AccessibilityNodeInfo>,
        val visibleText: List<String>,
    )

    private fun actionableNodes(root: AccessibilityNodeInfo): NodeCollection {
        val result = mutableListOf<ActionableNode>()
        val owned = mutableListOf<AccessibilityNodeInfo>()
        val visibleText = mutableListOf<String>()
        var screenChars = 0
        var visitedNodes = 0
        fun visit(node: AccessibilityNodeInfo, depth: Int) {
            if (depth > 20 || visitedNodes >= MAX_NODES) return
            visitedNodes++
            if (node.isVisibleToUser) {
                if (!node.isPassword && visibleText.size < MAX_ELEMENTS) {
                    val text = (node.text?.toString() ?: node.contentDescription?.toString())
                        .orEmpty()
                        .take(MAX_TEXT_LENGTH)
                    if (text.isNotBlank() && screenChars + text.length <= MAX_SCREEN_CHARS) {
                        visibleText += text
                        screenChars += text.length
                    }
                }
                val editable = node.isEditable && !node.isPassword
                if (result.size < MAX_ELEMENTS && (node.isClickable || editable)) {
                    val label = if (node.isPassword) {
                        "[password field]"
                    } else {
                        (node.text?.toString() ?: node.contentDescription?.toString())
                            .orEmpty()
                            .take(MAX_TEXT_LENGTH)
                    }
                    result += ActionableNode(node, label)
                }
            }
            for (index in 0 until node.childCount) {
                if (visitedNodes >= MAX_NODES) break
                val child = node.getChild(index) ?: continue
                owned += child
                visit(child, depth + 1)
            }
        }
        visit(root, 0)
        return NodeCollection(result, owned, visibleText.distinct())
    }

    private fun screen(packageName: String): JSONObject {
        val root = checkedRoot(packageName)
        try {
            val nodes = actionableNodes(root)
            try {
                val elements = JSONArray()
                val visibleText = JSONArray()
                nodes.actionable.forEachIndexed { index, item ->
                    elements.put(
                        JSONObject()
                            .put("index", index)
                            .put("label", item.label)
                            .put("clickable", item.node.isClickable)
                            .put("editable", item.node.isEditable && !item.node.isPassword),
                    )
                }
                nodes.visibleText.forEach(visibleText::put)
                return JSONObject()
                    .put("packageName", packageName)
                    .put("visibleText", visibleText)
                    .put("elements", elements)
            } finally {
                nodes.owned.forEach { it.recycle() }
            }
        } finally {
            root.recycle()
        }
    }

    private fun act(
        packageName: String,
        action: String,
        elementIndex: Int,
        elementLabel: String,
        text: String,
    ) {
        if (action == "back") {
            checkedRoot(packageName).recycle()
            check(performGlobalAction(GLOBAL_ACTION_BACK)) { "Android did not perform Back" }
            return
        }
        val root = checkedRoot(packageName)
        try {
            val nodes = actionableNodes(root)
            try {
                val target = nodes.actionable.getOrNull(elementIndex)?.node
                    ?: error("The requested screen element is no longer available")
                check(nodes.actionable[elementIndex].label == elementLabel) {
                    "The app screen changed; read it again before acting"
                }
                val success = when (action) {
                    "click" -> {
                        check(target.isClickable) { "The selected element is not clickable" }
                        target.performAction(AccessibilityNodeInfo.ACTION_CLICK)
                    }
                    "type" -> {
                        check(target.isEditable && !target.isPassword) {
                            "Text entry is only allowed in non-password fields"
                        }
                        val args = Bundle().apply {
                            putCharSequence(
                                AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,
                                text.take(2_000),
                            )
                        }
                        target.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
                    }
                    else -> error("Unsupported app action")
                }
                check(success) { "Android rejected the requested app action" }
            } finally {
                nodes.owned.forEach { it.recycle() }
            }
        } finally {
            root.recycle()
        }
    }

    companion object {
        @Volatile
        private var instance: OpenJarvisAccessibilityService? = null

        @Volatile
        private var activePackage: String? = null

        private fun accessiblePackages(): Set<String> =
            instance?.accessiblePackages().orEmpty()

        fun refreshPackageFilter() {
            instance?.refreshFilter()
        }

        fun readScreen(packageName: String): JSONObject =
            instance?.screen(packageName) ?: error("Enable OpenJarvis accessibility in Android Settings")

        fun performAction(
            packageName: String,
            action: String,
            elementIndex: Int,
            elementLabel: String,
            text: String,
        ) {
            val service = instance
                ?: error("Enable OpenJarvis accessibility in Android Settings")
            service.act(packageName, action, elementIndex, elementLabel, text)
        }
    }
}
