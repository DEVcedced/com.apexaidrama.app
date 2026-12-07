// APEX AI DRAMA - Supabase helper.
// Load BEFORE this file in index.html (pinned version):
// <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js"></script>
// <script src="apex-supabase.js"></script>

const SB_URL = "https://uarpktaryzqiopuzhegu.supabase.co";
const SB_KEY = "sb_publishable_faBR8jlsYc_OPgLadHyVjw_7KwrP2Z8"; // publishable key: safe in the app. NEVER put a secret/service_role key here.
const sb = supabase.createClient(SB_URL, SB_KEY);

const Apex = {
  async signUp(email, password, name) {
    const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name } } });
    if (error) throw error;
    return data.user;
  },
  async signIn(email, password) {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data.user;
  },
  signOut: () => sb.auth.signOut(),
  async session() { return (await sb.auth.getSession()).data.session; },
  async wallet() {
    const { data, error } = await sb.from("profiles").select("name,coins,bonus,streak,last_checkin").single();
    if (error) throw error;
    return data;
  },
  async earnShort(dramaId, ep) {           // +2 coins, once per short, checked on the server
    const { data, error } = await sb.rpc("earn_coins", { p_key: dramaId + "-" + ep });
    if (error) throw error;
    return data;                            // new coin balance
  },
  async unlock(dramaId, ep) {              // costs 50 coins
    const { data, error } = await sb.rpc("unlock_episode", { p_drama: dramaId, p_ep: ep });
    if (error) throw error;
    return data;
  },
  async checkin() {
    const { data, error } = await sb.rpc("daily_checkin");
    if (error) throw error;
    return data;                            // coins earned today
  },
  async myList() {
    const { data } = await sb.from("my_list").select("drama_id");
    return (data || []).map(r => r.drama_id);
  },
  async toggleList(dramaId, on) {
    const { data: { user } } = await sb.auth.getUser();
    return on
      ? sb.from("my_list").upsert({ user_id: user.id, drama_id: dramaId })
      : sb.from("my_list").delete().eq("drama_id", dramaId);
  },
  async profiles() { return (await sb.from("sub_profiles").select("*").order("id")).data || []; },
  async addProfile(name, emoji, color) {
    const { data: { user } } = await sb.auth.getUser();
    return sb.from("sub_profiles").insert({ user_id: user.id, name, emoji, color });
  },
};
