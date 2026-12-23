// Run from the repository root with Home Assistant on PATH and Playwright for Node.
const {test, before, after} = require("node:test");
const assert = require("node:assert/strict");
const {execFileSync} = require("node:child_process");
const {chromium} = require("playwright");

let browser, schema;
before(async () => {
  schema = JSON.parse(execFileSync("python", ["-c", `
import json
import probatio
from homeassistant.helpers.config_validation import custom_serializer
from custom_components.realtime_voice_assistant.config_flow import schema
print(json.dumps(probatio.to_field_list(
    schema({"voice":"amy", "prompt":"Saved instructions", "speech_prompt":""}),
    custom_serializer=custom_serializer)))
`]));
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
});
after(async () => browser?.close());

async function panel(t, admin = true, width = 900, origin = "https://realtime.test") {
  const page = await browser.newPage({viewport:{width, height:680}});
  t.after(() => page.close());
  page.setDefaultTimeout(3000);
  await page.route(origin+"/**", route => route.fulfill({
    contentType:"text/html",
    body:`<style>body{margin:0;font:16px Arial;--primary-background-color:#f3f5f8;
      --card-background-color:white;--divider-color:#ddd;--secondary-text-color:#555;
      --primary-color:#126fce;--primary-text-color:#15181c}</style><body></body>`
  }));
  await page.goto(origin+"/");
  await page.addScriptTag({path:"custom_components/realtime_voice_assistant/live.js"});
  await page.evaluate(({admin, schema}) => {
    window.calls = [];
    window.live = document.createElement("realtime-voice-assistant");
    document.body.append(live);
    const choices = {};
    for(const {name,selector} of schema){
      if(name==="voice" || name==="access"){
        choices[name] = Object.fromEntries(selector.select.options.map(({value,label})=>[value,label]));
      }
    }
    live.panel = {config:{entry_id:"test-entry", voice:"amy", access:"off", choices}};
    live.hass = {
      connection:new EventTarget(), user:{id:"test-user",is_admin:admin},
      async callApi(method, path, data){
        calls.push({method,path,data});
        if(data?.handler)return {type:"form",flow_id:"flow",step_id:"init",data_schema:schema};
        return {type:"create_entry"};
      }
    };
  }, {admin,schema});
  return page;
}

test("local HTTP renders the panel, sends typed input and starts fresh chats", async t => {
  const p = await panel(t, true, 390, "http://homeassistant.local:8123");
  assert.equal(await p.evaluate(() => window.isSecureContext), false);
  assert.equal(await p.textContent("#status"), "Ready");
  assert.equal(await p.isDisabled("#mic"), true);
  const warning = p.getByRole("note");
  assert.equal(await warning.isVisible(), true);
  assert.equal(await p.getAttribute("#mic", "aria-describedby"), await warning.getAttribute("id"));
  assert.match(await warning.textContent(), /Hands-free is disabled.*microphone access.*unsecured.*HTTPS/s);
  assert.match(await p.textContent("#intro"), /attach a recording/);
  const id = await p.evaluate(() => {
    live.enable = async () => {};
    live.config.engines = {conversation:"c",stt:"s",tts:"t"};
    live.h.callWS = async () => ({pipelines:[{
      id:"p",conversation_engine:"c",stt_engine:"s",tts_engine:"t"
    }]});
    live.h.connection.subscribeMessage = async (_,data) => {calls.push(data);return ()=>{};};
    return live.cid;
  });
  assert.ok(id);
  await p.fill("#text", "hello");
  await p.press("#text", "Enter");
  const request = await p.evaluate(() => calls[0]);
  assert.equal(request.input.text, "hello");
  assert.equal(request.conversation_id, id);
  assert.equal(await p.isVisible("#intro"), false);
  assert.equal(await warning.isVisible(), true);
  assert.ok(await p.locator("footer").evaluate(el => el.scrollWidth <= el.clientWidth));
  await p.click("#reset");
  const next = await p.evaluate(() => live.cid);
  assert.ok(next);
  assert.notEqual(next, id);
  assert.equal(await p.textContent("#status"), "Ready");
  assert.equal(await p.locator("article").count(), 0);
});

