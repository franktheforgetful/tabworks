//jshint esversion: 6
"use strict";

const defaults = {
  maxActiveTabHistorySize: 100
};

const addIconToTitleCode = "document.title='🛡 '+document.title;";
// the unicode symbol counts as 2 chars
const removeIconFromTitleCode =
  "if(document.title.substring(0,3)==='🛡 '){console.log('removing icon');document.title=document.title.substring(3);}";

let debugMode = false;
let activeTabHistory = [];
let protectedTabs = [];
let protectedTabUrls = new Map();
let protectedTabsLoaded = false;
let newDomainGroup = [];
let menusInitialized = false;
let shortcutMenusCreated = false;
let maxActiveTabHistorySize = 100;
let activeTabIndexOnHistory = -1;
let navigationInProgress = false;
const pendingNavigationTabIds = new Set();
let platformOS = "NOT_LOADED";

loadSavedOptions();

browser.tabs.query({ currentWindow: true, active: true })
  .then(startActiveTabHistoryTracking, onError);

function onError(error) {
  debugLog("Error: " + error);
}

function prettifyShortcutString(shortcut) {
  if (!shortcut) {
    return "";
  }
  switch (platformOS) {
    case "mac":
      return shortcut
        .replace("MacCtrl", "⌃")
        .replace("Command", "⌘")
        .replace("Ctrl", "⌘")
        .replace("Shift", "⇧")
        .replace("Alt", "⌥")
        .replace(/\+/g, "");
    default:
      return shortcut;
  }
}

function startActiveTabHistoryTracking(tabs) {
  debugLog("startActiveTabHistoryTracking");
  if (tabs && tabs[0]) {
    activeTabHistory.push(tabs[0]);
    activeTabIndexOnHistory = 0;
  }

  // Get the platform first so shortcut labels can be prettified.
  browser.runtime.getPlatformInfo()
    .then(function (result) {
      platformOS = result.os;
      return browser.commands.getAll();
    })
    .then(createPrevAndNextTabMenus)
    .catch(onError);
}

function getPrevNextMenuTitles(commands) {
  const previousCommand = commands.find(command => command.name === "previousActiveTab");
  const nextCommand = commands.find(command => command.name === "nextActiveTab");
  const previousShortcut = previousCommand ? prettifyShortcutString(previousCommand.shortcut) : "";
  const nextShortcut = nextCommand ? prettifyShortcutString(nextCommand.shortcut) : "";

  return {
    previous: "◀️ Previous Tab" + (previousShortcut ? " (" + previousShortcut + ")" : ""),
    next: "▶️ Next Tab" + (nextShortcut ? " (" + nextShortcut + ")" : "")
  };
}

function createPrevAndNextTabMenus(commands) {
  if (!Array.isArray(commands)) {
    return;
  }
  const titles = getPrevNextMenuTitles(commands);

  browser.menus.create({
    id: "previous",
    title: titles.previous,
    enabled: false,
    contexts: ["all", "tab"]
  }, onCreated);

  browser.menus.create({
    id: "next",
    title: titles.next,
    enabled: false,
    contexts: ["all", "tab"]
  }, onCreated);

  shortcutMenusCreated = true;
}

// Keep the displayed shortcut labels in sync when the user changes them in
// Firefox's built-in Manage Extension Shortcuts UI.
function refreshPrevNextMenuTitles() {
  if (!shortcutMenusCreated) {
    return;
  }
  browser.commands.getAll().then(function (commands) {
    if (!Array.isArray(commands)) {
      return;
    }
    const titles = getPrevNextMenuTitles(commands);
    return Promise.all([
      browser.menus.update("previous", { title: titles.previous }),
      browser.menus.update("next", { title: titles.next })
    ]);
  }).catch(onError);
}

