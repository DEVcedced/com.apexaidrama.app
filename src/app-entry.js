import { createClient } from "@supabase/supabase-js";
import Hls from "hls.js";
import { AdMob } from "@capacitor-community/admob";
import { App } from "@capacitor/app";
window.supabase = { createClient };
window.Hls = Hls;
window.apexNativeAdMob = AdMob;
window.apexNativeApp = App;
