# Recovery

The tab stores a per-owner interrupted-scan flag in sessionStorage. The flag contains no file or extracted value. An active scan requests the native beforeunload warning. Browsers may ignore it. Unsaved draft edits use the independent draft warning.

On refresh, authentication and phone verification precede the draft read. Reopen Add documents to see the interruption notice. Check persisted values and reselect unfinished files. A new browser session may lose the flag. No background worker or server queue survives tab closure. Reauthentication restores the saved draft only.

A failed save offers retry. If a write succeeded but its response was lost, a stale revision triggers reload instead of overwriting the newer draft.