function createMenus() {
  browser.menus.create({
    id: "sort_tabs_container",
    title: "📶 Sort Tabs by ...",
    enabled: true,
    contexts: ["tab"]
  }, createSortMenus);

  function createSortMenus() {
    browser.menus.create({
      id: "sort_by_url",
      parentId: "sort_tabs_container",
      title: "URL",
      enabled: true,
      contexts: ["tab"]
    }, onCreated);

    browser.menus.create({
      id: "sort_by_access",
      parentId: "sort_tabs_container",
      title: "last Access Time ⏱",
      enabled: true,
      contexts: ["tab"]
    }, onCreated);
  }

  createGroupMenuContainer();

  browser.menus.create({
    id: "close_host",
    title: "🗑 Close all Tabs like this (by hostname)",
    enabled: true,
    contexts: ["all", "tab"]
  }, onCreated);

  browser.menus.create({
    id: "close_domain",
    title: "🗑 Close all Tabs like this (by domain)",
    enabled: true,
    contexts: ["all", "tab"]
  }, onCreated);

  browser.menus.create({
    id: "close_unaccessed_container",
    title: "🗑 Close Tabs not Accessed for longer than ⏱...",
    enabled: true,
    contexts: ["tab"]
  }, createCloseByLastAccessMenus);

  browser.menus.create({
    id: "protect",
    title: "Protect/Unprotect",
    enabled: true,
    contexts: ["tab"]
  }, onCreated);

  function createCloseByLastAccessMenus() {
    const options = [
      { id: "close_unaccessed_5_mins", title: "5 minutes" },
      { id: "close_unaccessed_15_mins", title: "15 minutes" },
      { id: "close_unaccessed_30_mins", title: "30 minutes" },
      { id: "close_unaccessed_60_mins", title: "1 hour" },
      { id: "close_unaccessed_120_mins", title: "2 hours" },
      { id: "close_unaccessed_240_mins", title: "4 hours" }
    ];
    options.forEach(option => {
      browser.menus.create({
        id: option.id,
        parentId: "close_unaccessed_container",
        title: option.title,
        enabled: true,
        contexts: ["tab"]
      }, onCreated);
    });
  }

  browser.menus.create({
    id: "open_settings",
    title: "⚙ Settings ...",
    enabled: true,
    contexts: ["all", "tab"],
    onclick: function () {
      browser.runtime.openOptionsPage().then(
        function () { debugLog("Opened Settings"); },
        onError
      );
    }
  }, onCreated);
}

function createGroupMenuContainer() {
  browser.menus.create({
    id: "close_tabs_by_group_container",
    title: "Close tabs of group: ...",
    enabled: newDomainGroup.length > 0,
    contexts: ["tab"]
  }, createCloseByGroupMenus);
}

function createCloseByGroupMenus() {
  for (let i = 0; i < newDomainGroup.length; i++) {
    browser.menus.create({
      id: "close_by_group" + i,
      parentId: "close_tabs_by_group_container",
      title: newDomainGroup[i].name,
      onclick: function () {
        closeByDomainGroup(i);
      },
      enabled: true,
      contexts: ["tab"]
    }, onCreated);
  }
}

// Remove and re-create the group submenu so changes made on the options
// page show up without restarting the extension.
function rebuildGroupMenus() {
  browser.menus.remove("close_tabs_by_group_container")
    .then(createGroupMenuContainer, createGroupMenuContainer);
}

function onGotActiveTab(tabInfo) {
  debugLog("onGotActiveTab");
  debugLog(tabInfo);
  if (!tabInfo) {
    return;
  }

  if (pendingNavigationTabIds.delete(tabInfo.id)) {
    // This activation was caused by Previous/Next; keep the history cursor.
  } else if (
    activeTabHistory[activeTabIndexOnHistory] &&
    activeTabHistory[activeTabIndexOnHistory].id === tabInfo.id
  ) {
    // Some browsers report a window-focus change as an activation of the
    // already-current tab. Refresh its data without adding a duplicate entry.
    activeTabHistory[activeTabIndexOnHistory] = tabInfo;
  } else {
    if (activeTabIndexOnHistory < activeTabHistory.length - 1) {
      // not the last element
      activeTabHistory.splice(activeTabIndexOnHistory + 1, 0, tabInfo);
      activeTabIndexOnHistory++;
      if (activeTabHistory.length > maxActiveTabHistorySize) {
        activeTabHistory.shift();
        activeTabIndexOnHistory--;
      }
    } else {
      // it's the last element
      activeTabHistory.push(tabInfo);
      if (activeTabHistory.length > maxActiveTabHistorySize) {
        activeTabHistory.shift();
      }
      activeTabIndexOnHistory = activeTabHistory.length - 1;
    }
  }

  debugLog(activeTabHistory);
  debugLog("activeTabHistory.length: " + activeTabHistory.length);
  debugLog("activeTabIndexOnHistory: " + activeTabIndexOnHistory);

  updatePrevNextMenuState();
}

