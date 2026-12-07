// Connects the app to Supabase (loaded after the main app script).
async function loadOnline(e){
  me=e; const w=await Apex.wallet();
  users[e]={n:w.name,p:null}; coins=w.coins; coin(0);
  streak=Math.min(w.streak,7); claimed=w.last_checkin===new Date().toISOString().slice(0,10);
  try{mylist=new Set(await Apex.myList())}catch(x){}
  try{const u=await sb.from("unlocked").select("drama_id,ep");(u.data||[]).forEach(r=>unl[r.drama_id+"-"+r.ep]=1)}catch(x){}
  try{const sp=await Apex.profiles();if(sp.length)users[e].p=sp.map(r=>[r.name,r.emoji||"😎",r.color||"#3a2a0a"])}catch(x){}
  enter(e,0); renderDays(); renderHome();
}
async function submitAuth(){
  const e=$("#ae").value.trim().toLowerCase(),p=$("#ap").value,n=$("#an").value.trim(),er=$("#aerr");
  if(!/^\S+@\S+\.\S+$/.test(e))return er.textContent="Enter a valid email.";
  if(p.length<6)return er.textContent="Password must be at least 6 characters.";
  er.textContent="Please wait…";
  try{
    if(mode=="up"){await Apex.signUp(e,p,n||e.split("@")[0]);if(!(await Apex.session())){er.textContent="Check your email to confirm, then sign in.";return}}
    else await Apex.signIn(e,p);
    er.textContent="";await loadOnline(e);
  }catch(x){er.textContent=x.message||"Something went wrong."}
}
const _lo=logout; logout=function(){Apex.signOut().catch(()=>{});_lo()};
const _pick=pick; pick=async function(n){
  if(me&&n>10&&!unl[cur+"-"+n]){
    try{coins=await Apex.unlock(cur,n);coin(0);unl[cur+"-"+n]=1;toast("Unlocked Ep "+n+" · -50 🪙")}
    catch(x){toast("Need 50 coins — watch shorts to earn");return}
  }
  _pick(n);
};
const _ci=checkin; checkin=async function(){
  if(!me)return _ci(); if(claimed)return;
  try{const r=await Apex.checkin();const w=await Apex.wallet();coins=w.coins;coin(0);streak=Math.min(w.streak,7);claimed=true;toast("+"+r+" coins!")}
  catch(x){claimed=true;toast("Already claimed today")}
  renderDays();
};
toggleList=function(){
  mylist.has(0)?mylist.delete(0):mylist.add(0);
  if(me)Apex.toggleList(0,mylist.has(0)).catch(()=>{});
  toast(mylist.has(0)?"Added to My List":"Removed");renderHome();renderProfile();
};
let eK="",eS=0;const eD={};
setInterval(async()=>{
  if(!$("#shorts").classList.contains("on")||!$("#auth").classList.contains("off"))return;
  const c=$("#sch");if(!me){c.textContent="🔒 Log in to earn coins";return}
  const k=cur+"-"+epn;if(k!=eK){eK=k;eS=0}
  if(eD[k]){c.textContent="✓ +2 coins earned";return}
  eS++;
  if(eS>=5){eD[k]=1;try{coins=await Apex.earnShort(cur,epn);coin(0);renderDbx();toast("+2 🪙 for watching")}catch(x){}c.textContent="✓ +2 coins earned"}
  else c.textContent="🪙 Watch "+(5-eS)+"s → +2";
},1000);
Apex.session().then(s=>{if(s&&s.user)loadOnline(s.user.email).catch(()=>{})}).catch(()=>{});
