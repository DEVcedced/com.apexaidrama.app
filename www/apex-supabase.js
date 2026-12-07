(() => {
  "use strict";

  const config = window.APEX_CONFIG;
  const toastSafe = (message) => {
    if (typeof window.toast === "function") window.toast(message);
    else console.info(`[APEX] ${message}`);
  };
  const storage = {
    get(key, fallback) {
      try { const value = localStorage.getItem(key); return value ? JSON.parse(value) : fallback; }
      catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage may be disabled. */ }
    }
  };

  if (!config?.supabaseUrl || !config?.supabasePublishableKey || !window.supabase?.createClient) {
    console.error("APEX Supabase configuration is missing.");
    toastSafe("Backend configuration missing. Check apex-config.js");
    return;
  }

  const sb = window.supabase.createClient(config.supabaseUrl, config.supabasePublishableKey, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
      flowType: "pkce",
      storageKey: "apex.auth.v2"
    },
    global: { headers: { "X-Client-Info": `apex-ai-drama/${config.appVersion}` } }
  });

  const gradients = [
    ["#5a1a2e", "#1a0a14"], ["#6b4e0a", "#140f03"], ["#0f2a4a", "#05080f"],
    ["#2b3a1c", "#0a0f06"], ["#3a1a5a", "#0b0614"], ["#4a1010", "#0e0404"],
    ["#4a3a0a", "#0d0a02"], ["#1a3a3a", "#050d0d"]
  ];
  let currentUser = null;
  let catalog = [];
  let currentEpisodes = [];
  let playbackRequestId = 0;
  let playbackMetadataHandler = null;
  let episodeLoadRequestId = 0;
  let authActivationId = 0;
  let unlockedEpisodeIds = new Set();
  let watchHistory = [];

  function safePoster(value) {
    if (typeof value !== "string") return null;
    try {
      const url = new URL(value);
      return url.protocol === "https:" && url.hostname === "images.unsplash.com" ? url.href : null;
    } catch { return null; }
  }

  function sessionIsCurrent(userId, activationId) {
    return Boolean(userId && currentUser?.id === userId && authActivationId === activationId);
  }

  function setWallet(balance) {
    const value = Number(balance);
    if (!Number.isSafeInteger(value) || value < 0) return;
    coins = value;
    document.querySelectorAll(".coins").forEach((node) => {
      node.textContent = value.toLocaleString();
    });
    if (typeof window.renderDbx === "function") window.renderDbx();
  }

  async function refreshWallet() {
    const userId = currentUser?.id;
    if (!userId) return 0;
    const { data, error } = await sb.from("coin_wallets").select("balance").eq("user_id", userId).maybeSingle();
    if (error) throw error;
    const balance = data?.balance ?? 0;
    if (currentUser?.id === userId) setWallet(balance);
    return balance;
  }

  function restoreProfiles(user) {
    const key = `apex.profiles.${user.id}`;
    const saved = storage.get(key, null);
    if (Array.isArray(saved) && saved.length) {
      const cleanProfiles = saved.slice(0, 5).map((profile) => [
        typeof profile?.[0] === "string" ? profile[0].slice(0, 80) : "Viewer",
        E.includes(profile?.[1]) ? profile[1] : E[0],
        C.includes(profile?.[2]) ? profile[2] : C[0]
      ]);
      P.splice(0, P.length, ...cleanProfiles);
    } else {
      const displayName = user.user_metadata?.full_name || user.email?.split("@")[0] || "Viewer";
      P.splice(0, P.length, mk(displayName));
    }
    pr = 0;
  }

  function persistProfiles() {
    if (currentUser && Array.isArray(P)) storage.set(`apex.profiles.${currentUser.id}`, P);
  }

  async function loadCatalog() {
    const { data, error } = await sb.from("dramas")
      .select("id,slug,title,synopsis,genre,release_year,episode_count,poster_url,backdrop_url,badge,rating,is_featured")
      .eq("is_published", true)
      .order("is_featured", { ascending: false })
      .order("updated_at", { ascending: false });
    if (error) throw error;
    catalog = data || [];
    const mapped = catalog.map((item, index) => ({
      id: item.id,
      slug: item.slug,
      t: item.title,
      c: item.genre,
      v: item.rating ? `${Number(item.rating).toFixed(1)} ★` : `${item.release_year}`,
      e: item.episode_count,
      g: gradients[index % gradients.length],
      cap: item.synopsis || "Watch the latest episodes of this APEX original.",
      poster: safePoster(item.poster_url),
      backdrop: safePoster(item.backdrop_url)
    }));
    D.splice(0, D.length, ...mapped);
    cur = Math.min(cur || 0, Math.max(0, D.length - 1));
    if (typeof window.renderHome === "function") window.renderHome();
    if (typeof window.renderShorts === "function" && D.length) window.renderShorts();
    if (typeof window.renderWatch === "function" && D.length) window.renderWatch();
  }

  async function loadEpisodes(drama, requestId = ++episodeLoadRequestId) {
    if (!drama?.id) return false;
    const { data, error } = await sb.from("episodes")
      .select("id,drama_id,episode_number,title,coin_cost,is_free,duration_seconds")
      .eq("drama_id", drama.id)
      .eq("is_published", true)
      .order("episode_number", { ascending: true });
    if (error) throw error;
    if (requestId !== episodeLoadRequestId) return false;
    const episodes = data || [];
    let unlockedIds = new Set();
    if (currentUser) {
      const { data: unlocked, error: unlockError } = await sb.from("episode_unlocks")
        .select("episode_id").eq("user_id", currentUser.id);
      if (unlockError) throw unlockError;
      if (requestId !== episodeLoadRequestId) return false;
      unlockedIds = new Set((unlocked || []).map((row) => row.episode_id));
    }
    if (requestId !== episodeLoadRequestId) return false;
    currentEpisodes = episodes;
    unlockedEpisodeIds = unlockedIds;
    renderEpisodeGrid("#eg");
    renderEpisodeGrid("#sg");
    const episode = currentEpisodes.find((row) => row.episode_number === epn);
    if (episode) await loadPlayback(episode);
    return true;
  }

  function renderEpisodeGrid(selector) {
    const target = document.querySelector(selector);
    if (!target) return;
    const html = currentEpisodes.map((episode) => {
      const owned = episode.is_free || unlockedEpisodeIds.has(episode.id);
      const active = episode.episode_number === epn;
      const label = owned ? String(episode.episode_number) : `🔒 ${episode.episode_number}`;
      return `<div class="ep ${active ? "cur" : ""} ${owned ? "" : "lock"}" data-episode="${episode.episode_number}">${label}</div>`;
    }).join("");
    target.innerHTML = html || '<div class="meta">No published episodes yet.</div>';
    target.querySelectorAll("[data-episode]").forEach((node) => {
      node.addEventListener("click", () => window.pick(Number(node.dataset.episode)));
    });
  }

  async function loadPlayback(episode, startSeconds = 0) {
    const requestId = ++playbackRequestId;
    const video = document.getElementById("episode-video");
    const message = document.getElementById("video-message");
    if (!video || !message) return;
    if (playbackMetadataHandler) {
      video.removeEventListener("loadedmetadata", playbackMetadataHandler);
      playbackMetadataHandler = null;
    }
    video.pause();
    video.onended = null;
    video.ontimeupdate = null;
    if (video._hls) { video._hls.destroy(); video._hls = null; }
    video.removeAttribute("src");
    video.load();
    if (!currentUser) {
      video.hidden = true;
      message.hidden = false;
      message.textContent = "Sign in to watch episodes.";
      return;
    }
    const isUnlocked = episode.is_free || unlockedEpisodeIds.has(episode.id);
    if (!isUnlocked) {
      video.pause();
      video.removeAttribute("src");
      video.hidden = true;
      message.hidden = false;
      message.textContent = `Unlock this episode for ${episode.coin_cost} coins.`;
      return;
    }
    message.hidden = false;
    message.textContent = "Loading episode video…";
    video.hidden = true;
    try {
      const { data, error } = await sb.functions.invoke("stream-playback", { body: { episode_id: episode.id } });
      if (requestId !== playbackRequestId) return;
      if (error) {
        if (error.context?.status === 404) throw new Error("Episode video is not available yet.");
        throw error;
      }
      if (!data?.playback_url) throw new Error("Episode video is not available yet.");
      const source = data.playback_url;
      if (window.Hls?.isSupported()) {
        if (video._hls) video._hls.destroy();
        const hls = new window.Hls({ enableWorker: true, lowLatencyMode: false });
        video._hls = hls;
        hls.loadSource(source);
        hls.attachMedia(video);
        hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
          if (requestId !== playbackRequestId) return;
          video.hidden = false;
          message.hidden = true;
        });
        hls.on(window.Hls.Events.ERROR, (_event, info) => {
          if (requestId === playbackRequestId && info.fatal) {
            message.hidden = false;
            message.textContent = "Video playback failed. Try again later.";
          }
        });
      } else {
        video.src = source;
        video.hidden = false;
        message.hidden = true;
      }
      let lastProgressSave = 0;
      let resumePosition = 0;
      try {
        const { data: savedProgress, error: progressError } = await sb.from("watch_progress")
          .select("position_seconds,duration_seconds")
          .eq("user_id", currentUser.id)
          .eq("episode_id", episode.id)
          .maybeSingle();
        if (!progressError && Number.isFinite(Number(savedProgress?.position_seconds))) {
          resumePosition = Math.max(0, Number(savedProgress.position_seconds));
        }
      } catch (progressError) {
        console.warn("Could not restore episode position", progressError);
      }
      if (requestId !== playbackRequestId) return;
      const restorePosition = () => {
        if (playbackMetadataHandler) {
          video.removeEventListener("loadedmetadata", playbackMetadataHandler);
          playbackMetadataHandler = null;
        }
        if (requestId !== playbackRequestId) return;
        const target = startSeconds > 0 ? startSeconds : resumePosition;
        if (target > 0 && Number.isFinite(video.duration) && video.duration > target + 1) {
          video.currentTime = target;
          if (startSeconds <= 0) toastSafe("Resumed from your last position.");
        }
        resumePosition = 0;
      };
      playbackMetadataHandler = restorePosition;
      video.addEventListener("loadedmetadata", playbackMetadataHandler, { once: true });
      if (video.readyState >= 1) restorePosition();
      video.onended = () => {
        if (requestId === playbackRequestId) saveWatchProgress(episode, video.currentTime, video.duration, true);
      };
      video.ontimeupdate = () => {
        if (requestId !== playbackRequestId) return;
        const position = Math.floor(video.currentTime);
        if (position - lastProgressSave >= 15) {
          lastProgressSave = position;
          saveWatchProgress(episode, position, video.duration).catch(() => {});
        }
      };
    } catch (error) {
      if (requestId !== playbackRequestId) return;
      message.hidden = false;
      message.textContent = error.message?.includes("404") || error.message?.includes("not available")
        ? "This episode has no published video yet."
        : "Unable to load this episode. Check your connection and try again.";
      console.warn("Playback unavailable", error);
    }
  }

  async function saveWatchProgress(episode, position, duration, force = false) {
    if (!currentUser || !episode?.id || !Number.isFinite(position)) return;
    const row = {
      user_id: currentUser.id,
      drama_id: episode.drama_id,
      episode_id: episode.id,
      position_seconds: Math.max(0, Math.floor(position)),
      duration_seconds: Number.isFinite(duration) && duration > 0 ? Math.floor(duration) : null
    };
    const { error } = await sb.from("watch_progress").upsert(row, { onConflict: "user_id,episode_id" });
    if (error) console.warn("Could not save playback progress", error.message);
  }

  async function syncWatchlist() {
    const userId = currentUser?.id;
    const activationId = authActivationId;
    if (!userId) return;
    const { data, error } = await sb.from("watchlist").select("drama_id").eq("user_id", userId);
    if (error) throw error;
    if (!sessionIsCurrent(userId, activationId)) return;
    const ids = new Set((data || []).map((row) => row.drama_id));
    mylist.clear();
    catalog.forEach((drama, index) => { if (ids.has(drama.id)) mylist.add(index); });
    if (!sessionIsCurrent(userId, activationId)) return;
    if (typeof window.renderHome === "function") window.renderHome();
    if (typeof window.renderProfile === "function") window.renderProfile();
  }

  async function loadWatchHistory() {
    const userId = currentUser?.id;
    const activationId = authActivationId;
    if (!userId) return;
    const { data, error } = await sb.from("watch_progress")
      .select("drama_id,episode_id,position_seconds,duration_seconds,updated_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(12);
    if (error) throw error;
    if (!sessionIsCurrent(userId, activationId)) return;
    const items = (data || []).map((row) => ({ row, index: D.findIndex((drama) => drama.id === row.drama_id) }))
      .filter((item) => item.index >= 0);
    watchHistory = items;
    const container = document.getElementById("cw");
    if (container) {
      container.innerHTML = items.map(({ row, index }) => {
        const progress = row.duration_seconds ? Math.min(100, Math.round(row.position_seconds / row.duration_seconds * 100)) : 0;
        return `<div class="card" data-drama-index="${index}"><div class="poster" style="background:${bg(D[index])}"><span>${esc(D[index].t)}</span></div><div class="prog"><i style="width:${progress}%"></i></div></div>`;
      }).join("") || '<div class="meta">No watch history yet.</div>';
      container.querySelectorAll("[data-drama-index]").forEach((node) => node.addEventListener("click", () => window.watch(Number(node.dataset.dramaIndex))));
    }
  }

  async function activateUser(user) {
    const activationId = ++authActivationId;
    const isCurrentActivation = () => activationId === authActivationId && currentUser?.id === user.id;
    if (typeof window.apexShorts?.stop === "function") window.apexShorts.stop();
    currentUser = user;
    me = user.id;
    streak = 0;
    claimed = false;
    if (Array.isArray(M)) M.forEach((mission) => { mission.pending = false; });
    if (typeof window.renderDays === "function") window.renderDays();
    episodeLoadRequestId += 1;
    playbackRequestId += 1;
    currentEpisodes = [];
    unlockedEpisodeIds = new Set();
    watchHistory = [];
    mylist.clear();
    window.stop();
    setWallet(0);
    restoreProfiles(user);
    document.getElementById("who").textContent = user.email || "Account";
    document.getElementById("auth").classList.add("off");
    document.getElementById("aresend").hidden = true;
    pendingConfirmationEmail = "";
    document.getElementById("ap").value = "";
    try {
      await refreshWallet();
    } catch (error) {
      if (!isCurrentActivation()) return false;
      console.warn("Wallet unavailable", error);
      setWallet(0);
    }
    if (!isCurrentActivation()) return false;
    await refreshRewardStatus().catch((error) => {
      if (isCurrentActivation()) console.warn("Daily reward status unavailable", error);
    });
    if (!isCurrentActivation()) return false;
    try {
      await loadCatalog();
    } catch (error) {
      if (!isCurrentActivation()) return false;
      console.error("Catalog unavailable after sign-in", error);
      D.splice(0, D.length);
      window.renderHome();
      toastSafe("Your account is signed in, but the catalog could not load.");
    }
    if (!isCurrentActivation()) return false;
    if (typeof window.refreshVideoFeeds === "function") {
      await window.refreshVideoFeeds();
      if (!isCurrentActivation()) return false;
    }
    await syncWatchlist().catch((error) => {
      if (isCurrentActivation()) console.warn("Watchlist unavailable", error);
    });
    if (!isCurrentActivation()) return false;
    await loadWatchHistory().catch((error) => {
      if (isCurrentActivation()) console.warn("Watch history unavailable", error);
    });
    if (!isCurrentActivation()) return false;
    if (typeof window.renderProfile === "function") window.renderProfile();
    if (typeof window.renderShortClipFeed === "function") window.renderShortClipFeed();
    toastSafe(`Signed in as ${user.email || "your account"}`);
    return true;
  }

  let pendingConfirmationEmail = "";
  let adsUsedToday = 0;

  const NATIVE_AUTH_REDIRECT = "com.apexaidrama.app://auth/callback";
  function isNativeRuntime() {
    const capacitor = window.Capacitor;
    if (!capacitor) return Boolean(window.apexNativeApp);
    if (capacitor.isNativePlatform?.()) return true;
    if (typeof capacitor.getPlatform === "function" && capacitor.getPlatform() !== "web") return true;
    // Capacitor's Android WebView uses https://localhost. Never send that origin in an email.
    return Boolean(window.apexNativeApp || window.location.hostname === "localhost");
  }
  function getEmailRedirectUrl() {
    if (isNativeRuntime()) return NATIVE_AUTH_REDIRECT;
    const configured = typeof config.authRedirectUrl === "string" ? config.authRedirectUrl.trim() : "";
    if (configured) {
      try {
        const url = new URL(configured);
        return url.protocol === "https:" && url.hostname !== "localhost" ? url.href : null;
      } catch { return null; }
    }
    const origin = window.location.origin;
    try {
      const url = new URL(origin);
      return url.protocol === "https:" && url.hostname !== "localhost" ? url.origin : null;
    } catch { return null; }
  }

  let authCallbackInFlight = false;
  async function handleNativeAuthCallback(rawUrl) {
    if (typeof rawUrl !== "string" || authCallbackInFlight) return;
    let callback;
    try { callback = new URL(rawUrl); } catch { return; }
    if (callback.protocol !== "com.apexaidrama.app:" || callback.hostname !== "auth" || callback.pathname !== "/callback") return;
    authCallbackInFlight = true;
    const errorNode = document.getElementById("aerr");
    try {
      const authError = callback.searchParams.get("error_description") || callback.searchParams.get("error");
      if (authError) throw new Error(authError);
      const code = callback.searchParams.get("code");
      if (!code) throw new Error("The confirmation link did not contain an authorization code.");
      const { data, error } = await sb.auth.exchangeCodeForSession(code);
      if (error) throw error;
      if (!data?.session?.user) throw new Error("The confirmation link was accepted, but no signed-in session was returned.");
      await activateUser(data.session.user);
      toastSafe("Email confirmed. Your account is ready.");
    } catch (error) {
      console.error("Native email confirmation callback failed", error);
      document.getElementById("auth").classList.remove("off");
      errorNode.textContent = "Email confirmation could not finish. Request a new confirmation email and try again.";
    } finally {
      authCallbackInFlight = false;
    }
  }

  async function registerNativeAuthCallbacks() {
    const appPlugin = window.apexNativeApp;
    if (!window.Capacitor?.isNativePlatform?.() || !appPlugin) return;
    try {
      await appPlugin.addListener("appUrlOpen", ({ url }) => handleNativeAuthCallback(url));
      const launch = await appPlugin.getLaunchUrl();
      if (launch?.url) await handleNativeAuthCallback(launch.url);
    } catch (error) {
      console.error("Could not register native auth callback handler", error);
    }
  }
  registerNativeAuthCallbacks();

  window.resendConfirmation = async function resendConfirmation() {
    const email = pendingConfirmationEmail || document.getElementById("ae").value.trim().toLowerCase();
    const errorNode = document.getElementById("aerr");
    const button = document.getElementById("aresend");
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      errorNode.textContent = "Enter the email address used to create your account.";
      return;
    }
    button.disabled = true;
    try {
      const options = getEmailRedirectUrl() ? { emailRedirectTo: getEmailRedirectUrl() } : {};
      const { error } = await sb.auth.resend({ type: "signup", email, options });
      if (error) throw error;
      pendingConfirmationEmail = email;
      errorNode.textContent = "Confirmation email sent. Check your inbox and spam folder.";
    } catch (error) {
      const message = String(error?.message || "");
      errorNode.textContent = /rate limit/i.test(message)
        ? "Please wait before requesting another confirmation email."
        : "Could not resend the confirmation email. Check your email address and try again.";
    } finally {
      button.disabled = false;
    }
  };

  window.submitAuth = async function submitAuth() {
    const email = document.getElementById("ae").value.trim().toLowerCase();
    const password = document.getElementById("ap").value;
    const name = document.getElementById("an").value.trim();
    const errorNode = document.getElementById("aerr");
    errorNode.textContent = "";
    if (!/^\S+@\S+\.\S+$/.test(email)) { errorNode.textContent = "Enter a valid email address."; return; }
    if (password.length < 10) { errorNode.textContent = "Use a password with at least 10 characters."; return; }
    const button = document.getElementById("asb");
    button.disabled = true;
    try {
      if (mode === "up") {
        const { data, error } = await sb.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: name.slice(0, 80) || email.split("@")[0] },
            ...(getEmailRedirectUrl() ? { emailRedirectTo: getEmailRedirectUrl() } : {})
          }
        });
        if (error) throw error;
        if (!data.session) {
          pendingConfirmationEmail = email;
          errorNode.textContent = "Account created. Check your inbox and spam folder, then confirm your email before signing in.";
          document.getElementById("aresend").hidden = false;
          toastSafe("Account created. Confirm your email to finish sign-up.");
          return;
        }
        pendingConfirmationEmail = "";
        document.getElementById("aresend").hidden = true;
        await activateUser(data.user);
        toastSafe("Account created successfully.");
      } else {
        const { data, error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await activateUser(data.user);
      }
    } catch (error) {
      if (/email not confirmed|email_not_confirmed/i.test(String(error?.message || ""))) {
        pendingConfirmationEmail = email;
        document.getElementById("aresend").hidden = false;
      }
      errorNode.textContent = friendlyAuthError(error);
    } finally {
      button.disabled = false;
    }
  };

  function friendlyAuthError(error) {
    const message = String(error?.message || "");
    if (/email not confirmed|email_not_confirmed/i.test(message)) return "Confirm your email using the link we sent, then sign in. You can request a new link below.";
    if (/invalid login credentials/i.test(message)) return "Email or password is incorrect.";
    if (/already registered/i.test(message)) return "This email already has an account.";
    if (/password/i.test(message)) return "Password does not meet the security requirements.";
    if (/rate limit/i.test(message)) return "Too many attempts. Wait a moment and try again.";
    return "Authentication failed. Check your connection and try again.";
  }

  window.guest = function guest() {
    authActivationId += 1;
    episodeLoadRequestId += 1;
    playbackRequestId += 1;
    currentEpisodes = [];
    unlockedEpisodeIds = new Set();
    watchHistory = [];
    if (typeof window.apexShorts?.stop === "function") window.apexShorts.stop();
    currentUser = null;
    me = null;
    mylist.clear();
    streak = 0;
    claimed = false;
    if (Array.isArray(M)) M.forEach((mission) => { mission.pending = false; });
    if (typeof window.renderDays === "function") window.renderDays();
    P.splice(0, P.length, ["Guest", "👤", "#1a1a22"]);
    pr = 0;
    document.getElementById("who").textContent = "Guest";
    document.getElementById("auth").classList.add("off");
    setWallet(0);
    if (typeof window.renderProfile === "function") window.renderProfile();
    window.stop();
    if (typeof window.renderShortClipFeed === "function") window.renderShortClipFeed();
    toastSafe("Guest mode. Sign in to sync progress or earn coins.");
  };

  window.logout = async function logout() {
    authActivationId += 1;
    episodeLoadRequestId += 1;
    playbackRequestId += 1;
    currentEpisodes = [];
    unlockedEpisodeIds = new Set();
    watchHistory = [];
    const signOutRequest = sb.auth.signOut();
    if (typeof window.apexShorts?.stop === "function") window.apexShorts.stop();
    currentUser = null;
    me = null;
    mylist.clear();
    streak = 0;
    claimed = false;
    if (Array.isArray(M)) M.forEach((mission) => { mission.pending = false; });
    if (typeof window.renderDays === "function") window.renderDays();
    setWallet(0);
    window.stop();
    if (typeof window.renderShortClipFeed === "function") window.renderShortClipFeed();
    window.go("home");
    document.getElementById("ae").value = "";
    document.getElementById("ap").value = "";
    window.authMode("in");
    document.getElementById("auth").classList.remove("off");
    document.getElementById("wp").classList.add("off");
    P.splice(0, P.length, mk("Alex"));
    window.renderProfile();
    try { await signOutRequest; }
    catch (error) { console.warn("Sign out error", error); }
  };

  window.save = persistProfiles;
  window.pickProfile = function pickProfile(index) {
    if (P.length >= 5 || !PC[index]) return;
    P.push(PC[index].slice());
    pr = P.length - 1;
    persistProfiles();
    document.getElementById("psh").classList.remove("on");
    window.renderProfile();
    window.renderPicker();
  };
  window.delProfile = function delProfile(index) {
    if (P.length <= 1) return;
    P.splice(index, 1);
    pr = 0;
    persistProfiles();
    window.renderPicker();
  };

  // Client-side balance changes are display-only. All real coin mutations use RPCs.
  window.coin = function displayOnlyCoinChange(delta) {
    const next = Math.max(0, Number(coins || 0) + Number(delta || 0));
    setWallet(next);
  };

  window.watch = async function watch(index) {
    if (!D[index]) return false;
    const requestId = ++episodeLoadRequestId;
    playbackRequestId += 1;
    window.stop();
    cur = index;
    epn = 1;
    currentEpisodes = [];
    unlockedEpisodeIds = new Set();
    window.renderWatch();
    window.go("watch");
    try {
      return await loadEpisodes(D[index], requestId);
    } catch (error) {
      if (requestId === episodeLoadRequestId) {
        toastSafe("Could not load episodes. Check your connection.");
        console.error(error);
      }
      return false;
    }
  };

  window.pick = async function pick(number, startSeconds = 0) {
    const episode = currentEpisodes.find((item) => item.episode_number === number);
    if (!episode) return;
    const userId = currentUser?.id;
    const activationId = authActivationId;
    const sessionStillCurrent = () => Boolean(userId && currentUser?.id === userId && activationId === authActivationId);
    if (!userId) {
      toastSafe("Sign in to unlock episodes.");
      document.getElementById("auth").classList.remove("off");
      return;
    }
    if (!episode.is_free && !unlockedEpisodeIds.has(episode.id)) {
      const useAd = window.confirm(
        "Unlock this episode FREE by watching one rewarded ad?\n\nChoose Cancel to unlock it for 40 coins."
      );
      if (useAd) {
        if (!window.apexAds?.showRewarded) { toastSafe("Rewarded ads are unavailable on this device."); return; }
        try {
          await window.apexAds.showRewarded(userId, { episodeId: episode.id });
          if (!sessionStillCurrent()) return;
          toastSafe("Ad completed. Waiting for Google verification to unlock this episode.");
          let verified = false;
          for (let attempt = 0; attempt < 12; attempt += 1) {
            await new Promise((resolve) => setTimeout(resolve, 5000));
            const { data, error } = await sb.from("episode_unlocks")
              .select("episode_id").eq("user_id", userId).eq("episode_id", episode.id).maybeSingle();
            if (!sessionStillCurrent()) return;
            if (error) throw error;
            if (data) { verified = true; break; }
          }
          if (!verified) {
            toastSafe("Ad verification is pending or today's ad limit was reached. Try again later.");
            return;
          }
          if (!sessionStillCurrent()) return;
          unlockedEpisodeIds.add(episode.id);
          toastSafe("Episode unlocked FREE with a verified ad.");
        } catch (error) {
          toastSafe(error?.message || "Ad was cancelled or unavailable.");
          return;
        }
      } else {
        try {
          const { data, error } = await sb.rpc("unlock_episode", { p_episode_id: episode.id });
          if (!sessionStillCurrent()) return;
          if (error) throw error;
          const result = Array.isArray(data) ? data[0] : data;
          if (!result?.unlocked) throw new Error("Episode could not be unlocked.");
          if (!sessionStillCurrent()) return;
          unlockedEpisodeIds.add(episode.id);
          setWallet(result.wallet_balance);
          toastSafe(result.already_unlocked ? "Episode already unlocked." : `Episode unlocked · ${result.coins_charged} coins`);
        } catch (error) {
          const message = String(error?.message || "");
          toastSafe(message.includes("INSUFFICIENT_COINS") ? "Not enough coins. Watch an ad to unlock FREE." : "Unable to unlock this episode.");
          return;
        }
      }
    }
    if (!sessionStillCurrent()) return;
    epn = number;
    prog = 0;
    renderEpisodeGrid("#eg");
    renderEpisodeGrid("#sg");
    document.getElementById("wep").textContent = `EP ${number}/${D[cur].e}`;
    await loadPlayback(episode, Math.max(0, Number(startSeconds) || 0));
    if (sessionStillCurrent()) window.sheet(0);
  };

  window.toggleList = async function toggleList() {
    const userId = currentUser?.id;
    const activationId = authActivationId;
    if (!userId) { toastSafe("Sign in to sync your list."); return; }
    const dramaIndex = cur === undefined ? 0 : cur;
    const drama = D[dramaIndex];
    if (!drama) return;
    const exists = mylist.has(dramaIndex);
    try {
      if (exists) {
        const { error } = await sb.from("watchlist").delete().eq("user_id", userId).eq("drama_id", drama.id);
        if (error) throw error;
      } else {
        const { error } = await sb.from("watchlist").insert({ user_id: userId, drama_id: drama.id });
        if (error) throw error;
      }
      if (!sessionIsCurrent(userId, activationId)) return;
      if (exists) mylist.delete(dramaIndex);
      else mylist.add(dramaIndex);
      window.renderHome();
      window.renderProfile();
    } catch (error) {
      if (sessionIsCurrent(userId, activationId)) toastSafe("Could not update My List.");
      console.error(error);
    }
  };

  async function refreshRewardStatus() {
    if (!currentUser) {
      streak = 0;
      claimed = false;
      adsUsedToday = 0;
      if (typeof window.renderDays === "function") window.renderDays();
      return { streak_day: 1, claimed_today: false, ads_used_today: 0 };
    }
    const { data, error } = await sb.rpc("get_daily_checkin_status");
    if (error) throw error;
    const status = Array.isArray(data) ? data[0] : data;
    if (!status) throw new Error("Daily reward status is unavailable.");
    streak = Math.max(1, Math.min(7, Number(status.streak_day) || 1));
    claimed = status.claimed_today === true;
    adsUsedToday = Math.max(0, Math.min(5, Number(status.ads_used_today) || 0));
    if (typeof window.renderDays === "function") window.renderDays();
    return status;
  }
  window.checkin = async function checkin() {
    const userId = currentUser?.id;
    const activationId = authActivationId;
    if (!userId) { toastSafe("Sign in to claim daily rewards."); return; }
    const button = document.getElementById("cin");
    button.disabled = true;
    try {
      const { data, error } = await sb.rpc("claim_daily_checkin");
      if (!sessionIsCurrent(userId, activationId)) return;
      if (error) throw error;
      const result = Array.isArray(data) ? data[0] : data;
      if (!result || !Number.isSafeInteger(Number(result.wallet_balance))) throw new Error("Invalid check-in response.");
      setWallet(result.wallet_balance);
      streak = Number(result.streak_day) || 1;
      claimed = true;
      renderDays();
      button.textContent = "Claimed today ✓";
      button.disabled = true;
      toastSafe(`Daily check-in: +${result.reward_amount} coins · Day ${result.streak_day}`);
    } catch (error) {
      if (!sessionIsCurrent(userId, activationId)) return;
      if (String(error?.message || "").includes("CHECKIN_ALREADY_CLAIMED")) {
        claimed = true;
        renderDays();
        button.textContent = "Come back tomorrow ✓";
        button.disabled = true;
        toastSafe("Today's reward has already been claimed.");
      } else toastSafe("Unable to claim check-in. Try again.");
    } finally {
      if (sessionIsCurrent(userId, activationId) && button.textContent !== "Claimed today ✓" && button.textContent !== "Come back tomorrow ✓") button.disabled = false;
    }
  };

  window.claimM = async function claimM(index) {
    const userId = currentUser?.id;
    const activationId = authActivationId;
    if (!userId) { toastSafe("Sign in to earn coins."); return; }
    const mission = M[index];
    if (!mission || mission.d || mission.pending) return;
    if (mission.n !== "Watch a rewarded ad") {
      toastSafe("This mission is not active yet. Rewards are only issued for verified actions.");
      return;
    }
    if (!window.apexAds?.showRewarded) { toastSafe("Rewarded ads are unavailable on this device."); return; }
    let startingStatus;
    try { startingStatus = await refreshRewardStatus(); }
    catch (error) { toastSafe("Could not verify the daily ad limit. Try again."); return; }
    if (!sessionIsCurrent(userId, activationId)) return;
    if (Number(startingStatus.ads_used_today) >= 5) { toastSafe("You have used all 5 rewarded ads for today."); return; }
    mission.pending = true;
    window.renderMis();
    try {
      await window.apexAds.showRewarded(userId);
      if (!sessionIsCurrent(userId, activationId)) return;
      toastSafe("Ad completed. Waiting for Google verification.");
      let credited = false;
      for (let attempt = 0; attempt < 15; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 4000));
        if (!sessionIsCurrent(userId, activationId)) return;
        try {
          const status = await refreshRewardStatus();
          if (!sessionIsCurrent(userId, activationId)) return;
          if (Number(status.ads_used_today) > Number(startingStatus.ads_used_today)) {
            credited = true;
            await refreshWallet();
            break;
          }
        } catch (error) { console.warn("Reward verification is still pending", error); }
      }
      if (!sessionIsCurrent(userId, activationId)) return;
      if (credited) toastSafe("Google-verified reward received: +10 coins.");
      else toastSafe("Reward verification is pending or the daily 5-ad limit was reached.");
    } catch (error) {
      if (sessionIsCurrent(userId, activationId)) toastSafe(error?.message || "Ad was cancelled or unavailable.");
    } finally {
      if (sessionIsCurrent(userId, activationId)) {
        mission.pending = false;
        window.renderMis();
      }
    }
  };

  window.renderDays = function renderDays() {
    const rewards = [10, 15, 20, 30, 40, 50, 100];
    const container = document.getElementById("days");
    const completed = claimed ? streak : Math.max(0, streak - 1);
    container.innerHTML = rewards.map((reward, index) => {
      const done = index < completed;
      const today = !claimed && index === completed;
      return '<div class="day ' + (done ? "done" : "") + ' ' + (today ? "today" : "") + '"><span>D' + (index + 1) + '</span><b>' + (done ? "✓" : "+" + reward) + '</b></div>';
    }).join("");
    const button = document.getElementById("cin");
    button.textContent = claimed ? "Come back tomorrow ✓" : currentUser ? "Claim Daily Reward · +" + rewards[Math.max(0, streak - 1)] + " coins" : "Sign in to claim";
    button.disabled = !currentUser || claimed;
    const usage = document.getElementById("ad-usage");
    if (usage) usage.textContent = adsUsedToday + "/5 ads used today";
  };;


  const baseRenderProfile = window.renderProfile;
  const baseRenderDbx = window.renderDbx;
  const baseRenderShorts = window.renderShorts;
  const baseRenderWatch = window.renderWatch;
  window.renderProfile = function renderProfile() {
    if (!D.length) {
      document.getElementById("dbx").innerHTML = '<div class="meta" style="padding:20px">Account details are unavailable until the catalog reconnects.</div>';
      document.getElementById("av").innerHTML = "";
      document.getElementById("cw").innerHTML = "";
      document.getElementById("mylist").innerHTML = "";
      return;
    }
    if (typeof baseRenderProfile === "function") baseRenderProfile();
  };
  window.renderDbx = function renderDbx() {
    if (!D.length) {
      document.getElementById("dbx").innerHTML = '<div class="meta" style="padding:20px">Account details are unavailable until the catalog reconnects.</div>';
      return;
    }
    if (typeof baseRenderDbx === "function") baseRenderDbx();
  };
  window.renderShorts = function renderShorts() {
    if (!D.length) { document.getElementById("cap").textContent = "Shorts are unavailable until the catalog reconnects."; return; }
    if (typeof baseRenderShorts === "function") baseRenderShorts();
  };
  window.renderWatch = function renderWatch() {
    if (!D.length) { document.getElementById("wt").textContent = "Video unavailable"; document.getElementById("lib").innerHTML = ""; return; }
    if (typeof baseRenderWatch === "function") baseRenderWatch();
  };

  window.renderHome = function renderHome() {
    if (!D.length) {
      document.getElementById("rank").innerHTML = "";
      document.getElementById("trend").innerHTML = '<div class="meta">Catalog unavailable. Check your connection and retry.</div>';
      document.getElementById("orig").innerHTML = "";
      document.getElementById("ht").textContent = "APEX catalog unavailable";
      document.getElementById("hm").textContent = "Connect to APEX services to load dramas.";
      document.getElementById("cats").innerHTML = "";
      return;
    }
    document.getElementById("rank").innerHTML = D.slice(0, 5).map((item, index) => card(index, index + 1)).join("");
    const featured = D[0];
    document.getElementById("hero").style.background = bg(featured) + ",#000";
    document.getElementById("ht").textContent = featured.t;
    document.getElementById("hm").textContent = `${featured.c} · ${featured.e} Episodes · ${featured.v}`;
    const categories = ["All", ...new Set(D.map((item) => item.c).filter(Boolean))];
    document.getElementById("cats").innerHTML = categories.map((value) =>
      `<div class="cat ${value === cat ? "on" : ""}" data-category="${esc(value)}">${esc(value)}</div>`
    ).join("");
    document.querySelectorAll("#cats [data-category]").forEach((node) => node.addEventListener("click", () => {
      cat = node.dataset.category;
      window.renderHome();
    }));
    const query = document.getElementById("q").value.trim().toLocaleLowerCase();
    const filtered = D.map((_item, index) => index).filter((index) =>
      (cat === "All" || D[index].c === cat) && D[index].t.toLocaleLowerCase().includes(query));
    document.getElementById("trend").innerHTML = filtered.map((index) => card(index)).join("") || '<div class="meta">No dramas found.</div>';
    document.getElementById("orig").innerHTML = [...filtered].reverse().map((index) => card(index, 0, `APEX Original · ${D[index].e} Episodes`)).join("");
    document.getElementById("ml").textContent = mylist.has(0) ? "✓ In My List" : "+ My List";
  };
  document.getElementById("q").oninput = window.renderHome;

  window.sheet = function sheet(open) {
    const drama = D[cur];
    document.getElementById("sht").textContent = `${drama?.t || "Drama"} · Episodes`;
    if (open) renderEpisodeGrid("#sg");
    document.getElementById("sh").classList.toggle("on", !!open);
  };

  window.renderShorts = function renderShorts() {
    if (typeof window.renderShortClipFeed === "function") window.renderShortClipFeed();
  };
  window.nextShort = function nextShort(direction = 1) {
    if (typeof window.advanceShortClip === "function") window.advanceShortClip(direction);
  };

  window.playp = function playp() {
    const video = document.getElementById("episode-video");
    if (!video || video.hidden) return toastSafe("This episode has no playable video yet.");
    if (video.paused) video.play().catch(() => toastSafe("Playback could not start."));
    else video.pause();
  };
  window.stop = function stop() {
    const video = document.getElementById("episode-video");
    if (video && !video.paused) video.pause();
    play = false;
    const button = document.getElementById("pp");
    if (button) button.textContent = "▶";
  };
  window.speed = function speed() {
    const video = document.getElementById("episode-video");
    if (!video) return;
    spi = (spi + 1) % speeds.length;
    video.playbackRate = Number.parseFloat(speeds[spi]);
    document.getElementById("spd").textContent = speeds[spi];
  };
  const playerVideo = document.getElementById("episode-video");
  if (playerVideo) {
    playerVideo.addEventListener("play", () => { play = true; document.getElementById("pp").textContent = "❚❚"; });
    playerVideo.addEventListener("pause", () => { play = false; document.getElementById("pp").textContent = "▶"; });
    playerVideo.addEventListener("timeupdate", () => {
      const ratio = playerVideo.duration > 0 ? playerVideo.currentTime / playerVideo.duration : 0;
      document.getElementById("pb").style.width = `${Math.min(100, Math.max(0, ratio * 100))}%`;
    });
  }

  sb.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      authActivationId += 1;
      episodeLoadRequestId += 1;
      playbackRequestId += 1;
      currentEpisodes = [];
      unlockedEpisodeIds = new Set();
      watchHistory = [];
      if (typeof window.apexShorts?.stop === "function") window.apexShorts.stop();
      currentUser = null;
      me = null;
      mylist.clear();
      streak = 0;
      claimed = false;
      if (Array.isArray(M)) M.forEach((mission) => { mission.pending = false; });
      if (typeof window.renderDays === "function") window.renderDays();
      setWallet(0);
      window.stop();
      if (typeof window.renderShortClipFeed === "function") window.renderShortClipFeed();
      return;
    }
  });

  (async function initialize() {
    try {
      const { data, error } = await sb.auth.getSession();
      if (error) throw error;
      if (data.session?.user) {
        await activateUser(data.session.user);
      } else {
        await loadCatalog();
        setWallet(0);
      }
    } catch (error) {
      console.error("APEX initialization failed", error);
      D.splice(0, D.length);
      window.renderHome();
      document.getElementById("cap").textContent = "APEX catalog is unavailable. Check your connection.";
      document.getElementById("wt").textContent = "Video unavailable";
      document.getElementById("lib").innerHTML = "";
      toastSafe("Could not connect to APEX services.");
    }
  })();

  window.apex = {
    supabase: sb,
    get user() { return currentUser; },
    get watchHistory() { return watchHistory; },
    refreshWallet,
    loadCatalog,
    loadEpisodes
  };
})();