import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const tauriRoot = path.join(root, 'src-tauri');
const androidRoot = path.join(tauriRoot, 'gen/android/app/src/main');
const manifestPath = path.join(androidRoot, 'AndroidManifest.xml');
const stringsPath = path.join(androidRoot, 'res/values/strings.xml');
const javaPath = path.join(androidRoot, 'java/com/openjarvis/desktop');
const xmlPath = path.join(androidRoot, 'res/xml');

const manifest = await readFile(manifestPath, 'utf8');
const queries = `    <queries>
        <intent>
            <action android:name="android.intent.action.MAIN" />
            <category android:name="android.intent.category.LAUNCHER" />
        </intent>
    </queries>
`;
const service = `        <service
            android:name=".OpenJarvisAccessibilityService"
            android:permission="android.permission.BIND_ACCESSIBILITY_SERVICE"
            android:exported="true">
            <intent-filter>
                <action android:name="android.accessibilityservice.AccessibilityService" />
            </intent-filter>
            <meta-data
                android:name="android.accessibilityservice"
                android:resource="@xml/openjarvis_accessibility_service" />
        </service>
`;

let updatedManifest = manifest;
if (!updatedManifest.includes("<queries>")) {
  updatedManifest = updatedManifest.replace(
    /(<manifest\b[^>]*>)/,
    `$1\n${queries}`,
  );
}
if (!updatedManifest.includes("OpenJarvisAccessibilityService")) {
  updatedManifest = updatedManifest.replace(
    /<\/application>/,
    `${service}    </application>`,
  );
}
if (
  !updatedManifest.includes('android.intent.category.LAUNCHER')
  || !updatedManifest.includes('OpenJarvisAccessibilityService')
) {
  throw new Error('Could not add app visibility and accessibility declarations to AndroidManifest.xml');
}
await writeFile(manifestPath, updatedManifest);

let strings = await readFile(stringsPath, 'utf8');
if (!strings.includes('openjarvis_accessibility_description')) {
  const updatedStrings = strings.replace(
    /<\/resources>/,
    '    <string name="openjarvis_accessibility_description">OpenJarvis only reads or acts in apps you explicitly enable.</string>\n</resources>',
  );
  if (updatedStrings === strings) {
    throw new Error('Could not add the accessibility service description to strings.xml');
  }
  await writeFile(stringsPath, updatedStrings);
}

await mkdir(javaPath, { recursive: true });
await mkdir(xmlPath, { recursive: true });
await copyFile(
  path.join(tauriRoot, 'android/DeviceAppsPlugin.kt'),
  path.join(javaPath, 'DeviceAppsPlugin.kt'),
);
await copyFile(
  path.join(tauriRoot, 'android/OpenJarvisAccessibilityService.kt'),
  path.join(javaPath, 'OpenJarvisAccessibilityService.kt'),
);
await copyFile(
  path.join(tauriRoot, 'android/openjarvis_accessibility_service.xml'),
  path.join(xmlPath, 'openjarvis_accessibility_service.xml'),
);

console.log('Prepared the Android app selection and accessibility integration.');
