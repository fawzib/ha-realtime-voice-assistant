// Realtime Voice Assistant uses the signed-in user's normal Assist pipeline and TTS URL.
const optionsPath = "config/config_entries/options/flow";
const sharedLabels = {
  voice: "Voice",
  reply_language: "Reply language",
  access: "Device access",
  speed: "Playback speed (×)",
  max_tokens: "Requested max tokens",
  temperature: "Temperature",
  top_p: "Top P",
  prompt: "System instructions and personality",
  speech_prompt: "Speech and pronunciation",
};

// Browser-only preferences. Keep the bounds with their defaults so that saved
// preferences can be checked before they affect microphone capture.
const localFields = {
  silence: {label:"End after silence (ms)", default:620, min:100, max:3000},
  duration: {label:"Recording limit (s)", default:30, min:3, max:35},
  speech: {label:"Speech detection (ms)", default:85, min:20, max:350},
  interrupt: {label:"Interruption detection (ms)", default:140, min:20, max:350},
  startLevel: {label:"Speech threshold", default:0.019, min:0.001, max:0.2, step:0.001},
  interruptLevel: {label:"Interruption threshold", default:0.042, min:0.001, max:0.3, step:0.001},
  quietLevel: {label:"Silence threshold", default:0.012, min:0.001, max:0.2, step:0.001},
  timeout: {label:"Assist timeout (s)", default:90, min:10, max:300},
  sampleRate: {label:"Microphone stream rate", default:16000, rates:[16000,24000,44100,48000]},
  echoCancellation: {label:"Echo cancellation", default:true},
  noiseSuppression: {label:"Noise suppression", default:true},
  autoGainControl: {label:"Automatic gain control", default:true},
};

function preferences(saved = {}) {
  const prefs = {};
  for(const [name, field] of Object.entries(localFields)){
    const value = saved?.[name];
    const valid = field.rates ? field.rates.includes(value) :
      typeof field.default === "boolean" ? typeof value === "boolean" :
      Number.isFinite(value) && value >= field.min && value <= field.max &&
      Math.abs(value / (field.step || 1) - Math.round(value / (field.step || 1))) < 1e-6;
    prefs[name] = valid ? value : field.default;
  }
  return prefs;
}

function addControl(container, name, label, value, spec) {
  const row = document.createElement("label");
  row.textContent = label;
  const input = document.createElement(spec.select ? "select" : spec.text ? "textarea" : "input");
  input.name = name;
  if(spec.boolean){
    input.type = "checkbox";
    input.checked = value;
    row.className = "toggle";
  }else{
    if(spec.select){
      for(const option of spec.select.options)input.add(new Option(option.label, option.value));
    }else if(spec.number){
      const {min, max, step = 1} = spec.number;
      Object.assign(input, {type:"number", min, max, step, required:true});
      input.title = min+" – "+max;
    }else{
      input.rows = 4;
    }
    input.value = value;
    if(!spec.number)row.className = "wide";
  }
  row.append(input);
  container.append(row);
}

function readControls(container) {
  const values = {};
  for(const input of container.querySelectorAll("[name]")){
    values[input.name] = input.type === "checkbox" ? input.checked :
      input.type === "number" ? input.valueAsNumber :
      input.name === "sampleRate" ? Number(input.value) : input.value;
  }
  return values;
}

