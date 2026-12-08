'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const res = path.join(root, 'android', 'app', 'src', 'main', 'res');
const values = path.join(res, 'values');
const stylesPath = path.join(values, 'styles.xml');

for (const directory of ['drawable', 'mipmap-anydpi', 'mipmap-anydpi-v26']) {
  fs.mkdirSync(path.join(res, directory), { recursive: true });
}
fs.mkdirSync(values, { recursive: true });

const vector = (width, height, paths) =>
  '<?xml version="1.0" encoding="utf-8"?>\n' +
  '<vector xmlns:android="http://schemas.android.com/apk/res/android" ' +
  'android:width="' + width + 'dp" android:height="' + height +
  'dp" android:viewportWidth="108" android:viewportHeight="108">' +
  paths + '</vector>';

const background =
  '<path android:fillColor="#090512" android:pathData="M0,0h108v108h-108z"/>' +
  '<path android:fillColor="#32105C" android:pathData="M0,0h108v108h-108z"/>';

const emblem =
  '<path android:fillColor="#F7D77C" android:pathData="M54,19 L80,83 L67,83 L54,50 L41,83 L28,83 Z"/>' +
  '<path android:fillColor="#6D28D9" android:pathData="M54,48 L66,59 L54,70 L42,59 Z"/>' +
  '<path android:fillColor="#FFF1B8" android:pathData="M54,53 L61,59 L54,65 L47,59 Z"/>' +
  '<path android:fillColor="#E9B949" android:pathData="M30,29 L34,18 L42,25 L54,13 L66,25 L74,18 L78,29 L72,35 L36,35 Z"/>';

fs.writeFileSync(path.join(res, 'drawable', 'apex_launcher_foreground.xml'), vector(108, 108, emblem));
fs.writeFileSync(path.join(res, 'drawable', 'apex_launcher.xml'), vector(108, 108, background + emblem));
fs.writeFileSync(path.join(res, 'drawable', 'apex_splash_mark.xml'), vector(180, 180, emblem));

fs.writeFileSync(
  path.join(res, 'drawable', 'apex_splash.xml'),
  '<?xml version="1.0" encoding="utf-8"?>\n' +
  '<layer-list xmlns:android="http://schemas.android.com/apk/res/android">' +
  '<item android:drawable="@color/apex_splash_background"/>' +
  '<item android:drawable="@drawable/apex_splash_mark" android:gravity="center"/>' +
  '</layer-list>'
);

for (const name of ['ic_launcher', 'ic_launcher_round']) {
  fs.writeFileSync(path.join(res, 'mipmap-anydpi', name + '.xml'), vector(108, 108, background + emblem));
  fs.writeFileSync(
    path.join(res, 'mipmap-anydpi-v26', name + '.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\n' +
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">' +
    '<background android:drawable="@color/apex_splash_background"/>' +
    '<foreground android:drawable="@drawable/apex_launcher_foreground"/>' +
    '</adaptive-icon>'
  );
}

const colorsPath = path.join(values, 'colors.xml');
let colors = fs.existsSync(colorsPath) ? fs.readFileSync(colorsPath, 'utf8') : '<resources>\n</resources>';
const colorValues = {
  apex_splash_background: '#090512',
  colorPrimary: '#32105C',
  colorPrimaryDark: '#090512',
  colorAccent: '#E9B949'
};

for (const [name, value] of Object.entries(colorValues)) {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp('<color\\s+name="' + escapedName + '"[^>]*>[^<]*</color>');
  const entry = '<color name="' + name + '">' + value + '</color>';
  if (pattern.test(colors)) {
    colors = colors.replace(pattern, entry);
  } else {
    colors = colors.replace('</resources>', '  ' + entry + '\\n</resources>');
  }
}
fs.writeFileSync(colorsPath, colors);

if (!fs.existsSync(stylesPath)) {
  throw new Error('Android styles.xml was not generated; refusing to create an APK without applying the APEX launch theme.');
}

let styles = fs.readFileSync(stylesPath, 'utf8');
const themeItems = {
  'android:windowBackground': '@drawable/apex_splash',
  'android:windowSplashScreenBackground': '#090512',
  'android:windowSplashScreenAnimatedIcon': '@drawable/apex_splash_mark'
};

let updatedThemeCount = 0;
styles = styles.replace(/(<style\\b[^>]*\\bname="AppTheme[^"]*"[^>]*>)([\\s\\S]*?)(<\\/style>)/g,
  (whole, open, body, close) => {
    updatedThemeCount += 1;
    for (const [name, value] of Object.entries(themeItems)) {
      const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const itemPattern = new RegExp('<item\\s+name="' + escapedName + '"[^>]*>[^<]*</item>');
      const item = '<item name="' + name + '">' + value + '</item>';
      body = itemPattern.test(body) ? body.replace(itemPattern, item) : body + item;
    }
    return open + body + close;
  }
);

if (updatedThemeCount === 0) {
  throw new Error('No AppTheme style found in Android styles.xml; refusing to leave the launch theme unconfigured.');
}

fs.writeFileSync(stylesPath, styles);
console.log('APEX launcher icons and Android 12+ splash theme configured.');
