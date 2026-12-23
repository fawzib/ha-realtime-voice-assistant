<p align="center">
  <img src="custom_components/amazon_nova_sonic/brand/icon.png" width="88" height="88" alt="">
</p>

# Amazon Nova Sonic for Home Assistant

[![CI checks: HACS and Hassfest](https://img.shields.io/badge/CI-HACS%20%2B%20Hassfest-377BC4?logo=github&logoColor=white)](.github/workflows/validate.yml)
[![Latest release](https://img.shields.io/github/v/release/fawzib/ha-amazon-nova-sonic?color=ec8649)](https://github.com/fawzib/ha-amazon-nova-sonic/releases/latest)
[![HACS custom repository](https://img.shields.io/badge/HACS-custom-80B52F)](#hacs)
[![Home Assistant integration](https://img.shields.io/badge/Home%20Assistant-integration-41BDF5?logo=homeassistant&logoColor=white)](#install)
[![Nova Live realtime voice](https://img.shields.io/badge/Nova%20Live-realtime%20voice-202020)](#using-nova-live)

Talk to **Amazon Nova 2.5 Sonic** through Home Assistant Assist. Nova Live plays the first audio chunks while the rest of the answer is still being generated. Speak over an answer to interrupt it, then ask a follow-up in the same chat.

[![Open Amazon Nova Sonic in Home Assistant Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=fawzib&repository=ha-amazon-nova-sonic&category=integration)
[![Set up Amazon Nova Sonic after installation](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=amazon_nova_sonic)

**Start with the Marketplace button.** Use **Add integration** after the files are installed and Home Assistant has restarted. [HACS](#hacs) and [manual installation](#manual-installation) are also available.

This community integration connects directly to `api.nova.amazon.com` using `nova2.5sonic`. It runs inside Home Assistant Core without Bedrock, Pipecat or a separate bridge.

## Before you install

- Home Assistant Core **2026.12.3 or newer**. Tested on 2026.12.3.
- A [Nova API key](https://nova.amazon.com/apis) with access to the realtime model. Amazon's availability, usage limits and charges apply.
- Administrator access to install the integration. For hands-free voice, open Home Assistant over HTTPS in a browser with microphone access.

## Install

### Marketplace

1. [Open this repository in Marketplace](https://my.home-assistant.io/redirect/marketplace_repository/?owner=fawzib&repository=ha-amazon-nova-sonic&category=integration). Choose your Home Assistant instance and connect GitHub if prompted.
2. Confirm **Add** if prompted, then select **Install**. Review the community integration warning.
3. Restart Home Assistant Core, then [set up Nova](#set-up-nova).

If the link opens the catalog without this repository, go to **Settings → Marketplace → Add from link**. Paste `https://github.com/fawzib/ha-amazon-nova-sonic`, choose **Integration** if asked, and select **Add**. [Marketplace help](https://www.home-assistant.io/integrations/marketplace/#custom-repositories)

### HACS

[![Open this repository in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=fawzib&repository=ha-amazon-nova-sonic&category=integration)

If you still use HACS, open the link above or go to **HACS → ⋮ → Custom repositories**. Enter `https://github.com/fawzib/ha-amazon-nova-sonic`, select **Integration**, and add it. Download **Amazon Nova Sonic**, restart Core, then continue below. On newer installations the link may open Marketplace.

### Manual installation

1. [Download the source ZIP](https://github.com/fawzib/ha-amazon-nova-sonic/archive/refs/heads/main.zip) and extract it.
2. Copy the entire `custom_components/amazon_nova_sonic` folder into your Home Assistant configuration directory under `custom_components`. Keep the translations, brand folder and `live.js` together.
3. Verify that `custom_components/amazon_nova_sonic/manifest.json` is next to the integration's `__init__.py`, then restart Core.

Use one installation method per instance. For manual upgrades, replace the integration folder with the latest copy and restart Core.

## Set up Nova

1. [Add Amazon Nova Sonic](https://my.home-assistant.io/redirect/config_flow_start/?domain=amazon_nova_sonic) or go to **Settings → Devices & services → Add integration** and search for **Amazon Nova Sonic**.
2. Enter one key or a comma-separated list of keys without names. Choose a voice, edit the personality prompt, and select a device access mode. **Conversation only** is the default.
3. Open [Voice assistants](https://my.home-assistant.io/redirect/voice_assistants/) and add an assistant. Name it **Amazon Nova Sonic**. Choose a language supported by the selected voice.
4. Select **Amazon Nova Sonic** for all three fields, **Conversation agent**, **Speech-to-text** and **Text-to-speech**. Turn off **Prefer handling commands locally** so Nova can remember device requests. Save the assistant.
5. Refresh the browser and open **Nova Live** in the sidebar. Type “Remember the word orchard.” Then enable **Hands-free**, allow microphone access and ask “What word did I give you?”

To change the voice, personality or access later, open the gear in **Nova Live → Assistant**. To replace API keys, use **Settings → Devices & services → Amazon Nova Sonic → Configure**. Select **Replace API keys** and enter the complete new list on the next screen. Other changes keep your keys.

## Using Nova Live

Open the **settings gear** beside **New chat** between turns. Opening settings turns off hands-free listening. Select **Save changes** to apply edits across both tabs, or **Cancel** to discard them.

- **Assistant** is available to administrators. Changes affect everyone using the integration and start fresh conversations. Choose the voice, reply language, playback speed, device access, temperature, Top P, requested token limit and both prompts. The model is fixed to Amazon Nova 2.5 Sonic.
- **This browser** saves preferences for the signed-in user on this browser. Changes here alone keep your conversation. **Restore browser defaults** resets these fields when you save.

Hands-free starts after 85 ms of speech, or 140 ms when interrupting playback. It stops after 620 ms of silence or 30 seconds of recording by default. Lower the speech or interruption threshold to pick up quieter voices. Raise it if background sounds trigger Nova. Echo cancellation, noise suppression and automatic gain control are requested by default when the browser supports them.

The default microphone stream rate is 16 kHz. Higher rates use more bandwidth and Assist converts them to 16 kHz before transcription. The Assist timeout defaults to 90 seconds and must exceed the recording limit. Uploaded clips keep their separate 30-second limit.

| What you want | How to do it |
| --- | --- |
| Hear a typed answer | Type in **Nova Live**. Standard Assist's typed chat normally displays text only. |
| Interrupt a reply | Enable **Hands-free** and start talking during playback. Headphones help prevent echo. |
| Stop the current reply | Select **Stop**. Actions that already ran stay in effect. |
| Try a recording | The paperclip immediately sends an audio clip under 30 seconds and 6 MB. Device commands in the recording can run. |
| Clear the conversation | Select **New chat**. Each conversation starts with its own history. |

Nova sends text in phrases. The timing row measures from the start of the turn, including voice input. **Text** marks the first displayed words, **Audio** the first audio scheduled for playback, and **Finished** the end of the Assist run. Actual speaker latency depends on the client.

Hands-free uses browser echo cancellation and a local volume threshold. Background speech may trigger it. Hiding the page turns the microphone off. Standard Assist and satellites manage their own playback and may buffer audio. Hands-free interruption is a Nova Live feature.

## Device access

| Mode | Available capabilities |
| --- | --- |
| Conversation only | No device tools. |
| Read-only Assist tools | State queries, daily forecasts and other read-only tools. |
| Native Assist control, scripts and scenes | Daily forecasts and Home Assistant's available Assist tools, subject to exposure and user permissions. |

Choose entities in **Settings → Voice assistants → Expose**. Start with a test light. Ask “Is the desk lamp on?” before trying “Turn it on” and “Now turn it back off.” Check the actual state in Home Assistant.

When device access is enabled, Nova receives the native [Assist API](https://contributors.home-assistant.io/core/internals/llm-api/) prompt and permitted tool definitions. This includes the exposed device overview and, where available, the satellite's area. Nova calls tools directly by name. Home Assistant checks the current request context and the integration rechecks access before each call. Start a new chat after changing exposure to refresh the overview and available tools.

Typed requests use the system message from Home Assistant's chat log. Voice requests prepare the Assist prompt and tools while opening the realtime connection. The microphone, tool results and response audio use the same socket. Tool execution waits for Assist to deliver the transcript to the Nova conversation agent.

Exposed scripts appear as tools with their own inputs. Scenes use the turn-on intent. A script or scene can affect other devices, including hidden ones. Only expose actions you want voice users to trigger. For devices without a suitable native intent, expose a narrowly scoped script instead.

### Local time and weather

Nova gets Home Assistant's weekday, date, local time, UTC offset and time zone in every conversation mode. The integration checks the clock at the start of each voice or typed turn and updates the instructions when the minute changes. Standalone text-to-speech skips this context.

For “What's the weather today?”, choose **Read-only Assist tools** or control mode and expose a `weather` entity under **Settings → Voice assistants → Expose**. Current conditions come from Assist's live state. Daily forecasts use [weather.get_forecasts](https://www.home-assistant.io/integrations/weather/) in the requesting user's context. The provider must support daily forecasts and include the requested date. Nova can ask which provider to use if you expose several.

## Response and speech settings

Open **Settings → Devices & services → Amazon Nova Sonic → Configure**. The upgrade replaces the original stock system prompt and fills an empty speech prompt once. Custom text, keys, voice and access settings are preserved. You can edit or clear either prompt afterward. Local time and access rules still apply.

| Setting | Default | How it works |
| --- | --- | --- |
| Temperature | 0.70 | Lower for repeatable answers, higher for variety. Range 0–1. |
| Top P | 0.90 | Lower to narrow the set of likely words. Range 0–1. Change one sampling control at a time. |
| Max token count (requested) | 3000 | Request 1–4096 output tokens per reply. The direct API can keep its own limit. Custom values also guide the model in the prompt. This is not a guaranteed cutoff. |
| Reply language | Match the user's language | Guides Nova's replies without changing the Assist pipeline language or standalone text-to-speech. Choose a compatible voice. |
| System instructions and personality | Brief replies in the user's language | Use conversation history for follow-ups and ask for clarification when needed. |
| System speech instructions | Warm, steady delivery | Read times, temperatures and units naturally and speak codes digit by digit. The integration appends this guidance to the direct API's session instructions. It also applies to standalone speech synthesis. |
| Playback speed | 1.00× | 0.75× to 1.50× in 0.05× steps. Applies to audio played through the Nova TTS engine, including Nova Live. |

The [direct Nova API](https://nova.amazon.com/apis) takes temperature and Top P in `extra_body` and the requested limit in `session.max_output_tokens`. In tests, Nova 2.5 Sonic kept reporting a 3000-token limit and rejected changes to the generated audio speed. Home Assistant therefore adjusts playback locally with FFmpeg's pitch-preserving tempo filter. Normal speed bypasses the filter. Other speeds add a small streaming buffer and do not shorten the model's generation time.

## Voices and personality

Tiffany is the default. The selector offers 16 voices.

| Language or locale | Voices |
| --- | --- |
| US English and multilingual | Tiffany, Matthew |
| UK and Australian English | Amy (UK), Olivia (Australia) |
| US Spanish | Lupe, Carlos |
| French | Florian, Ambre |
| Italian | Lorenzo, Beatrice |
| German | Lennart, Tina |
| Indian English | Kiara, Arjun |
| Brazilian Portuguese | Carolina, Leo |

Try a personality prompt such as “Answer in the language I use. Keep routine replies to one sentence. Ask which room I mean if a device name is ambiguous.”

## Privacy and sessions

- Amazon receives audio, text and instructions including local time and time zone. Read-only and control modes also send the exposed entity overview and allowed tool descriptions when the session starts, even before a device question. Tool results can include live states and up to seven daily forecast entries. Control mode can include exposed script names and inputs. Use **Conversation only** to omit the Assist overview and tools.
- The integration randomly selects one distinct key per conversation and reuses it on reconnect. There is no automatic quota failover. Keys stay in the Home Assistant config entry.
- Up to 12 active chats are kept in memory. When a socket expires or a reply is interrupted, Nova reconnects with the initial question and up to 10 recent turns, limited to 600 characters per message. Home Assistant and Amazon may retain their own history or diagnostics.
- Early voice context and audio delivery use Home Assistant's pipeline and TTS internals. Select Nova for all three engines. If the integration cannot match the active voice run, it skips preloading home context and tools. Regular streaming TTS is the fallback for audio delivery. Recheck voice commands and playback after Core upgrades.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Add integration cannot find Nova | Install the files first, restart Core and check the folder path for accidental nesting. |
| Unable to load custom panel | After a Core restart, reload Nova Live. If a reverse proxy caches a 404, clear that asset's cache or wait for it to expire. The panel now uses a fixed `/amazon_nova_sonic/live.js` path with a query string based on file contents. |
| Nova Live cannot find an assistant | Save one assistant with Nova selected for all three engines, then reload the page. |
| Replies appear without speech | Use Nova Live or the Assist microphone. Check browser audio permissions and the output device. |
| No microphone or unexpected interruptions | Use HTTPS, check site permissions, and try headphones in a quieter room. |
| Device commands fail | Check access mode, entity exposure, user permissions and available native Assist tools. |
| A request fails after setup | Check Nova model access and quota, then review **Settings → System → Logs** for `amazon_nova_sonic`. |

[Report a problem](https://github.com/fawzib/ha-amazon-nova-sonic/issues) with the Core version, integration version, client and steps to reproduce. Remove keys, private URLs, device details and transcripts from shared logs.

To uninstall, switch any affected assistants to other engines, remove the integration in **Devices & services**, then uninstall its files through the original installation method and restart Core.

## License

This project is licensed under the [Apache License 2.0](LICENSE).
