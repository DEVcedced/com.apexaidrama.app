(() => {
  "use strict";
  const configUrl = "admob-config.json";
  const native = !!(window.Capacitor?.isNativePlatform?.());
  if (!native) return;

  let AdMob;
  let config;
  let bannerVisible = false;
  let busy = false;

  async function initialize() {
    try {
      AdMob = window.apexNativeAdMob || window.Capacitor?.Plugins?.AdMob;
      if (!AdMob) throw new Error("AdMob native plugin is not registered.");
      const response = await fetch(configUrl, { cache: "no-store" });
      if (!response.ok) throw new Error("AdMob config unavailable.");
      config = await response.json();
      for (const key of ["appId", "banner", "interstitial", "rewarded"]) {
        if (typeof config[key] !== "string" || !config[key].trim()) throw new Error(`Missing AdMob ${key} ID.`);
      }
      let consent;
      try {
        consent = await AdMob.requestConsentInfo();
        if (consent?.status === "REQUIRED") {
          if (!consent.isConsentFormAvailable) {
            console.warn("Consent is required but the UMP form is not available; ads remain disabled.");
            return;
          }
          consent = await AdMob.showConsentForm();
        }
      } catch (error) {
        console.warn("AdMob consent flow failed; ads remain disabled.", error);
        return;
      }
      if (!consent || !["NOT_REQUIRED", "OBTAINED"].includes(consent.status)) {
        console.warn("AdMob consent is unresolved; ads remain disabled.");
        return;
      }
      await AdMob.initialize({ initializeForTesting: config.testing === true });
      startBannerController();
    } catch (error) {
      console.error("AdMob initialization failed", error);
    }
  }

  async function setBanner(visible) {
    if (!AdMob || visible === bannerVisible) return;
    try {
      if (visible) {
        await AdMob.showBanner({
          adId: config.banner,
          adSize: "ADAPTIVE_BANNER",
          position: "BOTTOM_CENTER",
          margin: 72,
          isTesting: config.testing === true
        });
      } else {
        await AdMob.removeBanner();
      }
      bannerVisible = visible;
    } catch (error) {
      console.warn("AdMob banner operation failed", error);
    }
  }

  function startBannerController() {
    const update = () => {
      const screen = document.querySelector(".scr.on");
      const authVisible = !document.getElementById("auth")?.classList.contains("off");
      const profilePickerVisible = !document.getElementById("wp")?.classList.contains("off");
      const shouldShow = !authVisible && !profilePickerVisible && !!screen && ["home", "rewards", "profile"].includes(screen.id);
      void setBanner(shouldShow);
    };
    update();
    const observer = new MutationObserver(update);
    document.querySelectorAll(".scr, #auth, #wp").forEach((element) => {
      observer.observe(element, { attributes: true, attributeFilter: ["class"] });
    });
  }

  async function showRewarded(userId, options = {}) {
    if (!AdMob || !config || busy) throw new Error("Rewarded ads are not ready.");
    if (typeof userId !== "string" || !/^[0-9a-f-]{36}$/i.test(userId)) {
      throw new Error("Sign in before requesting a reward.");
    }
    if (config.testing !== true && !config.ssvEndpoint) {
      throw new Error("Reward verification endpoint is not configured.");
    }
    const episodeId = typeof options.episodeId === "string" ? options.episodeId : null;
    if (episodeId && !/^[A-Za-z0-9_-]{1,120}$/.test(episodeId)) {
      throw new Error("Invalid episode identifier.");
    }
    const customData = episodeId
      ? `apex-ai-drama:episode-unlock:v1:${episodeId}`
      : "apex-ai-drama:rewarded-coins:v1";
    busy = true;
    try {
      await AdMob.prepareRewardVideoAd({
        adId: config.rewarded,
        isTesting: config.testing === true,
        ssv: { userId, customData }
      });
      const reward = await AdMob.showRewardVideoAd();
      if (!reward || String(reward.type).toLowerCase() !== String(config.rewardItem || "Coins").toLowerCase() || Number(reward.amount) !== 10) {
        throw new Error("The ad did not return the expected reward.");
      }
      // Do not credit here. Production coin credit is performed only by the
      // signed Google SSV callback received by the Supabase Edge Function.
      return reward;
    } finally {
      busy = false;
    }
  }

  window.apexAds = { showRewarded };
  void initialize();
})();
