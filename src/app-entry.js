import { createClient } from "@supabase/supabase-js";
import { App } from "@capacitor/app";
import Hls from "hls.js";
import { AdMob } from "@capacitor-community/admob";
window.supabase = { createClient };
window.Hls = Hls;
window.apexNativeAdMob = AdMob;
window.apexNativeApp = App;
