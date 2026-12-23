<p align="center">
  <img src="custom_components/amazon_nova_sonic/brand/icon.png" width="88" height="88" alt="">
</p>

# Amazon Nova Sonic for Home Assistant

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

To change the voice, keys, personality or access later, go to **Settings → Devices & services → Amazon Nova Sonic → Configure**. Leave the key field empty to keep the current keys. Entering keys replaces the entire list. Saving starts fresh conversations.

## Using Nova Live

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
| Read-only Assist tools | State queries and other tools marked read-only by Home Assistant. |
| Native Assist control, scripts and scenes | Home Assistant's available Assist tools, subject to exposure and user permissions. |

Choose entities in **Settings → Voice assistants → Expose**. Start with a test light. Ask “Is the desk lamp on?” before trying “Turn it on” and “Now turn it back off.” Check the actual state in Home Assistant.

Exposed scripts appear as tools with their own inputs. Scenes use the turn-on intent. A script or scene can affect other devices, including hidden ones. Only expose actions you want voice users to trigger. For devices without a suitable native intent, expose a narrowly scoped script instead.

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

- Amazon receives audio, text, the system prompt and requested tool details, which may include entity information, scripts and results. Use only keys authorized for this data. Protect Home Assistant configuration files and backups.
- The integration randomly selects one distinct key per conversation and reuses it on reconnect. There is no automatic quota failover. Keys stay in the Home Assistant config entry.
- Up to 12 active chats are kept in memory. When a socket expires or a reply is interrupted, Nova reconnects with the initial question and up to 10 recent turns, limited to 600 characters per message. Home Assistant and Amazon may retain their own history or diagnostics.
- Early audio delivery uses Home Assistant's TTS manager internals. The regular streaming TTS provider is the fallback if the matching audio stream is unavailable. Recheck playback after Core upgrades.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Add integration cannot find Nova | Install the files first, restart Core and check the folder path for accidental nesting. |
| Nova Live cannot find an assistant | Save one assistant with Nova selected for all three engines, then reload the page. |
| Replies appear without speech | Use Nova Live or the Assist microphone. Check browser audio permissions and the output device. |
| No microphone or unexpected interruptions | Use HTTPS, check site permissions, and try headphones in a quieter room. |
| Device commands fail | Check access mode, entity exposure, user permissions and available native Assist tools. |
| A request fails after setup | Check Nova model access and quota, then review **Settings → System → Logs** for `amazon_nova_sonic`. |

[Report a problem](https://github.com/fawzib/ha-amazon-nova-sonic/issues) with the Core version, integration version, client and steps to reproduce. Remove keys, private URLs, device details and transcripts from shared logs.

To uninstall, switch any affected assistants to other engines, remove the integration in **Devices & services**, then uninstall its files through the original installation method and restart Core.