test("sidebar holds one chat across Stop and follow-ups and releases it on exit", async t => {
  const p = await panel(t, false);
  const result = await p.evaluate(async () => {
    const released = [];
    live.h.connection.subscribeMessage = async (_, data) => {
      calls.push(data);
      return () => released.push(data.conversation_id);
    };
    live.play = async () => {};
    const begin = () => live.event({}, "run-start", {
      conversation_id:live.cid, runner_data:{}, tts_output:{url:"mock"}
    });
    const first = live.cid;
    begin();
    await Promise.resolve();
    live.stop();
    begin();
    const beforeReset = released.length;
    live.newChat();
    const second = live.cid;
    begin();
    live.remove(); // Subscription confirmation is still in flight.
    await Promise.resolve();
    return {calls,released,first,second,beforeReset};
  });
  assert.equal(result.beforeReset, 0);
  assert.notEqual(result.first, result.second);
  assert.deepEqual(result.calls, [result.first, result.second].map(conversation_id => ({
    type:"realtime_voice_assistant/hold_chat",entry_id:"test-entry",conversation_id
  })));
  assert.deepEqual(result.released, [result.first, result.second]);
});

test("top bar changes one shared setting after confirmation and starts a new chat", async t => {
  const p = await panel(t);
  assert.equal(await p.isEnabled("#mic"), true);
  assert.equal(await p.isVisible("#mic-warning"), false);
  assert.equal(await p.getAttribute("#mic", "aria-describedby"), null);
  const id = await p.evaluate(() => live.cid);
  assert.equal(await p.textContent("header strong"), "Realtime Voice Assistant");
  assert.equal(await p.inputValue("header [name=voice]"), "amy");
  await p.getByRole("combobox", {name:"Voice", exact:true}).selectOption("florian");
  assert.match(await p.textContent("#summary"), /Florian/);
  assert.equal(await p.isVisible("#scopes"), false);
  assert.equal(await p.evaluate(() => calls.length), 1);
  await p.click("#save");
  assert.deepEqual(await p.evaluate(() => calls[1].data), {voice:"florian", reply_language:"auto",
    speed:1, access:"off", temperature:0.7, top_p:0.9, max_tokens:3000, prompt:"Saved instructions", speech_prompt:""});
  assert.notEqual(await p.evaluate(() => live.cid), id);
  assert.equal(await p.inputValue("header [name=voice]"), "florian");
  assert.equal(await p.locator("#quick span").first().textContent(), "Florian");
  assert.equal(await p.textContent("#status"), "Ready");
});

test("mobile top bar fits, saves device access and locks both controls during turns", async t => {
  const p = await panel(t, true, 320);
  assert.ok(await p.locator("header").evaluate(el => el.scrollWidth <= el.clientWidth));
  await p.getByRole("combobox", {name:"Device access", exact:true}).selectOption("read");
  assert.match(await p.textContent("#summary"), /Read-only/);
  await p.click("#save");
  assert.equal(await p.evaluate(() => calls[1].data.access), "read");
  assert.equal(await p.inputValue("header [name=access]"), "read");
  await p.evaluate(() => {live.run = async () => {};live.start("hello");});
  assert.equal(await p.locator("header select:disabled").count(), 2);
  await p.click("#stop");
  assert.equal(await p.locator("header select:enabled").count(), 2);
});

test("admin uses the existing options flow, including empty instructions", async t => {
  const p = await panel(t);
  await p.click("#settings");
  assert.equal(await p.locator("dialog [name=voice],dialog [name=access]").count(), 0);
  assert.equal(await p.inputValue("[name=prompt]"), "Saved instructions");
  assert.equal(await p.inputValue("[name=speech_prompt]"), "");
  assert.equal(await p.locator("[name=replace_keys],[name=api_keys]").count(), 0);
  await p.selectOption("[name=reply_language]", "fr");
  await p.fill("[name=temperature]", "0");
  await p.fill("[name=prompt]", "");
  await p.click("#save");
  const [init, save] = await p.evaluate(() => calls);
  assert.equal(init.data.handler, "test-entry");
  assert.equal(save.path, "config/config_entries/options/flow/flow");
  assert.deepEqual(save.data, {voice:"amy", reply_language:"fr", speed:1, access:"off",
    temperature:0, top_p:0.9, max_tokens:3000, prompt:"", speech_prompt:""});
  assert.equal(await p.isVisible("dialog"), false);
});

