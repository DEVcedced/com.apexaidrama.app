import { createClient } from "@supabase/supabase-js";
import Hls from "hls.js";
import { AdMob } from "@capacitor-community/admob";
window.supabase = { createClient };
window.Hls = Hls;
window.apexNativeAdMob = AdMob;
