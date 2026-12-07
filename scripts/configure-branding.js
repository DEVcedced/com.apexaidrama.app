"use strict";
const fs=require("node:fs");
const path=require("node:path");
const root=process.cwd(),android=path.join(root,"android","app","src","main");
const manifestPath=path.join(android,"AndroidManifest.xml");
const stylesPath=path.join(android,"res","values","styles.xml");
if(!fs.existsSync(manifestPath)||!fs.existsSync(stylesPath))throw new Error("Generated Android project is missing; run npx cap add android first.");
const write=(p,s)=>{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,s+"\n");};
const gold="#E8B94F";
const vector=`<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
<path android:fillColor="#180A2A" android:pathData="M0,0h108v108h-108z"/>
<path android:strokeColor="#B879FF" android:strokeWidth="1.2" android:fillColor="#00000000" android:pathData="M54,9a45,45 0,1 0,0 90a45,45 0,1 0,0 -90"/>
<path android:fillColor="#F6D477" android:pathData="M31,30l-4,-14 13,8 7,-15 7,13 8,-13 7,15 13,-8 -4,14z"/>
<path android:fillColor="#F1C45F" android:pathData="M54,26L19,88h14l21,-37 21,37h14z"/>
<path android:fillColor="#35134F" android:strokeColor="#FFF0B0" android:strokeWidth="1.4" android:pathData="M50,53l16,10 -16,10z"/>
</vector>`;
const iconDir=path.join(android,"res","mipmap-anydpi-v26");
write(path.join(iconDir,"ic_launcher_foreground.xml"),vector);
write(path.join(iconDir,"ic_launcher.xml"),`<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/apex_icon_background"/><foreground android:drawable="@mipmap/ic_launcher_foreground"/></adaptive-icon>`);
write(path.join(iconDir,"ic_launcher_round.xml"),`<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/apex_icon_background"/><foreground android:drawable="@mipmap/ic_launcher_foreground"/></adaptive-icon>`);
write(path.join(android,"res","values","apex_branding.xml"),`<resources><color name="apex_icon_background">#10071F</color><color name="apex_splash_background">#080311</color></resources>`);
write(path.join(android,"res","drawable","apex_splash_mark.xml"),vector);
let manifest=fs.readFileSync(manifestPath,"utf8");
const appTag=manifest.match(/<application\\b[^>]*>/);
if(!appTag)throw new Error("AndroidManifest.xml has no application element.");
let updatedAppTag=appTag[0];
const setAndroidAttribute=(tag,name,value)=>{
 const pattern=new RegExp('\\\\s+android:'+name+'="[^"]*"');
 if(pattern.test(tag))return tag.replace(pattern,' android:'+name+'="'+value+'"');
 return tag.replace(/>$/,' android:'+name+'="'+value+'">');
};
updatedAppTag=setAndroidAttribute(updatedAppTag,"icon","@mipmap/ic_launcher");
updatedAppTag=setAndroidAttribute(updatedAppTag,"roundIcon","@mipmap/ic_launcher_round");
manifest=manifest.replace(appTag[0],updatedAppTag);
fs.writeFileSync(manifestPath,manifest);
let styles=fs.readFileSync(stylesPath,"utf8");
if(!styles.includes("windowSplashScreenAnimatedIcon")){
 const launch=/<style\s+name="AppTheme\.NoActionBarLaunch"[^>]*>[\s\S]*?<\/style>/;
 const patch='<item name="windowSplashScreenBackground">@color/apex_splash_background</item><item name="windowSplashScreenAnimatedIcon">@drawable/apex_splash_mark</item><item name="windowSplashScreenIconBackgroundColor">@color/apex_icon_background</item><item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>';
 if(launch.test(styles))styles=styles.replace(launch,s=>s.replace("</style>",patch+"</style>"));
 else styles=styles.replace("</resources>",'<style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">'+patch+"</style></resources>");
 fs.writeFileSync(stylesPath,styles);
}
console.log("APEX launcher icon and Android 12+ splash theme configured.");