test("cancel and browser-only saves leave shared options unchanged", async t => {
  const p = await panel(t);
  await p.selectOption("[name=access]", "control");
  await p.keyboard.press("Escape");
  await p.click("#settings");
  assert.equal(await p.inputValue("[name=access]"), "off");
  await p.click("#local-tab");
  await p.fill("[name=silence]", "980");
  await p.click("#save");
  assert.deepEqual(await p.evaluate(() => calls.map(c=>c.method)), ["POST","DELETE","POST","DELETE"]);
  assert.equal(await p.evaluate(() => live.prefs.silence), 980);
});

test("failed device access change leaves the current mode and conversation intact", async t => {
  const p = await panel(t);
  const id = await p.evaluate(() => live.cid);
  await p.selectOption("header [name=access]", "control");
  await p.evaluate(() => {live.h.callApi = async () => ({type:"abort"});});
  await p.click("#save");
  assert.match(await p.textContent("#settings-error"), /changed elsewhere/);
  await p.click("#cancel");
  assert.equal(await p.inputValue("header [name=access]"), "off");
  assert.equal(await p.evaluate(() => live.cid), id);
});

test("failed shared save preserves the current chat and unsaved fields", async t => {
  const p = await panel(t);
  await p.click("#settings");
  const id = await p.evaluate(() => {
    live.h.callApi = async () => {throw Error("offline");};
    return live.cid;
  });
  await p.fill("[name=prompt]", "Updated instructions");
  await p.click("#local-tab");
  await p.fill("[name=silence]", "980");
  await p.click("#save");
  assert.equal(await p.isVisible("#settings-error"), true);
  assert.equal(await p.evaluate(() => live.cid), id);
  assert.equal(await p.evaluate(() => live.prefs.silence), 620);
  await p.click("#shared-tab");
  assert.equal(await p.inputValue("[name=prompt]"), "Updated instructions");
});

test("mobile non-admin preferences validate and persist per user without admin calls", async t => {
  const p = await panel(t, false, 320);
  assert.equal(await p.isVisible("#quick"), false);
  assert.match(await p.textContent("#status"), /Amy/);
  await p.click("#settings");
  assert.equal(await p.isVisible("#shared-tab"), false);
  assert.ok(await p.locator("#fields").evaluate(el => el.scrollWidth <= el.clientWidth));
  await p.fill("[name=timeout]", "15");
  await p.click("#save");
  assert.equal(await p.isVisible("dialog"), true);
  await p.fill("[name=duration]", "10");
  await p.selectOption("[name=sampleRate]", "48000");
  await p.uncheck("[name=echoCancellation]");
  await p.click("#save");
  assert.deepEqual(await p.evaluate(() => calls), []);
  assert.deepEqual(await p.evaluate(() => {
    const hass = live.h;
    live.hass = {...hass, user:{id:"another-user"}};
    const other = live.prefs.timeout;
    live.hass = hass;
    return [other,live.prefs.timeout,live.prefs.echoCancellation,live.prefs.sampleRate];
  }), [90,15,false,48000]);
  await p.click("#settings");
  await p.click("#defaults");
  await p.click("#save");
  assert.equal(await p.evaluate(() => live.prefs.sampleRate),16000);
});

test("hands-free detection, stream rate, silence and timeout reach Assist", async t => {
  const p = await panel(t, false);
  await p.click("#settings");
  await p.fill("[name=speech]", "50");
  await p.fill("[name=silence]", "110");
  await p.fill("[name=timeout]", "75");
  await p.selectOption("[name=sampleRate]", "24000");
  await p.click("#save");
  const result = await p.evaluate(async () => {
    const engines = {conversation:"c",stt:"s",tts:"t"};
    live.config.engines = engines;
    live.enable = async () => {};
    live.h.callWS = async () => ({pipelines:[{
      id:"p",conversation_engine:"c",stt_engine:"s",tts_engine:"t"
    }]});
    let request;
    live.h.connection.subscribeMessage = async (_,data) => {request=data;return ()=>{};};
    const mic = {hot:0, quiet:0, pre:[]};
    const frame = new Float32Array(1920);
    live.capture(mic, frame.fill(0.03), 48000);
    const early = !!live.turn;
    live.capture(mic, frame, 48000);
    await Promise.resolve();
    await Promise.resolve();
    for(let i=0;i<3;i++)live.capture(mic, frame.fill(0), 48000);
    return [early,request.input.sample_rate,request.timeout,live.turn.input,
      live.turn.sent.map(chunk => chunk.length)];
  });
  assert.deepEqual(result, [false,24000,75,false,[960,960,960,960,960,0]]);
});