const template = document.createElement("template");
template.innerHTML = `
<style>
:host{display:block;height:100vh;height:100dvh;overflow:hidden;color:var(--primary-text-color);background:var(--primary-background-color);--accent:#126fce;--muted:var(--secondary-text-color)}
*{box-sizing:border-box}button,input{font:inherit;color:inherit}button{display:inline-flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;background:none;border:none;padding:10px;border-radius:24px;min-height:42px}button:hover{background:var(--secondary-background-color)}button:focus-visible,input:focus-visible{outline:2px solid var(--primary-color)}
main{height:100%;min-height:0;display:flex;flex-direction:column}header,form,.row{display:flex;align-items:center;gap:8px}header{padding:8px 14px;background:var(--card-background-color);border-bottom:1px solid var(--divider-color)}header{padding-top:max(8px,env(safe-area-inset-top))}header strong{flex:1;font-size:19px}header button{font-size:14px}
main{container-type:inline-size}
#quick{display:flex;gap:8px;padding:0;border:0;margin:0;min-width:0}
#quick label{position:relative;display:grid;grid-template-columns:1fr auto;align-items:center;column-gap:10px;padding:4px 10px;border:1px solid var(--divider-color);border-radius:12px;font-size:12px;line-height:1.35;color:var(--muted)}
#quick label:hover{background:var(--secondary-background-color)}
#quick label:focus-within{outline:2px solid var(--primary-color)}
#quick span{grid-column:1;font-size:14px;color:var(--primary-text-color);font-weight:500}
#quick ha-icon{grid-area:1/2/3/3;--mdc-icon-size:18px}
#quick select{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;font-size:16px}
#quick:disabled{opacity:.5}#quick:disabled select{cursor:default}
@container(max-width:760px){
  header{flex-wrap:wrap}
  #quick{order:1;width:100%;margin-top:4px}
  #quick label{flex:1}
}
section,footer{width:min(100%,760px);margin:0 auto;padding:16px}section{flex:1;overflow:auto;min-height:0;scrollbar-width:thin}
#intro{text-align:center;padding-top:clamp(12px,10vh,120px)}#wave{display:flex;align-items:center;justify-content:center;gap:5px;height:86px}i{background:linear-gradient(#46cabe,#3478eb);width:7px;border-radius:5px}
h2{font-size:26px;letter-spacing:-.6px;margin:16px 0 8px}p{font-size:15px;line-height:1.55;color:var(--muted);max-width:355px;margin:0 auto}
article{margin:0 0 18px;max-width:91%;width:fit-content;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}
.user{margin-left:auto;background:var(--accent);color:white;padding:10px 16px;border-radius:20px 20px 4px 20px}
.answer{background:var(--card-background-color);border:1px solid var(--divider-color);padding:13px 18px;border-radius:4px 20px 20px}
small{display:block;font-size:12px;color:var(--muted);white-space:normal;font-variant-numeric:tabular-nums;margin-top:8px}
footer{flex:none;padding-bottom:max(18px,env(safe-area-inset-bottom))}.row{margin:0 0 12px;flex-wrap:wrap}
#status{font-size:14px;flex:1;color:var(--muted);min-width:82px}
#mic-warning{display:flex;align-items:flex-start;gap:10px;margin-bottom:12px;padding:10px 12px;border-radius:12px;background:color-mix(in srgb,var(--warning-color,#ff9800) 12%,var(--card-background-color));font-size:14px;line-height:1.45}
#mic-warning ha-icon{flex:none;color:var(--warning-color,#ff9800)}
#mic{background:var(--card-background-color);border:1px solid var(--divider-color);font-size:14px;padding:9px 15px}#mic[aria-pressed=true]{background:#08786c;color:white}
form{padding:6px;background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:28px}input{min-width:0;flex:1;font-size:16px;border:0;background:none;padding:8px}#send{background:var(--accent);color:white}#stop{color:var(--error-color)}
[hidden]{display:none!important}ha-icon{--mdc-icon-size:21px}
dialog{padding:0;border:1px solid var(--divider-color);border-radius:20px;width:min(540px,96vw);max-width:96vw;max-height:92dvh;background:var(--card-background-color);color:inherit;box-shadow:0 12px 60px #0003}
dialog::backdrop{background:#08182b70}
#preferences{padding:0;border:0;border-radius:0;display:flex;flex-direction:column;align-items:stretch;gap:0;max-height:90dvh}
#preferences h2{margin:0;font-size:21px}
.settings-title,.actions{display:flex;align-items:center;gap:8px;padding:10px 18px}
.settings-title h2{flex:1}
#scopes{display:flex;padding:0 18px 12px;gap:6px;border-bottom:1px solid var(--divider-color)}
#scopes button{flex:1;font-size:14px;font-weight:500}
#scopes [aria-pressed=true],#save{color:white;background:var(--accent)}
#fields{overflow:auto;overscroll-behavior:contain;padding:16px 20px;min-height:0}
dialog p{max-width:none;margin:0 0 12px;font-size:14px}
dialog h3{font-size:16px;margin:0 0 6px}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
dialog label{display:flex;flex-direction:column;gap:6px;font-size:14px;line-height:1.35;justify-content:end}
dialog input,dialog textarea,dialog select{font:inherit;font-size:16px;flex:none;padding:10px;color:inherit;background:var(--primary-background-color);border:1px solid var(--divider-color);border-radius:10px;width:100%;min-width:0}
dialog textarea{resize:vertical;line-height:1.4}
dialog .wide,.toggle{grid-column:1/-1}
.toggle{flex-direction:row;justify-content:space-between;align-items:center;min-height:32px}
.toggle input{width:20px;height:20px;accent-color:var(--accent)}
#defaults{margin-top:10px;color:var(--primary-color)}
.actions{border-top:1px solid var(--divider-color);justify-content:flex-end}
#save{padding-inline:20px}
button:disabled{opacity:.5;cursor:default}
#settings-error{color:var(--error-color);padding:0 20px}
#settings-error:empty{display:none}
@container(max-width:480px){header strong{font-size:16px;text-wrap:balance}#reset{font-size:0;gap:0}}
@media(max-width:400px){header{padding-inline:6px;gap:0}header button{padding-inline:7px}.grid{gap:12px 8px}#fields{padding:14px}#scopes{padding-inline:10px}}
</style>
<main>
<header><ha-menu-button></ha-menu-button><strong>Realtime Voice Assistant</strong>
<fieldset id="quick" hidden aria-label="Shared assistant settings">
  <label>Voice<span aria-hidden="true"></span><ha-icon icon="mdi:chevron-down"></ha-icon><select name="voice"></select></label>
  <label>Device access<span aria-hidden="true"></span><ha-icon icon="mdi:chevron-down"></ha-icon><select name="access"></select></label>
</fieldset>
<button id="reset" aria-label="New chat" title="New chat"><ha-icon icon="mdi:plus"></ha-icon>New chat</button>
<button id="settings" aria-label="Realtime Voice Assistant settings" title="Settings" aria-haspopup="dialog"><ha-icon icon="mdi:cog-outline"></ha-icon></button></header>
<section aria-label="Conversation">
<div id="intro"><div id="wave" aria-hidden="true"></div><h2>How can I help?</h2>
<p>Type a message or turn on hands-free mode. Speak over a reply to interrupt it. Headphones help prevent echo.</p></div>
</section>
<footer>
<div id="mic-warning" role="note" hidden>
  <ha-icon icon="mdi:microphone-off-outline" aria-hidden="true"></ha-icon>
  <span><strong>Hands-free is disabled.</strong> Your browser blocks microphone access on unsecured connections. Open Home Assistant over HTTPS.</span>
</div>
<div class="row"><button id="mic" aria-pressed="false"><ha-icon icon="mdi:microphone"></ha-icon><span>Hands-free</span></button><span role="status" id="status">Ready</span><button id="stop" hidden><ha-icon icon="mdi:stop-circle-outline"></ha-icon>Stop</button></div>
<form><button id="upload" type="button" title="Send recorded audio to Assist" aria-label="Send recorded audio to Assist"><ha-icon icon="mdi:paperclip"></ha-icon></button><input hidden type="file" id="file" accept="audio/*"><input id="text" autocomplete="off" aria-label="Message" placeholder="Type a message"><button id="send" aria-label="Send"><ha-icon icon="mdi:arrow-up"></ha-icon></button></form>
</footer></main>
<dialog aria-labelledby="settings-title">
<form id="preferences" novalidate>
  <div class="settings-title"><h2 id="settings-title">Realtime Voice Assistant settings</h2>
    <button id="close" type="button" aria-label="Close settings"><ha-icon icon="mdi:close"></ha-icon></button>
  </div>
  <div id="scopes">
    <button type="button" id="shared-tab">Assistant</button>
    <button type="button" id="local-tab">This browser</button>
  </div>
  <div id="fields">
    <div id="shared">
      <h3 id="summary">Amazon Nova 2.5 Sonic</h3>
      <p>Changes apply to everyone using this integration and start fresh conversations. <span id="voice-note">Choose a voice that supports the reply language.</span></p>
      <p id="loading" role="status">Loading settings…</p>
      <div class="grid" id="assistant-fields"></div>
    </div>
    <div id="local">
      <p id="admin-note" hidden>Only administrators can edit shared assistant settings.</p>
      <h3>Hands-free and Assist</h3>
      <p>Lower thresholds detect quieter sounds. Shorter detection times respond faster. Assist converts the microphone stream to 16 kHz.</p>
      <div class="grid" id="browser-fields"></div>
      <button id="defaults" type="button">Restore browser defaults</button>
    </div>
  </div>
  <p id="settings-error" role="alert"></p>
  <div class="actions"><button type="button" id="cancel">Cancel</button><button id="save">Save changes</button></div>
</form>
</dialog>
`;