function updatePrevNextMenuState() {
  browser.menus.update("previous", {
    enabled: activeTabIndexOnHistory > 0
  }).then(null, onError);
  browser.menus.update("next", {
    enabled: activeTabIndexOnHistory < activeTabHistory.length - 1
  }).then(null, onError);
}

function handleActivated(activeInfo) {
  debugLog("Tab " + activeInfo.tabId + " was activated");
  browser.tabs.get(activeInfo.tabId).then(onGotActiveTab, onError);
}

function previousClicked() {
  debugLog("previousClicked!");
  activatePreviousTab();
}

function nextClicked() {
  debugLog("nextClicked!");
  activateNextTab();
}

function onCreated() {
  if (browser.runtime.lastError) {
    debugLog("error creating item:" + browser.runtime.lastError);
  } else {
    debugLog("item created successfully");
  }
}

function activatePreviousTab() {
  navigateHistory(-1).catch(onError);
}

function activateNextTab() {
  navigateHistory(1).catch(onError);
}

async function navigateHistory(offset) {
  if (navigationInProgress) {
    return;
  }

  const targetIndex = activeTabIndexOnHistory + offset;
  if (targetIndex < 0 || targetIndex >= activeTabHistory.length) {
    return;
  }

  const target = activeTabHistory[targetIndex];
  if (!target || typeof target.id !== "number") {
    return;
  }

  navigationInProgress = true;
  let targetTabId = target.id;

  try {
    // Re-read the tab because it may have moved to another window since it
    // was recorded in the history.
    const targetTab = await browser.tabs.get(targetTabId);
    if (!targetTab || typeof targetTab.id !== "number") {
      throw new Error("Navigation target tab is no longer available");
    }
    targetTabId = targetTab.id;
    target.windowId = targetTab.windowId;

    // Focus failures should not prevent activating the tab.
    await browser.windows.update(targetTab.windowId, { focused: true }).catch(onError);

    if (!targetTab.active) {
      pendingNavigationTabIds.add(targetTabId);
      try {
        await browser.tabs.update(targetTabId, { active: true });
      } catch (error) {
        pendingNavigationTabIds.delete(targetTabId);
        throw error;
      }
    }

    activeTabIndexOnHistory = targetIndex;
    updatePrevNextMenuState();
  } catch (error) {
    pendingNavigationTabIds.delete(targetTabId);
    onError(error);
  } finally {
    navigationInProgress = false;
  }
}

function closeByHost(info, tab) {
  if (!tab || !tab.url) {
    return;
  }
  const hostname = extractFqdn(tab.url);
  debugLog("hostname: " + hostname);
  browser.tabs.query({ url: "*://" + hostname + "/*" }).then(function (tabs) {
    closeTabs(tabs, { includeActive: true });
  }, onError);
}

function closeByDomain(info, tab) {
  if (!tab || !tab.url) {
    return;
  }
  const domain = extractDomain(tab.url);
  debugLog("domain: " + domain);
  browser.tabs.query({ url: "*://*." + domain + "/*" }).then(function (tabs) {
    closeTabs(tabs, { includeActive: true });
  }, onError);
}

function closeByDomainGroup(i) {
  debugLog("closeByDomainGroup(" + i + ")");
  const group = newDomainGroup[i];
  if (!group || !Array.isArray(group.tabList)) {
    return;
  }

  group.tabList.forEach(domain => {
    const trimmed = (domain || "").trim();
    if (!trimmed) {
      return;
    }
    debugLog("Gonna close all tabs on: '" + trimmed + "'");
    browser.tabs.query({ url: "*://*." + trimmed + "/*" }).then(function (tabs) {
      closeTabs(tabs, { includeActive: true });
    }, onError);
  });
}

function extractFqdn(url) {
  debugLog("extractFqdn: " + url);
  const link = document.createElement("a");
  link.href = url;
  return link.hostname;
}

