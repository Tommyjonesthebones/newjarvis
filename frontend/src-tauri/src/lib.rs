#[cfg(target_os = "android")]
mod android;

#[cfg(target_os = "android")]
pub use android::run;

#[cfg(not(target_os = "android"))]
mod desktop;

#[cfg(not(target_os = "android"))]
pub use desktop::run;
