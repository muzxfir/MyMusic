// MyMusic: local library + private Supabase Storage sync.
const SUPABASE_URL = "https://cypfzwifcnfczjqxtqra.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_7mJP5QArah1cmXw8D2K-jw_8DxR9RmM";
const BUCKET = "music";
const DB_NAME = "mymusic-local";
const STORE = "tracks";

let db, tracks = [], currentIndex = -1, currentUrl = null, view = "all", deferredInstall = null, supabase, session = null;
const audio = document.getElementById("audio");
const $ = id => document.getElementById(id);

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, {keyPath:"id"});
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function tx(mode="readonly") { return db.transaction(STORE, mode).objectStore(STORE); }
function getAll() { return new Promise((resolve,reject)=>{const r=tx().getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);}); }
function saveTrack(track) { return new Promise((resolve,reject)=>{const r=tx("readwrite").put(track);r.onsuccess=resolve;r.onerror=()=>reject(r.error);}); }
function removeTrack(id) { return new Promise((resolve,reject)=>{const r=tx("readwrite").delete(id);r.onsuccess=resolve;r.onerror=()=>reject(r.error);}); }
function formatTime(s){if(!Number.isFinite(s))return "0:00";return `${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,"0")}`;}
function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2800);}
function safeName(name){return name.replace(/\.[^.]+$/,"").replace(/[_-]/g," ").trim()||"Unknown track";}
function setCloudStatus(message){$("cloudStatus").textContent=message;}
function escapeText(value){return String(value||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

function render(){
  const q=$("searchInput").value.toLowerCase();
  let shown=tracks.filter(t=>(t.name+" "+(t.artist||"")).toLowerCase().includes(q));
  if(view==="offline") shown=shown.filter(t=>t.offline!==false);
  $("songCount").textContent=`${shown.length} ${shown.length===1?"track":"tracks"}`;
  $("emptyState").style.display=shown.length?"none":"block";
  $("songList").innerHTML="";
  shown.forEach(t=>{
    const row=document.createElement("div");row.className="song-row";
    const cover=document.createElement("div");cover.className="song-cover";cover.textContent="♫";
    const info=document.createElement("div");info.className="song-info";
    const title=document.createElement("strong");title.textContent=t.name;
    const artist=document.createElement("small");artist.textContent=t.artist||"Your upload";
    info.append(title,artist);
    const duration=document.createElement("span");duration.className="song-duration";duration.textContent=t.duration?formatTime(t.duration):"Audio";
    const play=document.createElement("button");play.className="song-action";play.textContent="▶";play.title="Play";play.onclick=()=>playTrack(t.id);
    const del=document.createElement("button");del.className="song-action";del.textContent="⋯";del.title="Remove song";del.onclick=async()=>{if(confirm(`Remove "${t.name}" from this device?`)){await removeTrack(t.id);tracks=await getAll();render();toast("Removed from this device. Cloud copy is unchanged.");}};
    row.append(cover,info,duration,play,del);$("songList").append(row);
  });
}

async function addFiles(fileList){
  const files=[...fileList].filter(f=>f.type.startsWith("audio/")||/\.(mp3|m4a|aac|wav|ogg|flac)$/i.test(f.name));
  if(!files.length){toast("Choose an audio file first");return;}
  for(const file of files){
    const id=crypto.randomUUID?crypto.randomUUID():`${Date.now()}-${Math.random()}`;
    await saveTrack({id,name:safeName(file.name),artist:"Your upload",blob:file,type:file.type,addedAt:Date.now(),offline:true,cloudPath:null});
  }
  tracks=await getAll();render();toast(`${files.length} song(s) saved on this device. Sign in and tap Sync cloud to upload.`);
}
async function playTrack(id){
  const index=tracks.findIndex(t=>t.id===id);if(index<0)return;
  currentIndex=index;const t=tracks[index];
  if(!t.blob){toast("This track is not downloaded on this device. Tap Sync cloud.");return;}
  if(currentUrl)URL.revokeObjectURL(currentUrl);
  currentUrl=URL.createObjectURL(t.blob);audio.src=currentUrl;
  $("currentTitle").textContent=t.name;$("currentArtist").textContent=t.artist||"Your upload";
  $("currentCover").textContent="♫";audio.play().then(updatePlayButton).catch(()=>toast("Tap play to start audio"));
}
function updatePlayButton(){$("playBtn").textContent=audio.paused?"▶":"Ⅱ";}
function playNext(direction=1){if(!tracks.length)return;currentIndex=(currentIndex+direction+tracks.length)%tracks.length;playTrack(tracks[currentIndex].id);}

async function refreshSession(){
  const {data,error}=await supabase.auth.getSession();
  if(error) throw error;
  session=data.session;
  updateAuthUI();
}
function updateAuthUI(){
  $("accountBtn").textContent=session?"Sign out":"Sign in";
  setCloudStatus(session?"Cloud account connected":"Not signed in");
  $("syncBtn").disabled=!session;
  $("syncBtn").style.opacity=session?"1":".55";
}
async function signIn(email,password){
  const {data,error}=await supabase.auth.signInWithPassword({email,password});
  if(error) throw error;
  session=data.session;
  updateAuthUI();
  $("authDialog").close();
  toast("Signed in successfully");
  await syncCloud();
}
async function signOut(){
  const {error}=await supabase.auth.signOut();
  if(error) throw error;
  session=null;updateAuthUI();toast("Signed out");
}

function safeStorageName(name){return name.replace(/[^\w.\-() ]/g,"_").slice(0,100)||"audio";}
async function syncCloud(){
  if(!session){$("authDialog").showModal();toast("Sign in first to sync your music");return;}
  const uid=session.user.id;
  $("syncBtn").disabled=true;setCloudStatus("Syncing…");
  try{
    // Upload local tracks that do not have a cloud path yet.
    for(let i=0;i<tracks.length;i++){
      const t=tracks[i];
      if(t.blob&&!t.cloudPath){
        const path=`${uid}/${crypto.randomUUID()}-${safeStorageName(t.name)}.audio`;
        const {error}=await supabase.storage.from(BUCKET).upload(path,t.blob,{contentType:t.type||"application/octet-stream",upsert:false});
        if(error) throw error;
        t.cloudPath=path;await saveTrack(t);
      }
    }
    // Download cloud tracks not already present in this browser.
    const {data:files,error:listError}=await supabase.storage.from(BUCKET).list(uid,{limit:1000,sortBy:{column:"name",order:"asc"}});
    if(listError) throw listError;
    for(const file of (files||[])){
      if(!file.name || file.name===".emptyFolderPlaceholder") continue;
      const path=`${uid}/${file.name}`;
      if(tracks.some(t=>t.cloudPath===path)) continue;
      const {data:blob,error}=await supabase.storage.from(BUCKET).download(path);
      if(error) throw error;
      const displayName=file.name.replace(/^[0-9a-f-]+-/i,"").replace(/\.audio$/,"");
      await saveTrack({id:`cloud-${file.id||file.name}`,name:displayName||file.name,artist:"MyMusic Cloud",blob,type:blob.type,addedAt:Date.now(),offline:true,cloudPath:path});
    }
    tracks=await getAll();render();setCloudStatus("Cloud synced");toast("Cloud sync complete");
  }catch(error){
    console.error(error);setCloudStatus("Sync error");toast(error.message||"Cloud sync failed. Check Storage policies and login.");
  }finally{$("syncBtn").disabled=!session;}
}

$("fileInput").addEventListener("change",e=>{addFiles(e.target.files);e.target.value="";});
document.querySelector(".empty-upload").addEventListener("change",e=>{addFiles(e.target.files);e.target.value="";});
$("searchInput").addEventListener("input",render);
document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>{
  document.querySelectorAll(".nav-item").forEach(x=>x.classList.remove("active"));b.classList.add("active");
  view=b.dataset.view;$("sectionTitle").textContent=view==="all"?"All songs":view==="offline"?"Available offline":"Playlists";
  $("sectionEyebrow").textContent=view==="playlists"?"COMING SOON":"YOUR COLLECTION";
  if(view==="playlists"){$("emptyState").style.display="block";$("emptyState").querySelector("h3").textContent="Playlists are coming soon";$("emptyState").querySelector("p").textContent="Playlist management will be added in a later update.";$("emptyState").querySelector(".upload-btn").style.display="none";$("songList").innerHTML="";$("songCount").textContent="";}
  else{$("emptyState").querySelector("h3").textContent="Your library is waiting";$("emptyState").querySelector("p").textContent="Add audio files from your phone or computer to get started.";$("emptyState").querySelector(".upload-btn").style.display="inline-flex";render();}
}));
$("playBtn").onclick=()=>{if(!audio.src){if(tracks.length)playTrack(tracks[0].id);else toast("Add a song to start listening");return;}audio.paused?audio.play():audio.pause();updatePlayButton();};
$("prevBtn").onclick=()=>playNext(-1);$("nextBtn").onclick=()=>playNext(1);
audio.addEventListener("play",updatePlayButton);audio.addEventListener("pause",updatePlayButton);
audio.addEventListener("loadedmetadata",()=>{$("duration").textContent=formatTime(audio.duration);});
audio.addEventListener("timeupdate",()=>{if(audio.duration){$("seekBar").value=audio.currentTime/audio.duration*100;$("currentTime").textContent=formatTime(audio.currentTime);}});
audio.addEventListener("ended",()=>playNext(1));
$("seekBar").addEventListener("input",e=>{if(audio.duration)audio.currentTime=audio.duration*(Number(e.target.value)/100);});
$("createPlaylistBtn").onclick=()=>toast("Playlist feature is planned for the next version");
$("syncBtn").onclick=syncCloud;
$("accountBtn").onclick=async()=>{if(session){try{await signOut();}catch(e){toast(e.message);}}else $("authDialog").showModal();};
$("closeAuth").onclick=()=>$("authDialog").close();
$("authForm").addEventListener("submit",async e=>{
  e.preventDefault();
  const btn=e.submitter;btn.disabled=true;btn.textContent="Signing in…";
  try{await signIn($("authEmail").value.trim(),$("authPassword").value);}
  catch(error){toast(error.message||"Sign-in failed");}
  finally{btn.disabled=false;btn.textContent="Sign in";}
});
$("installBtn").onclick=async()=>{if(deferredInstall){deferredInstall.prompt();await deferredInstall.userChoice;deferredInstall=null;$("installBtn").hidden=true;}else toast("Use your browser menu and choose Install app / Add to Home Screen");};
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferredInstall=e;$("installBtn").hidden=false;});

(async()=>{
  try{
    if(!window.supabase?.createClient) throw new Error("Supabase library did not load");
    supabase=window.supabase.createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);
    db=await openDB();tracks=await getAll();render();
    await refreshSession();
    supabase.auth.onAuthStateChange((_event,newSession)=>{session=newSession;updateAuthUI();});
  }catch(e){console.error(e);toast("MyMusic could not start: "+e.message);}
  if("serviceWorker" in navigator && location.protocol.startsWith("http"))navigator.serviceWorker.register("./sw.js").catch(()=>{});
})();
