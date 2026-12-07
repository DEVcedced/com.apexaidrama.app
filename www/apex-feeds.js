(() => {
  "use strict";

  const api = window.apex;
  const supabase = api?.supabase;
  const config = window.APEX_CONFIG;
  const publicFeed = window.supabase?.createClient && config?.supabaseUrl && config?.supabasePublishableKey
    ? window.supabase.createClient(config.supabaseUrl, config.supabasePublishableKey, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
          detectSessionInUrl: false,
          storageKey: "apex.public.feed"
        }
      })
    : null;
  const shortVideo = document.getElementById("short-video");
  const shortMessage = document.getElementById("short-message");
  const fullList = document.getElementById("full-list");
  let clips = [];
  let fullEpisodes = [];
  let clipIndex = 0;
  let clipRequest = 0;
  let feedLoadRequest = 0;
  let clipHls = null;
  let clipMetadataHandler = null;

  const safeImage = (value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" ? url.href : null;
    } catch { return null; }
  };

  const stopClip = () => {
    clipRequest += 1;
    if (shortVideo) {
      if (clipMetadataHandler) {
        shortVideo.removeEventListener("loadedmetadata", clipMetadataHandler);
        clipMetadataHandler = null;
      }
      shortVideo.ontimeupdate = null;
      shortVideo.pause();
      if (clipHls) { clipHls.destroy(); clipHls = null; }
      shortVideo.removeAttribute("src");
      shortVideo.load();
      shortVideo.hidden = true;
    }
  };

  const durationLabel = (seconds) => {
    const n = Math.floor(Number(seconds));
    if (!Number.isFinite(n) || n <= 0) return "Full episode";
    const h = Math.floor(n / 3600);
    const m = Math.floor((n % 3600) / 60);
    return h ? h + "h " + m + "m" : m + " min";
  };

  function renderFullVideos() {
    if (!fullList) return;
    if (!fullEpisodes.length) {
      fullList.innerHTML = '<div class="meta">No full videos have been published yet. Episodes will appear here when licensed source videos are ready.</div>';
      return;
    }
    const q = (document.getElementById("full-q")?.value || "").trim().toLowerCase();
    const rows = fullEpisodes.filter((e) => (e.drama_title + " " + e.title + " " + e.drama_genre).toLowerCase().includes(q));
    fullList.innerHTML = rows.map((e) => {
      const poster = safeImage(e.poster_url);
      const background = poster ? 'url("' + poster + '") center/cover' : "linear-gradient(160deg,#34230b,#09090d)";
      return '<article class="full-episode">' +
        '<div class="full-poster" style="background:' + background + '"><span>' + esc(e.drama_title) + '</span></div>' +
        '<div class="full-info"><b>' + esc(e.drama_title) + ' · E' + e.episode_number + '</b>' +
        '<small>' + esc(e.title || ("Episode " + e.episode_number)) + '</small>' +
        '<small>' + durationLabel(e.duration_seconds) + ' · ' + (e.is_free ? "Free episode" : Number(e.coin_cost) + " coins") + '</small></div>' +
        '<button class="full-watch" type="button" data-full-episode="' + esc(e.id) + '">Watch</button></article>';
    }).join("") || '<div class="meta">No episodes match your search.</div>';
    fullList.querySelectorAll("[data-full-episode]").forEach((button) => {
      button.addEventListener("click", () => watchEpisodeById(button.dataset.fullEpisode, 0));
    });
  }

  function renderShorts() {
    const clip = clips[clipIndex];
    const stage = document.getElementById("sbg");
    const caption = document.getElementById("cap");
    const label = document.getElementById("sep");
    if (!clip) {
      stopClip();
      if (caption) caption.textContent = "APEX Drama Shorts";
      if (label) label.textContent = "No published short clips";
      if (stage) stage.style.background = "linear-gradient(160deg,#241a0a,#08080c)";
      if (shortMessage) {
        shortMessage.hidden = false;
        shortMessage.textContent = "No short clips have been published yet. Clips will appear here when their original episode videos are ready. No videos have been uploaded.";
      }
      return;
    }
    if (stage) {
      const backdrop = safeImage(clip.drama.backdrop_url);
      stage.style.background = backdrop ? 'url("' + backdrop + '") center/cover' : "linear-gradient(160deg,#241a0a,#08080c)";
    }
    if (caption) caption.textContent = clip.title || clip.description || clip.drama.title;
    if (label) label.textContent = clip.drama.title + " · E" + clip.episode.episode_number;
    void playClip(clip);
  }

  async function entitled(episode) {
    const user = api?.user;
    if (!user) return false;
    if (episode.is_free) return true;
    const { data, error } = await supabase.from("episode_unlocks")
      .select("episode_id").eq("user_id", user.id).eq("episode_id", episode.id).maybeSingle();
    if (error) throw error;
    return !!data;
  }

  async function playClip(clip) {
    stopClip();
    const request = clipRequest;
    if (!shortVideo || !shortMessage) return;
    shortMessage.hidden = false;
    if (!api?.user) {
      shortMessage.textContent = "Sign in to watch this short clip. The original episode remains linked below.";
      return;
    }
    try {
      if (!await entitled(clip.episode)) {
        if (request === clipRequest) shortMessage.textContent = "Unlock the original episode to watch this clip.";
        return;
      }
      if (request !== clipRequest) return;
      const { data, error } = await supabase.functions.invoke("stream-playback", {
        body: { episode_id: clip.episode_id }
      });
      if (request !== clipRequest) return;
      if (error) throw error;
      if (!data?.playback_url) throw new Error("Source episode video is not available.");
      let clipStarted = false;
      const begin = () => {
        if (request !== clipRequest || clipStarted) return;
        clipStarted = true;
        if (clipMetadataHandler) {
          shortVideo.removeEventListener("loadedmetadata", clipMetadataHandler);
          clipMetadataHandler = null;
        }
        const start = Math.max(0, Number(clip.start_seconds) || 0);
        const end = Math.max(start, Number(clip.end_seconds) || start);
        try { shortVideo.currentTime = start; } catch { /* Browser will seek when media becomes seekable. */ }
        shortVideo.hidden = false;
        shortMessage.hidden = true;
        shortVideo.muted = true;
        shortVideo.play().catch(() => {
          if (request !== clipRequest) return;
          shortMessage.hidden = false;
          shortMessage.textContent = "Tap Play / Pause to start this clip.";
        });
        shortVideo.ontimeupdate = () => {
          if (request !== clipRequest) return;
          if (shortVideo.currentTime >= end) {
            shortVideo.pause();
            shortMessage.hidden = false;
            shortMessage.textContent = "Clip finished. Watch the full episode to continue.";
          }
        };
      };
      clipMetadataHandler = begin;
      shortVideo.addEventListener("loadedmetadata", clipMetadataHandler, { once: true });
      if (window.Hls?.isSupported()) {
        clipHls = new window.Hls({ enableWorker: true, lowLatencyMode: false });
        clipHls.loadSource(data.playback_url);
        clipHls.attachMedia(shortVideo);
        clipHls.on(window.Hls.Events.MANIFEST_PARSED, () => {
          if (request === clipRequest && shortVideo.readyState >= 1) begin();
        });
        clipHls.on(window.Hls.Events.ERROR, (_event, info) => {
          if (request === clipRequest && info.fatal) {
            shortMessage.hidden = false;
            shortMessage.textContent = "Short clip playback failed.";
          }
        });
      } else {
        shortVideo.src = data.playback_url;
      }

    } catch (error) {
      if (request !== clipRequest) return;
      shortMessage.hidden = false;
      shortMessage.textContent = "The source episode video is not ready or could not be loaded.";
      console.warn("Short clip playback failed", error);
    }
  }

  async function watchEpisodeById(episodeId, startSeconds) {
    const episode = fullEpisodes.find((e) => e.id === episodeId)
      || clips.find((c) => c.episode_id === episodeId)?.episode;
    if (!episode) return window.toast?.("Source episode is not available.");
    const dramaIndex = D.findIndex((d) => d.id === episode.drama_id);
    if (dramaIndex < 0) return window.toast?.("Drama catalog is still loading.");
    stopClip();
    const loaded = await window.watch(dramaIndex);
    if (loaded === false) return;
    await window.pick(episode.episode_number, Math.max(0, Number(startSeconds) || 0));
  }

  window.watchEpisodeById = watchEpisodeById;
  window.watchClipEpisode = () => {
    const clip = clips[clipIndex];
    if (clip) void watchEpisodeById(clip.episode_id, clip.start_seconds);
  };
  window.toggleShortPlayback = () => {
    if (!shortVideo || shortVideo.hidden) return;
    if (shortVideo.paused) shortVideo.play().catch(() => window.toast?.("Clip playback could not start."));
    else shortVideo.pause();
  };
  window.advanceShortClip = (direction = 1) => {
    if (!clips.length) return;
    clipIndex = Math.max(0, Math.min(clips.length - 1, clipIndex + (direction > 0 ? 1 : -1)));
    renderShorts();
  };
  window.renderShorts = renderShorts;
  window.renderShortClipFeed = renderShorts;
  window.renderFullVideos = renderFullVideos;
  window.apexShorts = { stop: stopClip };

  async function loadFeeds() {
    const request = ++feedLoadRequest;
    if (!publicFeed || !supabase) return false;
    try {
      // full_video_feed is SECURITY INVOKER and joins episode_media.
      // Query it through the signed-in client: anon has no SELECT grant on
      // episode_media. Keep public clip metadata independent so a full-feed
      // permission error cannot suppress the Shorts feed.
      const fullQuery = api?.user
        ? supabase.from("full_video_feed").select("*").order("created_at", { ascending: false }).limit(100)
        : Promise.resolve({ data: [], error: null });
      const clipQuery = publicFeed.from("short_clips")
        .select("id,episode_id,title,description,thumbnail_url,start_seconds,end_seconds,created_at")
        .eq("is_published", true).order("created_at", { ascending: false }).limit(100);
      const [fullResult, clipResult] = await Promise.all([fullQuery, clipQuery]);
      if (request !== feedLoadRequest) return false;
      if (fullResult.error) {
        console.warn("Full video feed unavailable", fullResult.error);
        fullEpisodes = [];
      } else fullEpisodes = fullResult.data || [];
      if (clipResult.error) throw clipResult.error;
      const clipRows = clipResult.data || [];
      if (clipRows.length) {
        const ids = [...new Set(clipRows.map((c) => c.episode_id))];
        const { data: episodes, error } = await publicFeed.from("episodes")
          .select("id,drama_id,episode_number,title,coin_cost,is_free,duration_seconds,drama:dramas!inner(id,title,genre,poster_url,backdrop_url)")
          .in("id", ids).eq("is_published", true);
        if (error) throw error;
        if (request !== feedLoadRequest) return false;
        const byId = new Map((episodes || []).map((e) => [e.id, e]));
        clips = clipRows.map((clip) => {
          const episode = byId.get(clip.episode_id);
          return episode ? { ...clip, episode, drama: episode.drama } : null;
        }).filter(Boolean);
      } else clips = [];
      if (request !== feedLoadRequest) return false;
      renderFullVideos();
      renderShorts();
      return true;
    } catch (error) {
      if (request !== feedLoadRequest) return false;
      console.error("Shorts feed unavailable", error);
      clips = [];
      fullEpisodes = [];
      renderFullVideos();
      renderShorts();
      if (shortMessage) {
        shortMessage.hidden = false;
        shortMessage.textContent = "Could not load Shorts. Check your connection.";
      }
      return false;
    }
  }

  window.refreshVideoFeeds = loadFeeds;
  document.getElementById("full-q")?.addEventListener("input", renderFullVideos);
  shortVideo?.addEventListener("click", window.toggleShortPlayback);
  if (api?.supabase && publicFeed) void loadFeeds();
})();