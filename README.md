# TabWorks

TabWorks is a Firefox extension for navigating, organizing, grouping, and cleaning up tabs.

It is a plain Manifest V2 WebExtension with no build step: the files in this repository are the extension.

## Features

### Navigate through visited tabs

TabWorks keeps a history of recently activated tabs and lets you move backward and forward through it:

- **Previous Tab** — `Ctrl+Shift+Left` by default.
- **Next Tab** — `Ctrl+Shift+Right` by default.
- On macOS the defaults use `MacCtrl` instead of `Ctrl`.
- The history size is configurable on the options page.
- Moving to a tab in another window focuses that window too.
- Tabs that were closed are removed from the history automatically.
- Rapid repeated navigation is serialized so history order cannot be corrupted.

### Customize shortcuts with Firefox

Keyboard shortcuts are managed by Firefox itself, so shortcut conflicts are handled natively:

- The options page has a **Manage Extension Shortcuts…** button.
- Current Previous/Next shortcuts are displayed there and refresh when changed.
- Context-menu shortcut labels update immediately after a shortcut change.
- If the shortcut editor API is unavailable, the options page offers `about:addons` instructions instead.

Firefox still reserves some of its own shortcuts; extensions cannot override those.

### Toolbar popup

Click the toolbar button to:

- Go to the **Previous Tab** or **Next Tab**.
- Sort unpinned tabs in the current window by:
  - **URL**
  - **Last access time**
- Close tabs in the current window that have not been accessed for:
  - 5 minutes
  - 15 minutes
  - 30 minutes
  - 1 hour
  - 2 hours
  - 4 hours

### Tab context menu

Right-click a tab to:

- **Sort Tabs by URL** or **last Access Time**.
- **Close all tabs on the same hostname**.
- **Close all tabs on the same domain** (for example, every subdomain of `example.com`).
- **Close tabs belonging to a saved website group**.
- **Close tabs not accessed for longer than** 5 minutes, 15 minutes, 30 minutes, 1 hour, 2 hours, or 4 hours.
- **Protect/Unprotect** a tab.
- Open **⚙ Settings**.

### Website groups

Website groups are reusable lists of domains used for quick tab cleanup:

- Define any number of groups, such as `work` or `social`.
- Enter each group's domains as a comma-separated list.
- Empty rows are ignored and never saved.
- Partial rows are validated instead of being silently dropped.
- Duplicate domains within a group are removed when saving.
- The extension starts with two example rows as a guide.
- Use **+ Add group** to add rows and **−** to delete one (with confirmation).
- The group submenu updates immediately after saving — no Firefox restart required.

### Protected tabs

Protect a tab from bulk-close actions:

- Protected tabs are skipped by every "close tabs" action.
- Active and pinned tabs are also skipped by bulk-close actions.
- Protected-tab IDs are saved in extension storage, so protection survives background/extension reloads.
- If a protected tab is closed, TabWorks attempts to restore it and re-protect it.
- Where Firefox permits script injection, the tab title is prefixed with 🛡.

### Safety behavior

- Pinned and protected tabs are never closed by bulk actions.
- The “not accessed for longer than…” cleanup also skips the active tab.
- “Close all tabs like this” (hostname/domain) and website-group close actions include matching active tabs.
- Sorting excludes pinned tabs, since moving pinned tabs can fail.
- The Previous/Next history adjusts when tabs are closed.
- Invalid history size values fall back to the default instead of breaking the extension.

## Settings

Open the options page from the add-ons manager or from the tab context menu's **⚙ Settings** item.

Available settings:

- **Active Tab History Size** — how many recently activated tabs to remember.
- **Keyboard shortcuts** — current shortcuts and a button to open Firefox's shortcut editor.
- **Website Groups** — group names and comma-separated domain lists.

## Installation

### Temporary installation

1. Open Firefox and go to `about:debugging#/runtime/this-firefox`.
2. Choose **Load Temporary Add-on…**.
3. Select this repository's `manifest.json`.

The extension stays loaded until Firefox is restarted.

### Development

There is no build step. Edit the files and reload the temporary add-on from `about:debugging`.

Firefox's `web-ext` tool can also run it directly:

```sh
web-ext run
```

## Permissions

| Permission | Why TabWorks needs it |
|------------|-----------------------|
| `tabs` | Read tab URLs/activity and activate, move, or close tabs |
| `menus` | Build the tab context menu and its submenus |
| `activeTab` | Act on the tab the user is interacting with |
| `storage` | Save options, website groups, and protected-tab IDs |
| `<all_urls>` | Find and close tabs by URL, hostname, domain, or website group |
| `sessions` | Restore recently closed protected tabs |

## Known limitations

- TabWorks is currently **Manifest V2** and requires Firefox **137 or newer** (for the native shortcut-settings API).
- Domain extraction uses the final two labels of the hostname, so multi-part suffixes such as `co.uk` and `github.io` can be grouped incorrectly.
- Protected-tab restoration matches recently closed tabs by URL when possible, then falls back to the most recent closed tab.
- The 🛡 title marker only works on pages where Firefox allows extension script injection.
- Extensions cannot override Firefox's reserved built-in shortcuts.

## Project layout

```text
manifest.json          Extension manifest
tabworks.js            Background script: menus, tab history, sorting, closing, protection
menu.js                Toolbar popup behavior
options.js             Options page behavior
pages/menu.html        Toolbar popup markup
pages/menu.css         Toolbar popup styles
pages/options.html     Options page markup and styles
media/                 Icons
```
