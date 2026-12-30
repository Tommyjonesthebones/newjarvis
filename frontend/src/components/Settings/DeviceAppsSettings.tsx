import { useCallback, useEffect, useState } from 'react';
import {
  getSelectedApps,
  isAccessibilityEnabled,
  listInstalledApps,
  openAccessibilitySettings,
  setAccessiblePackages,
  setLaunchPackages,
  type DeviceApp,
} from '../../lib/device-apps';

export function DeviceAppsSettings() {
  const [apps, setApps] = useState<DeviceApp[]>([]);
  const [launchPackages, setLaunchPackageState] = useState<Set<string>>(new Set());
  const [accessPackages, setAccessPackageState] = useState<Set<string>>(new Set());
  const [accessibilityEnabled, setAccessibilityEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setError('');
    try {
      const [installed, selected, enabled] = await Promise.all([
        listInstalledApps(),
        getSelectedApps(),
        isAccessibilityEnabled(),
      ]);
      setApps(installed);
      setLaunchPackageState(new Set(selected.map((app) => app.packageName)));
      setAccessPackageState(new Set(
        selected.filter((app) => app.accessibilityEnabled).map((app) => app.packageName),
      ));
      setAccessibilityEnabled(enabled);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refresh]);

  const setLaunchAccess = async (packageName: string, enabled: boolean) => {
    const next = new Set(launchPackages);
    if (enabled) next.add(packageName);
    else next.delete(packageName);
    const nextAccess = new Set([...accessPackages].filter((name) => next.has(name)));
    setLaunchPackageState(next);
    setAccessPackageState(nextAccess);
    try {
      await setLaunchPackages([...next]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      void refresh();
    }
  };

  const setUiAccess = async (packageName: string, enabled: boolean) => {
    const nextLaunch = new Set(launchPackages);
    const nextAccess = new Set(accessPackages);
    if (enabled) {
      nextLaunch.add(packageName);
      nextAccess.add(packageName);
    } else {
      nextAccess.delete(packageName);
    }
    setLaunchPackageState(nextLaunch);
    setAccessPackageState(nextAccess);
    try {
      await setLaunchPackages([...nextLaunch]);
      await setAccessiblePackages([...nextAccess]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      void refresh();
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
        Choose which installed apps OpenJarvis may open. The separate UI access option is off by default.
        When enabled, visible screen text can be sent to your configured OpenJarvis server after you confirm each request.
      </p>
      {error && (
        <p role="alert" className="text-xs" style={{ color: 'var(--color-error)' }}>
          {error}
        </p>
      )}
      <div className="flex items-center justify-between gap-3 rounded-lg px-3 py-2"
        style={{ background: 'var(--color-bg-secondary)' }}>
        <div>
          <div className="text-sm" style={{ color: 'var(--color-text)' }}>Android Accessibility service</div>
          <div className="text-xs" style={{ color: 'var(--color-text-tertiary)' }}>
            {accessibilityEnabled ? 'Enabled in Android Settings' : 'Not enabled'}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            void openAccessibilitySettings().catch((reason) => {
              setError(reason instanceof Error ? reason.message : String(reason));
            });
          }}
          className="text-xs px-3 py-2 rounded-lg cursor-pointer"
          style={{ color: 'var(--color-text)', border: '1px solid var(--color-border)' }}
        >
          Open Android Settings
        </button>
      </div>
      {loading ? (
        <p className="text-xs" style={{ color: 'var(--color-text-tertiary)' }}>Loading installed apps…</p>
      ) : apps.length === 0 ? (
        <p className="text-xs" style={{ color: 'var(--color-text-tertiary)' }}>No launchable apps were found.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {apps.map((app) => {
            const launchEnabled = launchPackages.has(app.packageName);
            const uiEnabled = accessPackages.has(app.packageName);
            return (
              <div
                key={app.packageName}
                className="flex flex-col gap-2 rounded-lg px-3 py-2"
                style={{ background: 'var(--color-bg-secondary)' }}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm" style={{ color: 'var(--color-text)' }}>{app.label}</div>
                    <div className="truncate text-[10px]" style={{ color: 'var(--color-text-tertiary)' }}>{app.packageName}</div>
                  </div>
                  <label className="flex shrink-0 items-center gap-2 text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                    <input
                      type="checkbox"
                      checked={launchEnabled}
                      onChange={(event) => void setLaunchAccess(app.packageName, event.target.checked)}
                    />
                    Allow launch
                  </label>
                </div>
                <label className="flex items-start gap-2 text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  <input
                    type="checkbox"
                    checked={uiEnabled}
                    onChange={(event) => void setUiAccess(app.packageName, event.target.checked)}
                  />
                  <span>
                    Allow AI screen access and interaction
                    {!accessibilityEnabled && uiEnabled && (
                      <span className="block mt-1" style={{ color: 'var(--color-text-tertiary)' }}>
                        Also enable the service in Android Settings above.
                      </span>
                    )}
                  </span>
                </label>
              </div>
            );
          })}
        </div>
      )}
      <p className="text-[11px] leading-relaxed" style={{ color: 'var(--color-text-tertiary)' }}>
        OpenJarvis filters accessibility events to apps with UI access enabled. Android requires you to enable the service
        yourself. Every AI-requested launch, screen read, or UI action asks for confirmation.
      </p>
    </div>
  );
}
