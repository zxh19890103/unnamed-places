# Background music settings and playback

## Saved music source

Photo Settings also has an independent **Background music** section. Paste an
11-character YouTube video ID or an HTTPS YouTube video/playlist URL, then choose
**Save music**. Watch, youtu.be, Shorts, and embed video links are supported on
youtube.com (including www, m, and music) and youtu.be. A link with `list=` selects
the playlist from its beginning, even if it also names a video; timestamps,
playlist indices, and tracking parameters are discarded.

**Cancel** restores the latest saved music source. **Restore default** stages the
original video; choose **Save music** to commit it. The original video is also used
when no preference exists. Empty or unsupported input is rejected rather than
disabling music. Saving validates syntax only; YouTube can still reject private,
unavailable, or non-embeddable content.

Music preferences persist separately from folders, within the same browser
origin/profile or Electron profile. Saving music does not save folder drafts,
rescan folders, or reload photos. Storage failures are shown explicitly; restore
and save the default to recover corrupt preferences.

## Journey player

The expanded panel includes a YouTube background-music player for the video or
playlist saved in Photo Settings. A journey captures its source on opening:
settings changes apply only after exiting and starting another journey, without
reloading the 3D page. Restart Journey and Replay keep the current source.
Playlists start from the beginning and advance independently of photos; the app
does not add shuffle or looping. Music follows
journey autoplay: Pause, camera interruptions, manual seeking, completion, and
blocking dialogs/exports pause it; Resume continues the same track position.
Minimizing the panel hides the music tool without restarting or stopping playback.
Exiting removes the player and stops its audio. If the browser blocks sound,
restore the panel and press Play in the YouTube player while the journey is playing.
Player or network failures are shown in the panel without stopping the journey.

[Journey playback](./journey-playback.md) | [Photo folders](./photo-settings.md) |
[Client README](../../README.md)