function extractDomain(url) {
  const fqdn = extractFqdn(url);
  const components = fqdn.split(".");
  if (components.length < 2) {
    return components.join(".");
  }
  return components[components.length - 2] + "." + components[components.length - 1];
}

function getUrlWithoutProtocol(url) {
  debugLog("getUrlWithoutProtocol: " + url);
  const link = document.createElement("a");
  link.href = url;
  return link.href.replace(link.protocol, "");
}

function handleRemoved(tabId, removeInfo) {
  debugLog("Tab: " + tabId + " is closing");
  debugLog("Window ID: " + removeInfo.windowId);
  debugLog("Window is closing: " + removeInfo.isWindowClosing);

  // Remove closed tab from activeTabHistory.
  let ix = activeTabHistory.findIndex(value => value.id === tabId);
  while (ix > -1) {
    activeTabHistory.splice(ix, 1);
    if (ix <= activeTabIndexOnHistory) {
      // if the shortening happens before/at the active tab index, update the index.
      activeTabIndexOnHistory = Math.max(-1, activeTabIndexOnHistory - 1);
    }
    ix = activeTabHistory.findIndex(value => value.id === tabId);
  }

  // Tab protection: restore the closed tab if it was protected.
  const protectedIndex = protectedTabs.indexOf(tabId);
  if (protectedIndex > -1) {
    const protectedUrl = protectedTabUrls.get(tabId) || "";
    protectedTabs.splice(protectedIndex, 1);
    protectedTabUrls.delete(tabId);
    persistProtectedTabs();
    debugLog("Just closed a protected tab, attempting to restore.");

    browser.sessions.getRecentlyClosed().then(function (sessionInfos) {
      if (!sessionInfos || !sessionInfos.length) {
        debugLog("No sessions found");
        return;
      }

      const tabSessions = sessionInfos.filter(function (sessionInfo) {
        return sessionInfo.tab && sessionInfo.tab.sessionId;
      });
      // Recently closed tabs don't keep their live tab id, so match the
      // protected tab by URL when possible and fall back to the most recent one.
      const match = (protectedUrl && tabSessions.find(function (sessionInfo) {
        return sessionInfo.tab.url === protectedUrl;
      })) || tabSessions[0];

      if (match) {
        browser.sessions.restore(match.tab.sessionId).then(function (session) {
          const restoredTab = session && session.tab;
          if (!restoredTab || typeof restoredTab.id !== "number") {
            return;
          }
          // Keep the restored tab protected.
          if (!protectedTabs.includes(restoredTab.id)) {
            protectedTabs.push(restoredTab.id);
          }
          protectedTabUrls.set(restoredTab.id, protectedUrl || restoredTab.url || "");
          persistProtectedTabs();
          browser.tabs.executeScript(restoredTab.id, { code: addIconToTitleCode }).catch(onError);
        }, onError);
      } else {
        const windowSession = sessionInfos.find(function (sessionInfo) {
          return sessionInfo.window && sessionInfo.window.sessionId;
        });
        if (windowSession) {
          browser.sessions.restore(windowSession.window.sessionId).catch(onError);
        } else {
          debugLog("Could not find a recently closed session for the protected tab.");
        }
      }
    }, onError);
  }

  updatePrevNextMenuState();
}

function closeTabs(tabs, options) {
  debugLog("closeTabs: ");
  debugLog(tabs);
  if (!tabs || tabs.length === 0) {
    return;
  }
  const includeActive = !!(options && options.includeActive);
  const ids = tabs
    .filter(tab =>
      tab &&
      typeof tab.id === "number" &&
      (includeActive || !tab.active) &&
      !tab.pinned &&
      !protectedTabs.includes(tab.id)
    )
    .map(tab => tab.id);
  if (ids.length === 0) {
    return;
  }
  browser.tabs.remove(ids).catch(onError);
}

function sortTabsByUrlClicked() {
  debugLog("sortTabsByUrlClicked");
  browser.tabs.query({ currentWindow: true }).then(sortTabsByUrl, onError);
}

function sortTabsByUrl(tabs) {
  debugLog("sortTabsByUrl:");
  debugLog(tabs);
  sortTabs(tabs, compareTabsByUrl);
}

