// Nova Live uses the signed-in user's normal Assist pipeline and TTS URL.
const template = document.createElement("template");
template.innerHTML = `
<style>
:host{display:block;height:100vh;height:100dvh;overflow:hidden;color:var(--primary-text-color);background:var(--primary-background-color);--accent:#126fce;--muted:var(--secondary-text-color)}
*{box-sizing:border-box}button,input{font:inherit;color:inherit}button{display:inline-flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;background:none;border:none;padding:10px;border-radius:24px;min-height:42px}button:hover{background:var(--secondary-background-color)}button:focus-visible,input:focus-visible{outline:2px solid var(--primary-color)}
main{height:100%;min-height:0;display:flex;flex-direction:column}header,form,.row{display:flex;align-items:center;gap:8px}header{padding:8px 14px;background:var(--card-background-color);border-bottom:1px solid var(--divider-color)}header{padding-top:max(8px,env(safe-area-inset-top))}header strong{flex:1;font-size:19px}header button{font-size:14px}
section,footer{width:min(100%,760px);margin:0 auto;padding:16px}section{flex:1;overflow:auto;min-height:0;scrollbar-width:thin}
#intro{text-align:center;padding-top:clamp(12px,10vh,120px)}#wave{display:flex;align-items:center;justify-content:center;gap:5px;height:86px}i{background:linear-gradient(#46cabe,#3478eb);width:7px;border-radius:5px}
h2{font-size:26px;letter-spacing:-.6px;margin:16px 0 8px}p{font-size:15px;line-height:1.55;color:var(--muted);max-width:355px;margin:0 auto}
article{margin:0 0 18px;max-width:91%;width:fit-content;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}
.user{margin-left:auto;background:var(--accent);color:white;padding:10px 16px;border-radius:20px 20px 4px 20px}
.answer{background:var(--card-background-color);border:1px solid var(--divider-color);padding:13px 18px;border-radius:4px 20px 20px}
small{display:block;font-size:12px;color:var(--muted);white-space:normal;font-variant-numeric:tabular-nums;margin-top:8px}
footer{flex:none;padding-bottom:max(18px,env(safe-area-inset-bottom))}.row{margin:0 0 12px;flex-wrap:wrap}
#status{font-size:14px;flex:1;color:var(--muted);min-width:82px}
#mic{background:var(--card-background-color);border:1px solid var(--divider-color);font-size:14px;padding:9px 15px}#mic[aria-pressed=true]{background:#08786c;color:white}
form{padding:6px;background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:28px}input{min-width:0;flex:1;font-size:16px;border:0;background:none;padding:8px}#send{background:var(--accent);color:white}#stop{color:var(--error-color)}
[hidden]{display:none!important}ha-icon{--mdc-icon-size:21px}
</style>
<main>
<header><ha-menu-button></ha-menu-button><strong>Nova Live</strong><button id="reset"><ha-icon icon="mdi:plus"></ha-icon>New chat</button></header>
<section aria-label="Conversation">
<div id="intro"><div id="wave" aria-hidden="true"></div><h2>Talk to Nova</h2>
<p>Type a message or turn on hands-free mode. Speak over a reply to interrupt it. Headphones help prevent echo.</p></div>
</section>
<footer>
<div class="row"><button id="mic" aria-pressed="false"><ha-icon icon="mdi:microphone"></ha-icon><span>Hands-free</span></button><span role="status" id="status">Ready</span><button id="stop" hidden><ha-icon icon="mdi:stop-circle-outline"></ha-icon>Stop</button></div>
<form><button id="upload" type="button" title="Send recorded audio to Assist" aria-label="Send recorded audio to Assist"><ha-icon icon="mdi:paperclip"></ha-icon></button><input hidden type="file" id="file" accept="audio/*"><input id="text" autocomplete="off" aria-label="Message" placeholder="Ask Nova"><button id="send" aria-label="Send"><ha-icon icon="mdi:arrow-up"></ha-icon></button></form>
</footer></main>`;

