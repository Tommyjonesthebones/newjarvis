use tauri::{
    plugin::{Builder, PluginHandle, TauriPlugin},
    Manager, Runtime,
};

struct DeviceAppsPlugin<R: Runtime>(PluginHandle<R>);

fn device_apps_plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("device-apps")
        .setup(|app, api| {
            let handle =
                api.register_android_plugin("com.openjarvis.desktop", "DeviceAppsPlugin")?;
            app.manage(DeviceAppsPlugin(handle));
            Ok(())
        })
        .build()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(device_apps_plugin())
        .run(tauri::generate_context!())
        .expect("error while building OpenJarvis Android");
}