function compareTabsByUrl(tab1, tab2) {
  const url1 = getUrlWithoutProtocol(tab1.url || "");
  const url2 = getUrlWithoutProtocol(tab2.url || "");
  return url1.localeCompare(url2);
}

function sortTabsByAccessClicked() {
  debugLog("sortTabsByAccessClicked");
  browser.tabs.query({ currentWindow: true }).then(sortTabsByAccess, onError);
}

function sortTabsByAccess(tabs) {
  debugLog("sortTabsByAccess:");
  debugLog(tabs);
  sortTabs(tabs, compareTabsByAccess);
}

function compareTabsByAccess(tab1, tab2) {
  if (tab1.lastAccessed < tab2.lastAccessed) {
    return -1;
  }
  if (tab1.lastAccessed > tab2.lastAccessed) {
    return 1;
  }
  return 0;
}

function sortTabs(tabs, comparator) {
  if (!tabs || tabs.length === 0) {
    return;
  }
  // Keep pinned tabs in place; sorting them among unpinned tabs can fail.
  const unpinned = tabs.filter(tab => !tab.pinned);
  unpinned.sort(comparator);
  const ids = unpinned.map(tab => tab.id);
  if (ids.length === 0) {
    return;
  }
  browser.tabs.move(ids, { index: -1 }).catch(onError);
}

function closeTabsByUnaccessedTimeClicked(info) {
  const minutes = parseInt(info.menuItemId.replace("close_unaccessed_", "").replace("_mins", ""), 10);
  debugLog("minutes_1: ");
  debugLog(minutes);
  closeTabsByUnaccessedTimePre(minutes);
}

function closeTabsByUnaccessedTimePre(minutes) {
  browser.tabs.query({ currentWindow: true }).then(function (tabs) {
    closeTabsByUnaccessedTime(tabs, minutes);
  }, onError);
}

function closeTabsByUnaccessedTime(tabs, minutes) {
  debugLog("closeTabsByUnaccessedTime");
  debugLog("minutes: ");
  debugLog(minutes);
  debugLog("tabs: ");
  debugLog(tabs);
  if (!tabs || !Number.isFinite(minutes)) {
    return;
  }
  const nowTimestamp = Date.now();
  const toClose = tabs.filter(item =>
    !item.active &&
    !item.pinned &&
    !protectedTabs.includes(item.id) &&
    ((nowTimestamp - item.lastAccessed) / 60000 > minutes)
  );
  closeTabs(toClose);
}

function protectClicked(info, tab) {
  debugLog("protectClicked");
  if (!tab) {
    return;
  }
  const ix = protectedTabs.indexOf(tab.id);
  if (ix === -1) {
    debugLog("Was not a protected tab, protecting");
    protectedTabs.push(tab.id);
    protectedTabUrls.set(tab.id, tab.url || "");
    browser.tabs.executeScript(tab.id, { code: addIconToTitleCode }).catch(onError);
  } else {
    debugLog("Was a protected tab, unprotecting");
    protectedTabs.splice(ix, 1);
    protectedTabUrls.delete(tab.id);
    browser.tabs.executeScript(tab.id, { code: removeIconFromTitleCode }).catch(onError);
  }
  persistProtectedTabs();
}

function persistProtectedTabs() {
  browser.storage.local.set({ protectedTabs: protectedTabs.slice() }).catch(onError);
}

function loadSavedOptions() {
  debugLog("loading options");

  function setLocalVariables(result) {
    debugLog("loaded options in tabworks.js:");
    debugLog(result);

    const savedSize = parseInt(result.maxActiveTabHistorySize, 10);
    maxActiveTabHistorySize = Number.isFinite(savedSize) && savedSize > 0
      ? savedSize
      : defaults.maxActiveTabHistorySize;

    if (Array.isArray(result.newDomainGroup)) {
      newDomainGroup = result.newDomainGroup;
    } else {
      debugLog("Did not find any saved domain groups.");
      newDomainGroup = [];
    }

    if (Array.isArray(result.protectedTabs)) {
      protectedTabs = result.protectedTabs.filter(id => typeof id === "number");
    }

    // Fill in the URLs of restored protected tabs so they can be matched
    // against recently closed sessions later on.
    if (!protectedTabsLoaded) {
      protectedTabsLoaded = true;
      browser.tabs.query({}).then(function (tabs) {
        tabs.forEach(function (tab) {
          if (protectedTabs.includes(tab.id)) {
            protectedTabUrls.set(tab.id, tab.url || "");
          }
        });
      }, onError);
    }

    if (menusInitialized) {
      rebuildGroupMenus();
    } else {
      createMenus();
      menusInitialized = true;
    }
  }

  browser.storage.local.get().then(setLocalVariables, onError);
}