function newConversationId() {
  // Assist accepts opaque IDs. LAN HTTP exposes getRandomValues but not randomUUID.
  if(crypto.randomUUID)return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

class RealtimeVoiceAssistant extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode:"open"}).append(template.content.cloneNode(true));
    const q = this.q = s=>this.shadowRoot.querySelector(s);
    for(const height of [13,28,46,24,58,81,39,63,32,50,24,13]){
      const bar=document.createElement("i"); bar.style.height=height+"px"; q("#wave").append(bar);
    }
    this.cid = newConversationId();
    if(!window.isSecureContext){
      q("#mic-warning").hidden = false;
      q("#mic").disabled = true;
      q("#mic").setAttribute("aria-describedby", "mic-warning");
      q("#intro p").textContent = "Type a message or attach a recording.";
    }
    this.prefs = preferences();
    q("#quick").onchange = ({target})=>{
      const {name, value} = target;
      target.value = this.config[name];
      if(this.h?.user?.is_admin && value!==target.value)this.openSettings(name, value);
    };
    q("#settings").onclick = ()=>this.openSettings();
    q("#close").onclick = q("#cancel").onclick = ()=>this.closeSettings();
    q("dialog").oncancel = e=>{
      e.preventDefault();
      if(!this.edit?.saving)this.closeSettings();
    };
    q("#shared-tab").onclick = ()=>this.showScope(true);
    q("#local-tab").onclick = ()=>this.showScope(false);
    q("#defaults").onclick = ()=>this.localControls(preferences());
    q("#preferences").onsubmit = e=>{
      e.preventDefault();
      this.saveSettings();
    };
    q("form").onsubmit = e=>{
      e.preventDefault();
      const text=q("#text").value.trim();
      if(!text)return;
      q("#text").value="";
      this.start(text);
    };
    q("#reset").onclick=()=>this.newChat();
    q("#mic").onclick=()=>this.mic ? this.micOff() : this.micOn();
    q("#stop").onclick=()=>this.stop();
    q("#upload").onclick=()=>q("#file").click();
    q("#file").onchange=async e=>{
      const file=e.target.files[0];e.target.value="";
      if(!file)return;
      if(file.size>6000000)return this.status("Choose a clip under 6 MB");
      try{
        await this.enable();
        const buf=await this.ctx.decodeAudioData(await file.arrayBuffer());
        if(buf.duration>30)return this.status("Choose a clip under 30 seconds");
        const offline=new OfflineAudioContext(1,Math.ceil(16000*(buf.duration+1)),16000);
        const source=offline.createBufferSource();source.buffer=buf;source.connect(offline.destination);source.start(.2);
        const audio=(await offline.startRendering()).getChannelData(0);
        if(!this.isConnected||!this.h||this.edit)return;
        const t=this.start("");
        for(let i=0;i<audio.length;i+=640)this.push(t,this.pcm(audio.subarray(i,i+640),16000));
        this.endInput(t);
      }catch{this.status("Unable to read that recording");}
    };
    this.lost=()=>{this.chat=null;this.micOff();if(this.turn)this.stop("Connection lost. Check device state before retrying.");};
    this.hide=()=>{if(document.hidden)this.micOff();};
  }
  newChat(){
    this.micOff();this.stop();this.releaseChat();this.cid=newConversationId();
    this.shadowRoot.querySelectorAll("article").forEach(a=>a.remove());
    this.q("#intro").hidden=false; this.ready();
  }
  showScope(shared){
    this.q("#shared").hidden = !shared;
    this.q("#local").hidden = shared;
    this.q("#shared-tab").setAttribute("aria-pressed", shared);
    this.q("#local-tab").setAttribute("aria-pressed", !shared);
    this.q("#fields").scrollTop = 0;
  }
  localControls(prefs){
    const container = this.q("#browser-fields");
    container.replaceChildren();
    for(const [name, field] of Object.entries(localFields)){
      const spec = field.rates ? {select:{options:field.rates.map(rate=>({value:rate, label:rate+" Hz"}))}} :
        typeof field.default === "boolean" ? {boolean:true} : {number:field};
      addControl(container, name, field.label, prefs[name], spec);
    }
  }
  cancelOptions(edit){
    if(edit?.flow && !edit.saving){
      edit.h.callApi("DELETE", optionsPath+"/"+edit.flow).catch(()=>{});
      edit.flow = null;
    }
  }
  closeSettings(){
    this.cancelOptions(this.edit);
    this.edit = null;
    this.q("dialog").close();
    this.q("#assistant-fields").replaceChildren();
  }
  async openSettings(name, value){
    if(!this.h?.user || this.edit || this.turn)return;
    this.micOff();
    const q = this.q;
    const change = name && {[name]:value};
    const edit = this.edit = {h:this.h, storageKey:this.storageKey, change};
    const admin = this.h.user.is_admin;
    q("#settings-title").textContent = change ? "Change "+sharedLabels[name].toLowerCase()+"?" : "Realtime Voice Assistant settings";
    q("#summary").textContent = change ? this.config.choices[name][value] : "Amazon Nova 2.5 Sonic";
    q("#voice-note").hidden = name==="access";
    q("#settings-error").textContent = "";
    q("#scopes").hidden = !admin || !!change;
    q("#admin-note").hidden = admin;
    q("#save").disabled = !!change;
    q("#loading").textContent = "Loading settings…";
    q("#loading").hidden = false;
    if(change)q("#browser-fields").replaceChildren();
    else this.localControls(this.prefs);
    this.showScope(admin);
    q("dialog").showModal();
    if(!admin)return;
    try{
      const flow = await edit.h.callApi("POST", optionsPath, {handler:this.config.entry_id});
      edit.flow = flow.flow_id;
      if(this.edit !== edit)return this.cancelOptions(edit);
      if(flow.type !== "form" || flow.step_id !== "init" || !edit.flow)throw Error();
      const container = q("#assistant-fields");
      const initial = {};
      for(const [key, label] of Object.entries(sharedLabels)){
        const field = flow.data_schema.find(field=>field.name===key);
        const value = field.default ?? field.description?.suggested_value ?? "";
        initial[key] = value;
        if(!change && key!=="voice" && key!=="access")addControl(container, key, label, value, field.selector);
      }
      edit.initial = initial;
      q("#save").disabled = false;
      q("#loading").hidden = true;
    }catch{
      if(this.edit !== edit)return;
      this.cancelOptions(edit);
      q("#assistant-fields").replaceChildren();
      q("#loading").textContent = "Couldn’t load assistant settings. Close and reopen to retry."+
        (change ? "" : " Browser settings are still available.");
    }
  }
  async saveSettings(){
    const q = this.q, edit = this.edit;
    if(!edit || edit.saving)return;
    const error = q("#settings-error");
    error.textContent = "";
    const local = readControls(q("#browser-fields"));
    const shared = {...edit.initial, ...readControls(q("#assistant-fields")), ...edit.change};
    const changed = edit.initial && Object.keys(shared).some(k=>shared[k]!==edit.initial[k]);
    const timeout = q('[name="timeout"]');
    timeout?.setCustomValidity(local.timeout <= local.duration ? "Allow more time than the recording limit." : "");
    const invalid = q("#preferences :invalid");
    if(invalid){
      this.showScope(q("#shared").contains(invalid));
      invalid.reportValidity();
      return;
    }
    edit.saving = true;
    const form = q("#preferences");
    form.inert = true;
    q("#save").textContent = "Saving…";
    try{
      if(changed){
        if(!edit.flow)throw Error();
        const result = await edit.h.callApi("POST", optionsPath+"/"+edit.flow, shared);
        if(result.type === "abort"){
          edit.flow = null;
          error.textContent = "Settings changed elsewhere. Reopen settings to load the latest values.";
          return;
        }
        if(result.type !== "create_entry")throw Error();
        edit.flow = null;
        edit.initial = shared;
        if(this.edit===edit){
          this.panel = {config:{...this.config, voice:shared.voice, access:shared.access}};
          this.newChat();
        }
      }
      if(edit.storageKey===this.storageKey && Object.keys(local).some(k=>local[k]!==this.prefs[k])){
        try{
          localStorage.setItem(edit.storageKey, JSON.stringify(local));
          this.prefs = local;
        }catch{
          error.textContent = (changed ? "Assistant saved. " : "")+"Browser storage unavailable. Check site permissions.";
          return;
        }
      }
      edit.saving = false;
      if(this.edit===edit)this.closeSettings();
    }catch{
      error.textContent = "Couldn’t save assistant settings. Reopen settings to check the saved values.";
    }finally{
      edit.saving = false;
      form.inert = false;
      q("#save").textContent = "Save changes";
      if(this.edit!==edit)this.cancelOptions(edit);
    }
  }
  set narrow(n){this.q("ha-menu-button").narrow=n;}
  set hass(h){
    if(this.h?.connection!==h.connection){
      this.releaseChat();
      this.h?.connection.removeEventListener("disconnected",this.lost);
      h.connection.addEventListener("disconnected",this.lost);
    }
    const key = h.user && "realtime-voice-assistant.preferences."+h.user.id;
    if(this.storageKey!==key){
      this.micOff();
      this.closeSettings();
      this.storageKey = key;
      try{this.prefs = preferences(JSON.parse(localStorage.getItem(key)));}
      catch{this.prefs = preferences();}
    }
    const roleChanged = this.h?.user?.is_admin !== h.user?.is_admin;
    this.h=h; this.q("ha-menu-button").hass=h;
    if(roleChanged && this.config)this.updateHeader();
  }
  set panel({config}){
    this.config = config;
    this.updateHeader();
  }
  updateHeader(){
    const config = this.config;
    const quick = this.q("#quick");
    quick.hidden = !this.h?.user?.is_admin || !config.choices;
    if(!quick.hidden){
      for(const select of quick.elements){
        const {name} = select;
        const options = config.choices[name];
        if(this.choices!==config.choices){
          select.replaceChildren(...Object.entries(options).map(([value,label])=>new Option(label,value)));
        }
        select.value = config[name];
        select.title = options[select.value];
        select.parentElement.querySelector("span").textContent = name==="voice" ?
          select.title.split(" · ")[0] : {control:"Control",read:"Read-only",off:"Off"}[select.value];
      }
      this.choices = config.choices;
    }
    if(!this.turn)this.ready();
  }
  connectedCallback(){document.addEventListener("visibilitychange",this.hide);}
  disconnectedCallback(){
    this.closeSettings();
    this.releaseChat();
    document.removeEventListener("visibilitychange",this.hide);
    this.h?.connection.removeEventListener("disconnected",this.lost);
    this.h=null;
    this.micOff();this.stop();this.ctx?.close();this.ctx=null;
  }
  status(s){this.q("#status").textContent=s;}
  ready(){
    const state = this.mic ? "Listening" : "Ready";
    if(!this.q("#quick").hidden)return this.status(state);
    const voice=this.config?.voice;
    if(!voice)return this.status(state);
    this.status(state+" · "+voice.charAt(0).toUpperCase()+voice.slice(1));
  }
  async enable(){
    this.ctx??=new AudioContext({latencyHint:"interactive"});
    if(this.ctx.state!=="running")await this.ctx.resume();
  }
  scroll(){const log=this.q("section");log.scrollTop=log.scrollHeight;}
  post(cls,text){
    const el=document.createElement("article");el.className=cls;
    const span=document.createElement("span");span.textContent=text;el.append(span);
    this.q("section").append(el);this.scroll();return span;
  }
  mark(t,key){
    if(key && !(key in t.times))t.times[key]=((performance.now()-t.start)/1000).toFixed(2)+" s";
    t.info.textContent=Object.entries(t.times).map(([k,v])=>k+" "+v).join("  ·  ")+(t.interrupted?"  ·  Interrupted":"");
    this.scroll();
  }
  release(t){
    if(t.unsub){const off=t.unsub;t.unsub=null;Promise.resolve(off()).catch(()=>{});}
  }
  releaseChat(){
    if(this.chat)this.release(this.chat);
    this.chat=null;
  }
  async holdChat(){
    if(this.chat?.id===this.cid)return;
    this.releaseChat();
    const chat=this.chat={id:this.cid};
    try{
      chat.unsub=await this.h.connection.subscribeMessage(()=>{},{
        type:"realtime_voice_assistant/hold_chat",entry_id:this.config.entry_id,conversation_id:chat.id
      },{resubscribe:false,preCheck:()=>this.chat===chat});
      if(this.chat!==chat)this.release(chat);
    }catch{
      // The pipeline can still finish with Core's normal session timeout.
      if(this.chat===chat)this.chat=null;
    }
  }
  stop(error){
    this.q("#quick").disabled=this.q("#settings").disabled=false;
    const t=this.turn;this.turn=null;
    if(t){
      t.controller.abort();this.release(t);
      for(const node of t.nodes)node.stop();
      if(!t.done){t.interrupted=true;this.mark(t);}
      if(!t.reply.textContent)t.reply.textContent=error||"Stopped";
    }
    this.q("#stop").hidden=true;
    if(error)this.status(error);else this.ready();
  }
  start(text,sampleRate=16000){
    this.stop();
    this.q("#quick").disabled=this.q("#settings").disabled=true;
    this.q("#intro").hidden=true;this.q("#stop").hidden=false;
    const t=this.turn={controller:new AbortController(),start:performance.now(),times:{},nodes:new Set(),sent:[],input:!text,
      user:this.post("user",text||"Voice message"),reply:this.post("answer",""),info:document.createElement("small"),next:0};
    t.reply.parentElement.append(t.info);
    this.status(text?"Thinking…":"Hearing you…");
    this.run(t,text,sampleRate).catch(e=>{if(t===this.turn)this.stop(e.message||"Assist unavailable");});
    return t;
  }
  async run(t,text,sampleRate){
    await this.enable();
    const {pipelines}=await this.h.callWS({type:"assist_pipeline/pipeline/list"});
    const engines=this.config.engines;
    const p=pipelines.find(p=>["conversation","stt","tts"].every(k=>engines[k] && p[k+"_engine"]===engines[k]));
    if(!p)throw Error("Choose Realtime Voice Assistant for all three Assist engines");
    if(t!==this.turn)return;
    t.unsub=await this.h.connection.subscribeMessage(e=>{
      if(t!==this.turn)return;
      try{this.event(t,e.type,e.data);}catch{this.stop("Assist stream failed");}
    },{type:"assist_pipeline/run",pipeline:p.id,conversation_id:this.cid,
      start_stage:text?"intent":"stt",end_stage:"tts",input:text?{text}:{sample_rate:sampleRate},timeout:this.prefs.timeout},{resubscribe:false,preCheck:()=>this.turn===t});
    if(t!==this.turn||t.done)this.release(t);
  }
  event(t,type,d){
    if(type==="run-start"){
      if(d.conversation_id)this.cid=d.conversation_id;
      this.holdChat();
      t.id=d.runner_data.stt_binary_handler_id;
      if(t.id!=null)for(const chunk of t.sent)this.send(t,chunk);
      t.sent=[];
      this.play(t,d.tts_output.url).catch(e=>{
        if(this.turn===t){t.audioEnd=true;t.failure=e.message||"Playback failed";this.check(t);}
      });
    }else if(type==="stt-end"){
      t.input=false;t.user.textContent=d.stt_output.text;this.status("Thinking…");
    }else if(type==="intent-progress"){
      const delta=d.chat_log_delta;
      if(delta?.role)t.role=delta.role;
      if(delta?.content && t.role==="assistant"){
        t.reply.textContent+=delta.content;this.mark(t,"Text");
      }
    }else if(type==="intent-end"){
      const result=d.intent_output;
      if(result.conversation_id)this.cid=result.conversation_id;
      const final=result.response?.speech?.plain?.speech;
      if(final){t.reply.textContent=final;this.mark(t,"Text");}
    }else if(type==="error")this.stop(d.message||d.code);
    else if(type==="run-end"){
      t.done=true;this.mark(t,"Finished");this.release(t);this.check(t);
    }
  }
  check(t){
    if(t!==this.turn||!t.done||!t.audioEnd||t.nodes.size)return;
    this.turn=null;this.q("#stop").hidden=true;
    this.q("#quick").disabled=this.q("#settings").disabled=false;
    if(t.failure)this.status(t.failure);else this.ready();
  }
  async play(t,url){
    const res=await fetch(url,{signal:t.controller.signal,cache:"no-store"});
    if(!res.ok)throw Error("Audio unavailable");
    const reader=res.body.getReader();
    let carry=new Uint8Array(),rate;
    for(;;){
      const {done,value}=await reader.read();
      if(t!==this.turn)return;
      if(done)break;
      let bytes=new Uint8Array(carry.length+value.length);
      bytes.set(carry);bytes.set(value,carry.length);
      if(!rate){
        if(bytes.length<44){carry=bytes;continue;}
        const h=new DataView(bytes.buffer);
        if(h.getUint32(0)!==0x52494646 || h.getUint32(36)!==0x64617461 || h.getUint16(22,true)!==1 || h.getUint16(34,true)!==16)throw Error("Expected mono PCM WAV");
        rate=h.getUint32(24,true);bytes=bytes.subarray(44);
      }
      const n=bytes.length>>1;carry=bytes.slice(n*2);
      if(!n)continue;
      const pcm=new Int16Array(bytes.buffer,bytes.byteOffset,n);
      const b=this.ctx.createBuffer(1,n,rate),samples=b.getChannelData(0);
      for(let i=0;i<n;i++)samples[i]=pcm[i]/32768;
      const node=this.ctx.createBufferSource();node.buffer=b;node.connect(this.ctx.destination);
      node.onended=()=>{t.nodes.delete(node);node.disconnect();this.check(t);};t.nodes.add(node);
      t.next=Math.max(this.ctx.currentTime+.012,t.next);
      node.start(t.next);t.next+=b.duration;
      if(!t.times.Audio){this.status("Speaking…");this.mark(t,"Audio");}
    }
    t.audioEnd=true;
    if(!t.times.Audio)t.failure="No audio received";
    this.check(t);
  }
  pcm(src,rate,targetRate=16000){
    const step=rate/targetRate, out=new Int16Array(Math.round(src.length/step));
    for(let i=0;i<out.length;i++){
      const p=i*step,a=Math.floor(p),f=p-a;
      const sample=src[a]*(1-f)+(src[a+1]??src[a])*f;
      out[i]=Math.min(32767,Math.max(-32768,Math.round(sample*32768)));
    }
    return out;
  }
  push(t,chunk){
    if(t!==this.turn||!t.input)return;
    if(t.id==null)t.sent.push(chunk);else this.send(t,chunk);
  }
  send(t,chunk){
    const data=new Uint8Array(1+chunk.byteLength);
    data[0]=t.id;data.set(new Uint8Array(chunk.buffer,chunk.byteOffset,chunk.byteLength),1);
    this.h.connection.socket.send(data);
  }
  endInput(t){
    if(!t.input)return;
    this.push(t,new Int16Array());t.input=false;
    this.status("Thinking…");
  }
  micOff(){
    const m=this.mic;if(!m)return;
    this.mic=null;
    m.stream?.getTracks().forEach(track=>track.stop());
    m.source?.disconnect();m.processor?.disconnect();
    this.q("#mic").setAttribute("aria-pressed","false");
    this.q("#mic span").textContent="Hands-free";
    if(this.turn?.input)this.stop();
    if(!this.turn)this.ready();
  }
  async micOn(){
    const m=this.mic={pre:[],hot:0,quiet:0};
    try{
      await this.enable();
      if(m!==this.mic)return;
      const {echoCancellation,noiseSuppression,autoGainControl}=this.prefs;
      const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation,noiseSuppression,autoGainControl}});
      if(m!==this.mic){stream.getTracks().forEach(track=>track.stop());return;}
      m.stream=stream;
      stream.getAudioTracks()[0].onended=()=>this.micOff();
      m.source=this.ctx.createMediaStreamSource(stream);
      m.processor=this.ctx.createScriptProcessor(2048,1,1);
      m.processor.onaudioprocess=e=>{
        if(m!==this.mic)return;
        try{this.capture(m,e.inputBuffer.getChannelData(0),e.inputBuffer.sampleRate);}
        catch{this.micOff();this.stop("Microphone disconnected");}
      };
      m.source.connect(m.processor);m.processor.connect(this.ctx.destination);
      this.q("#mic").setAttribute("aria-pressed","true");
      this.q("#mic span").textContent="Mic on";
      if(!this.turn)this.ready();
    }catch{this.micOff();this.status("Check microphone access");}
  }
  capture(m,samples,rate){
    let sum=0;for(const v of samples)sum+=v*v;
    const rms=Math.sqrt(sum/samples.length),dt=samples.length/rate;
    const prefs=this.prefs;
    const chunk=this.pcm(samples,rate,prefs.sampleRate);
    const t=this.turn;
    if(t?.input){
      this.push(t,chunk);
      m.quiet=rms<prefs.quietLevel?m.quiet+dt:0;
      if(m.quiet*1000>prefs.silence||performance.now()-t.start>prefs.duration*1000)this.endInput(t);
      return;
    }
    m.pre.push(chunk);if((m.pre.length-1)*dt>=.36)m.pre.shift();
    const playing=t?.nodes.size>0;
    m.hot=rms>(playing?prefs.interruptLevel:prefs.startLevel)?m.hot+dt:0;
    if(m.hot*1000<(playing?prefs.interrupt:prefs.speech))return;
    const next=this.start("",prefs.sampleRate);
    for(const frame of m.pre)this.push(next,frame);
    m.hot=0;m.quiet=0;m.pre=[];
  }
}
if(!customElements.get("realtime-voice-assistant"))customElements.define("realtime-voice-assistant",RealtimeVoiceAssistant);