class NovaLive extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode:"open"}).append(template.content.cloneNode(true));
    const q = this.q = s=>this.shadowRoot.querySelector(s);
    for(const height of [13,28,46,24,58,81,39,63,32,50,24,13]){
      const bar=document.createElement("i"); bar.style.height=height+"px"; q("#wave").append(bar);
    }
    this.cid = crypto.randomUUID();
    q("form").onsubmit = e=>{
      e.preventDefault();
      const text=q("#text").value.trim();
      if(!text)return;
      q("#text").value="";
      this.start(text);
    };
    q("#reset").onclick=()=>{
      this.micOff();this.stop();this.cid=crypto.randomUUID();
      this.shadowRoot.querySelectorAll("article").forEach(a=>a.remove());
      q("#intro").hidden=false; this.ready();
    };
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
        if(!this.isConnected||!this.h)return;
        const t=this.start("");
        for(let i=0;i<audio.length;i+=640)this.push(t,this.pcm(audio.subarray(i,i+640),16000));
        this.endInput(t);
      }catch{this.status("Unable to read that recording");}
    };
    this.lost=()=>{this.micOff();if(this.turn)this.stop("Connection lost. Check device state before retrying.");};
    this.hide=()=>{if(document.hidden)this.micOff();};
  }
  set narrow(n){this.q("ha-menu-button").narrow=n;}
  set hass(h){
    if(this.h?.connection!==h.connection){
      this.h?.connection.removeEventListener("disconnected",this.lost);
      h.connection.addEventListener("disconnected",this.lost);
    }
    this.h=h; this.q("ha-menu-button").hass=h;}
  set panel(p){this.config=p.config; if(!this.turn)this.ready();}
  connectedCallback(){document.addEventListener("visibilitychange",this.hide);}
  disconnectedCallback(){
    document.removeEventListener("visibilitychange",this.hide);
    this.h?.connection.removeEventListener("disconnected",this.lost);
    this.h=null;
    this.micOff();this.stop();this.ctx?.close();this.ctx=null;
  }
  status(s){this.q("#status").textContent=s;}
  ready(){
    const voice=this.config?.voice||"Nova";
    this.status((this.mic?"Listening":"Ready")+" · "+voice.charAt(0).toUpperCase()+voice.slice(1));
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
  stop(error){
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
  start(text){
    this.stop();
    this.q("#intro").hidden=true;this.q("#stop").hidden=false;
    const t=this.turn={controller:new AbortController(),start:performance.now(),times:{},nodes:new Set(),sent:[],input:!text,
      user:this.post("user",text||"Voice message"),reply:this.post("answer",""),info:document.createElement("small"),next:0};
    t.reply.parentElement.append(t.info);
    this.status(text?"Thinking…":"Hearing you…");
    this.run(t,text).catch(e=>{if(t===this.turn)this.stop(e.message||"Assist unavailable");});
    return t;
  }
  async run(t,text){
    await this.enable();
    const {pipelines}=await this.h.callWS({type:"assist_pipeline/pipeline/list"});
    const engines=this.config.engines;
    const p=pipelines.find(p=>["conversation","stt","tts"].every(k=>engines[k] && p[k+"_engine"]===engines[k]));
    if(!p)throw Error("Choose Nova for all three Assist engines");
    if(t!==this.turn)return;
    t.unsub=await this.h.connection.subscribeMessage(e=>{
      if(t!==this.turn)return;
      try{this.event(t,e.type,e.data);}catch{this.stop("Assist stream failed");}
    },{type:"assist_pipeline/run",pipeline:p.id,conversation_id:this.cid,
      start_stage:text?"intent":"stt",end_stage:"tts",input:text?{text}:{sample_rate:16000},timeout:90},{resubscribe:false,preCheck:()=>this.turn===t});
    if(t!==this.turn||t.done)this.release(t);
  }
  event(t,type,d){
    if(type==="run-start"){
      if(d.conversation_id)this.cid=d.conversation_id;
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
  pcm(src,rate){
    const step=rate/16000, out=new Int16Array(Math.round(src.length/step));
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
      const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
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
    const chunk=this.pcm(samples,rate);
    const t=this.turn;
    if(t?.input){
      this.push(t,chunk);
      m.quiet=rms<.012?m.quiet+dt:0;
      if(m.quiet>.62||performance.now()-t.start>30000)this.endInput(t);
      return;
    }
    m.pre.push(chunk);if(m.pre.length*dt>.36)m.pre.shift();
    const playing=t?.nodes.size>0;
    m.hot=rms>(playing?.042:.019)?m.hot+dt:0;
    if(m.hot<(playing?.14:.085))return;
    const next=this.start("");
    for(const frame of m.pre)this.push(next,frame);
    m.hot=0;m.quiet=0;m.pre=[];
  }
}
if(!customElements.get("amazon-nova-live"))customElements.define("amazon-nova-live",NovaLive);
