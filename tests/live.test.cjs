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
from custom_components.amazon_nova_sonic.config_flow import schema
print(json.dumps(probatio.to_field_list(
    schema({"voice":"amy", "prompt":"Saved instructions", "speech_prompt":""}),
    custom_serializer=custom_serializer)))
`]));
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
});
after(async () => browser?.close());

async function panel(t, admin = true, width = 900) {
  const page = await browser.newPage({viewport:{width, height:680}});
  t.after(() => page.close());
  page.setDefaultTimeout(3000);
  await page.route("https://nova.test/**", route => route.fulfill({
    contentType:"text/html",
    body:`<style>body{margin:0;font:16px Arial;--primary-background-color:#f3f5f8;
      --card-background-color:white;--divider-color:#ddd;--secondary-text-color:#555;
      --primary-color:#126fce;--primary-text-color:#15181c}</style>
      <amazon-nova-live></amazon-nova-live>`
  }));
  await page.goto("https://nova.test/");
  await page.addScriptTag({path:"custom_components/amazon_nova_sonic/live.js"});
  await page.evaluate(({admin, schema}) => {
    window.calls = [];
    window.live = document.querySelector("amazon-nova-live");
    live.panel = {config:{entry_id:"test-entry", voice:"amy"}};
    live.hass = {
      connection:new EventTarget(), user:{id:"test-user",is_admin:admin},
      async callApi(method, path, data){
        calls.push({method,path,data});
        if(data?.handler)return {type:"form",flow_id:"flow",step_id:"init",data_schema:schema};
        return {type:"create_entry"};
      }
    };
  }, {admin,schema});
  await page.click("#settings");
  return page;
}

test("admin uses the existing options flow, including empty instructions", async t => {
  const p = await panel(t);
  assert.equal(await p.inputValue("[name=voice]"), "amy");
  assert.equal(await p.inputValue("[name=prompt]"), "Saved instructions");
  assert.equal(await p.inputValue("[name=speech_prompt]"), "");
  assert.equal(await p.locator("[name=replace_keys],[name=api_keys]").count(), 0);
  await p.selectOption("[name=voice]", "florian");
  await p.selectOption("[name=reply_language]", "fr");
  await p.fill("[name=temperature]", "0");
  await p.fill("[name=prompt]", "");
  await p.click("#save");
  const [init, save] = await p.evaluate(() => calls);
  assert.equal(init.data.handler, "test-entry");
  assert.equal(save.path, "config/config_entries/options/flow/flow");
  assert.deepEqual(save.data, {voice:"florian", reply_language:"fr", speed:1, access:"off",
    temperature:0, top_p:0.9, max_tokens:3000, prompt:"", speech_prompt:""});
  assert.match(await p.textContent("#status"), /Florian/);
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

test("failed shared save preserves the current chat and unsaved fields", async t => {
  const p = await panel(t);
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
