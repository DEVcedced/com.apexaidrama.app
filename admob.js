// AdMob (banner + interstitial + rewarded). Runs only inside the Android app.
(async()=>{
 const AdMob=window.Capacitor&&Capacitor.isNativePlatform&&Capacitor.isNativePlatform()&&Capacitor.Plugins.AdMob;
 if(!AdMob)return;
 let cfg;try{cfg=await(await fetch("admob-config.json")).json()}catch(e){return}
 const T=!!cfg.testing;
 try{const ci=await AdMob.requestConsentInfo();if(ci.isConsentFormAvailable&&ci.status==="REQUIRED")await AdMob.showConsentForm()}catch(e){}
 try{await AdMob.initialize({initializeForTesting:T})}catch(e){return}

 // Banner: only on Home, Rewards and Profile (above the nav bar)
 let bn=false;
 async function banner(on){try{
  if(on&&!bn){await AdMob.showBanner({adId:cfg.banner,adSize:"ADAPTIVE_BANNER",position:"BOTTOM_CENTER",margin:72,isTesting:T});bn=true}
  else if(!on&&bn){await AdMob.removeBanner();bn=false}}catch(e){}}
 setInterval(()=>{const s=document.querySelector(".scr.on"),a=$("#auth").classList.contains("off"),w=$("#wp").classList.contains("off");
  banner(!!s&&a&&w&&["home","rewards","profile"].includes(s.id))},1500);

 // Interstitial: after every 4th episode pick
 async function interstitial(){try{await AdMob.prepareInterstitial({adId:cfg.interstitial,isTesting:T});await AdMob.showInterstitial()}catch(e){}}
 let pc=0;const _p=pick;pick=function(n){const r=_p(n);if(++pc%4==0)interstitial();return r};

 // Rewarded: "Watch an ad" mission = +10 coins (max 5 per day, enforced on the server)
 let got=false;AdMob.addListener("onRewardedVideoAdReward",()=>{got=true});
 async function rewarded(){try{got=false;await AdMob.prepareRewardVideoAd({adId:cfg.rewarded,isTesting:T});const r=await AdMob.showRewardVideoAd();return !!(got||r)}catch(e){return false}}
 const _cm=claimM;claimM=async function(i){
  if(M[i].n!="Watch an ad")return _cm(i);
  if(!me){toast("Log in to earn coins");return}
  if(!(await rewarded())){toast("Ad not ready, try again");return}
  try{const r=await sb.rpc("reward_ad");if(r.error)throw r.error;coins=r.data;coin(0);renderDbx();toast("+10 🪙 ad reward")}
  catch(e){toast("Daily ad limit reached")}
 };
})();
