// Run after "npx cap add android":  npm run admob
const fs=require("fs");
const cfg=JSON.parse(fs.readFileSync("www/admob-config.json","utf8"));
const man="android/app/src/main/AndroidManifest.xml",str="android/app/src/main/res/values/strings.xml";
if(!fs.existsSync(man)){console.error("Run 'npx cap add android' first.");process.exit(1)}
let m=fs.readFileSync(man,"utf8");
if(!m.includes("com.google.android.gms.ads.APPLICATION_ID")){
 m=m.replace("</application>",'    <meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="@string/admob_app_id"/>\n    </application>');
 fs.writeFileSync(man,m)}
let s=fs.readFileSync(str,"utf8");
s=s.replace(/\s*<string name="admob_app_id">.*?<\/string>/,"");
s=s.replace("</resources>",`    <string name="admob_app_id">${cfg.appId}</string>\n</resources>`);
fs.writeFileSync(str,s);console.log("AdMob app ID set:",cfg.appId);
