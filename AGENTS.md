## Releases

Include the Home Assistant manifest version bump in the release commit.
Before creating a tag, use `git show <commit>:custom_components/realtime_voice_assistant/manifest.json`
to verify that the tag matches the committed `version` exactly, allowing an optional leading `v`.
If they differ, fix the release commit before tagging.
