# Photo folders and source preferences

Open `/photo-settings`, the portal's **Photo Settings** entry, or **Photo Settings**
in the photo timeline. Add folders, then **Apply** to save; **Cancel** discards the
draft. Removing a folder never deletes its files. The rescan icon reloads saved
folders without changing the selection.

## Browser and Electron selection

Browser mode lists directories on the local service machine and hides folders
whose names start with a dot. Use a folder's checkbox to add or remove it from
the draft without leaving the list. Click the name of an unchecked folder to
browse its visible subfolders. The root shortcuts are for navigation only.
Choose **Done** when finished making changes.
Electron uses a native multi-folder dialog. Both modes use the service to scan
selected folders and their subfolders, skipping symlinks. Overlapping selections
deduplicate photos by canonical file path. Unreadable folders and metadata
warnings remain visible without discarding valid photos from other folders.

Preferences persist in local storage, separately for each browser origin/profile
and Electron profile. On first use only, `VITE_PHOTOS_ROOT` is imported as the
initial comma-separated selection. Saved selections, including an empty list,
override that environment variable thereafter. New UI selections support commas
in directory names. Open photo views reload when settings change; stale photo
selections and original-photo modal snapshots are cleared on source replacement.

## Service and OS permissions

Keep the local service running on ports `4050` and `4051`, including for Electron development.
The photo endpoints use the loopback-only listener on port `4051`.
Directory browsing starts at the service user's home folder. Additional browser
locations and trusted origins are configured on the service; see its
[README](../../../serve/README.md).
On macOS, `EPERM`/permission errors for Documents, Desktop or other protected
locations require Files and Folders access for the application launching Node
(for example VS Code or Terminal) in System Settings > Privacy & Security.
Folder selection does not bypass OS permissions.

Browser uploads, remote-machine photo selection and automatic filesystem watching
are not supported.

[Background music settings](./background-music.md) | [Client README](../../README.md)