browser.tabs.onRemoved.addListener(handleRemoved);
browser.tabs.onActivated.addListener(handleActivated);

if (browser.commands.onChanged) {
  browser.commands.onChanged.addListener(refreshPrevNextMenuTitles);
}

// menu click handler
browser.menus.onClicked.addListener(function (info, tab) {
  debugLog("onClicked");
  debugLog(info);
  debugLog(tab);

  switch (info.menuItemId) {
    case "previous":
      debugLog("previous");
      previousClicked();
      break;
    case "next":
      debugLog("next");
      nextClicked();
      break;
    case "close_host":
      closeByHost(info, tab);
      break;
    case "close_domain":
      closeByDomain(info, tab);
      break;
    case "sort_by_url":
      sortTabsByUrlClicked(info, tab);
      break;
    case "sort_by_access":
      sortTabsByAccessClicked(info, tab);
      break;
    case "close_unaccessed_5_mins":
    case "close_unaccessed_15_mins":
    case "close_unaccessed_30_mins":
    case "close_unaccessed_60_mins":
    case "close_unaccessed_120_mins":
    case "close_unaccessed_240_mins":
      closeTabsByUnaccessedTimeClicked(info, tab);
      break;
    case "protect":
      protectClicked(info, tab);
      break;
    default:
      // group menu items are created with inline onclick handlers
      break;
  }
});

browser.storage.onChanged.addListener(function (changes, area) {
  // Ignore our own protectedTabs persistence.
  if (area === "local" && changes && Object.keys(changes).length === 1 && changes.protectedTabs) {
    return;
  }
  loadSavedOptions();
});

browser.commands.onCommand.addListener(function (command) {
  debugLog("commandListener");
  switch (command) {
    case "previousActiveTab":
      debugLog("previous");
      previousClicked();
      break;
    case "nextActiveTab":
      debugLog("next");
      nextClicked();
      break;
    default:
      break;
  }
});

function debugLog(message) {
  if (debugMode) {
    console.log(message);
  }
}

browser.menus.onShown.addListener(async function (info, tab) {
  if (!tab || !tab.url) {
    return;
  }
  const hostname = extractFqdn(tab.url);
  const domain = extractDomain(tab.url);
  if (!hostname) {
    return;
  }
  try {
    await Promise.all([
      browser.menus.update("close_host", { title: "Close all tabs on: " + hostname }),
      browser.menus.update("close_domain", { title: "Close all tabs on: " + domain })
    ]);
    browser.menus.refresh();
  } catch (error) {
    onError(error);
  }
});

browser.runtime.onMessage.addListener((message) => {
  switch (message.command) {
    case "previousActiveTab":
      debugLog("command message received");
      previousClicked();
      break;
    case "nextActiveTab":
      debugLog("next command message received");
      nextClicked();
      break;
    case "sort_by_url":
      sortTabsByUrlClicked();
      break;
    case "sort_by_access":
      sortTabsByAccessClicked();
      break;
    case "close_unaccessed_5_mins":
      closeTabsByUnaccessedTimePre(5);
      break;
    case "close_unaccessed_15_mins":
      closeTabsByUnaccessedTimePre(15);
      break;
    case "close_unaccessed_30_mins":
      closeTabsByUnaccessedTimePre(30);
      break;
    case "close_unaccessed_60_mins":
      closeTabsByUnaccessedTimePre(60);
      break;
    case "close_unaccessed_120_mins":
      closeTabsByUnaccessedTimePre(120);
      break;
    case "close_unaccessed_240_mins":
      closeTabsByUnaccessedTimePre(240);
      break;
    default:
      break;
  }
});
