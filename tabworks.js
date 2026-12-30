//jshint esversion: 6
"use strict";

const defaults = {
  maxActiveTabHistorySize: 100
};

const addIconToTitleCode = "if(document.title.substring(0,3)!=='🛡 '){document.title='🛡 '+document.title;}";
// the unicode symbol counts as 2 chars
const removeIconFromTitleCode =
  "if(document.title.substring(0,3)==='🛡 '){console.log('removing icon');document.title=document.title.substring(3);}";

let debugMode = false;
let activeTabHistory = [];
let protectedTabs = [];
// Metadata is persisted alongside tab IDs so protected tabs can be matched
// after Firefox restores a session and assigns new tab IDs.
const protectedTabRecords = new Map();
let pendingProtectedRecords = [];
const claimedProtectedSessionIds = new Set();
let persistProtectedTabsTimer = null;
let protectedPositionUpdateTimer = null;
let pendingProtectedReconcileTimer = null;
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
    .then(createNavigationMenus)
    .catch(onError);
}

function getNavigationMenuTitles(commands) {
  const previousCommand = commands.find(command => command.name === "previousActiveTab");
  const nextCommand = commands.find(command => command.name === "nextActiveTab");
  const audibleCommand = commands.find(command => command.name === "nextAudibleTab");
  const previousShortcut = previousCommand ? prettifyShortcutString(previousCommand.shortcut) : "";
  const nextShortcut = nextCommand ? prettifyShortcutString(nextCommand.shortcut) : "";
  const audibleShortcut = audibleCommand ? prettifyShortcutString(audibleCommand.shortcut) : "";

  return {
    previous: "◀️ Previous Tab" + (previousShortcut ? " (" + previousShortcut + ")" : ""),
    next: "▶️ Next Tab" + (nextShortcut ? " (" + nextShortcut + ")" : ""),
    nextAudible: "🔊 Next Audible Tab" + (audibleShortcut ? " (" + audibleShortcut + ")" : "")
  };
}

function createNavigationMenus(commands) {
  if (!Array.isArray(commands)) {
    return;
  }
  const titles = getNavigationMenuTitles(commands);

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

  browser.menus.create({
    id: "next_audible_tab",
    title: titles.nextAudible,
    enabled: true,
    contexts: ["all", "tab"]
  }, onCreated);

  shortcutMenusCreated = true;
}

// Keep the displayed shortcut labels in sync when the user changes them in
// Firefox's built-in Manage Extension Shortcuts UI.
function refreshNavigationMenuTitles() {
  if (!shortcutMenusCreated) {
    return;
  }
  browser.commands.getAll().then(function (commands) {
    if (!Array.isArray(commands)) {
      return;
    }
    const titles = getNavigationMenuTitles(commands);
    return Promise.all([
      browser.menus.update("previous", { title: titles.previous }),
      browser.menus.update("next", { title: titles.next }),
      browser.menus.update("next_audible_tab", { title: titles.nextAudible })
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

  if (protectedTabs.includes(tabInfo.id)) {
    protectedTabRecords.set(tabInfo.id, getProtectedTabRecord(tabInfo));
    persistProtectedTabs({ debounce: true });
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

function chooseNextAudibleTab(audibleTabs, activeTab) {
  if (!audibleTabs || audibleTabs.length === 0) {
    return null;
  }
  const activeWindowId = activeTab && typeof activeTab.windowId === "number"
    ? activeTab.windowId
    : null;

  // Prefer audible tabs in the active window, then other windows, cycling
  // through every audible tab in a predictable order.
  const cycle = audibleTabs.slice().sort(function (a, b) {
    const aSame = activeWindowId !== null && a.windowId === activeWindowId ? 0 : 1;
    const bSame = activeWindowId !== null && b.windowId === activeWindowId ? 0 : 1;
    if (aSame !== bSame) {
      return aSame - bSame;
    }
    if (a.windowId !== b.windowId) {
      return a.windowId - b.windowId;
    }
    return a.index - b.index;
  });

  if (activeTab) {
    const activeIx = cycle.findIndex(tab => tab.id === activeTab.id);
    if (activeIx !== -1) {
      return cycle[(activeIx + 1) % cycle.length];
    }
    const nextInWindow = cycle.find(tab =>
      tab.windowId === activeWindowId && tab.index > activeTab.index
    );
    if (nextInWindow) {
      return nextInWindow;
    }
  }
  return cycle[0];
}

async function activateNextAudibleTab() {
  const [audibleTabs, activeTabs] = await Promise.all([
    browser.tabs.query({ audible: true }),
    browser.tabs.query({ active: true, currentWindow: true })
  ]);
  const playingTabs = (audibleTabs || []).filter(tab =>
    tab &&
    typeof tab.id === "number" &&
    !(tab.mutedInfo && tab.mutedInfo.muted)
  );
  const target = chooseNextAudibleTab(playingTabs, activeTabs && activeTabs[0]);
  if (!target) {
    debugLog("No audible tabs to activate");
    return;
  }

  // Focus failures should not prevent activating the tab.
  await browser.windows.update(target.windowId, { focused: true }).catch(onError);
  await browser.tabs.update(target.id, { active: true });
}

function removeHistoryEntriesByTabId(tabId) {
  let index = activeTabHistory.findIndex(entry => entry && entry.id === tabId);
  while (index > -1) {
    activeTabHistory.splice(index, 1);
    if (index < activeTabIndexOnHistory) {
      activeTabIndexOnHistory--;
    } else if (index === activeTabIndexOnHistory) {
      activeTabIndexOnHistory = Math.min(index, activeTabHistory.length - 1);
    }
    index = activeTabHistory.findIndex(entry => entry && entry.id === tabId);
  }
  if (activeTabHistory.length === 0) {
    activeTabIndexOnHistory = -1;
  }
  updatePrevNextMenuState();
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
    let targetTab;
    try {
      targetTab = await browser.tabs.get(targetTabId);
    } catch (error) {
      // A tab can disappear before tabs.onRemoved has updated our history.
      // Prune the stale entry so subsequent navigation doesn't hit it again.
      debugLog("Removing stale tab-history entry " + targetTabId);
      removeHistoryEntriesByTabId(targetTabId);
      return;
    }
    if (!targetTab || typeof targetTab.id !== "number") {
      removeHistoryEntriesByTabId(targetTabId);
      return;
    }
    targetTabId = targetTab.id;
    // The history may have changed while tabs.get() was pending. Re-find the
    // target instead of applying the stale index captured before the await.
    const currentTargetIndex = activeTabHistory.indexOf(target);
    if (currentTargetIndex === -1) {
      return;
    }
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

    // Re-check after the window/tab operations too; tab events may have changed
    // the history while those asynchronous operations were in flight.
    const finalTargetIndex = activeTabHistory.indexOf(target);
    if (finalTargetIndex !== -1) {
      activeTabIndexOnHistory = finalTargetIndex;
      updatePrevNextMenuState();
    }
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

  // Remove every occurrence of the closed tab from activeTabHistory.
  removeHistoryEntriesByTabId(tabId);

  // Tab protection: restore the closed tab if it was protected.
  const protectedIndex = protectedTabs.indexOf(tabId);
  if (protectedIndex > -1) {
    const protectedRecord = protectedTabRecords.get(tabId) || {};
    protectedTabs.splice(protectedIndex, 1);
    protectedTabRecords.delete(tabId);
    persistProtectedTabs();
    debugLog("Just closed a protected tab, attempting to restore.");
    restoreProtectedTab(protectedRecord, Date.now()).catch(onError);
  }

  updatePrevNextMenuState();
  scheduleProtectedTabPositionUpdate();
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

function getTabUrl(tab) {
  const rawUrl = tab.pendingUrl || tab.url || "";
  return rawUrl === "about:blank" ? (tab.pendingUrl || "") : rawUrl;
}

function getProtectedTabRecord(tab) {
  return {
    url: getTabUrl(tab),
    windowId: typeof tab.windowId === "number" ? tab.windowId : null,
    index: typeof tab.index === "number" ? tab.index : null,
    cookieStoreId: tab.cookieStoreId || null,
    lastAccessed: typeof tab.lastAccessed === "number" ? tab.lastAccessed : null,
    title: (tab.title || "").replace(/^🛡 /, "")
  };
}

function applyProtectionIndicator(tabId) {
  browser.tabs.executeScript(tabId, { code: addIconToTitleCode }).catch(function (error) {
    // Some Firefox pages (about:, AMO, etc.) do not allow script injection.
    debugLog("Could not apply protected-tab indicator: " + error);
  });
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
    protectedTabRecords.set(tab.id, getProtectedTabRecord(tab));
    applyProtectionIndicator(tab.id);
  } else {
    debugLog("Was a protected tab, unprotecting");
    protectedTabs.splice(ix, 1);
    protectedTabRecords.delete(tab.id);
    browser.tabs.executeScript(tab.id, { code: removeIconFromTitleCode }).catch(onError);
  }
  persistProtectedTabs();
}

function persistProtectedTabs(options) {
  const debounce = !!(options && options.debounce);
  const write = function () {
    persistProtectedTabsTimer = null;
    const records = protectedTabs.map(function (tabId) {
      const record = protectedTabRecords.get(tabId) || {};
      return Object.assign({ tabId: tabId }, record);
    }).concat(pendingProtectedRecords);
    browser.storage.local.set({ protectedTabs: records }).catch(onError);
  };

  if (persistProtectedTabsTimer !== null) {
    window.clearTimeout(persistProtectedTabsTimer);
    persistProtectedTabsTimer = null;
  }
  if (debounce) {
    persistProtectedTabsTimer = window.setTimeout(write, 750);
    return;
  }
  write();
}

function getProtectedTabCandidates(record, tabs) {
  if (!record || !record.url || typeof record.index !== "number") {
    return [];
  }
  let candidates = tabs.filter(function (tab) {
    return getTabUrl(tab) === record.url && tab.index === record.index &&
      (!record.cookieStoreId || tab.cookieStoreId === record.cookieStoreId);
  });

  // Window IDs can change across browser restarts, so use them as a
  // disambiguator when possible, not as a mandatory cross-session identity.
  if (candidates.length > 1 && typeof record.windowId === "number") {
    const sameWindow = candidates.filter(tab => tab.windowId === record.windowId);
    if (sameWindow.length > 0) candidates = sameWindow;
  }
  if (candidates.length > 1 && typeof record.lastAccessed === "number") {
    const sameAccessTime = candidates.filter(tab =>
      typeof tab.lastAccessed === "number" && Math.abs(tab.lastAccessed - record.lastAccessed) <= 1000
    );
    if (sameAccessTime.length > 0) candidates = sameAccessTime;
  }
  if (candidates.length > 1 && record.title) {
    const sameTitle = candidates.filter(tab => (tab.title || "").replace(/^🛡 /, "") === record.title);
    if (sameTitle.length > 0) candidates = sameTitle;
  }
  return candidates;
}

function chooseTabForProtectedRecord(record, tabs) {
  // Never fall back to URL-only matching: duplicate tabs are common, and a
  // false positive would silently protect the wrong tab.
  const candidates = getProtectedTabCandidates(record, tabs);
  return candidates.length === 1 ? candidates[0] : null;
}

function reconcileProtectedTabs(savedRecords, tabs) {
  const records = savedRecords.map(function (saved) {
    return typeof saved === "number" ? { tabId: saved } : saved;
  }).filter(record => record && typeof record === "object");
  const candidateLists = records.map(function (record) {
    if (typeof record.tabId === "number") {
      const sameId = tabs.find(tab => tab.id === record.tabId &&
        (!record.url || getTabUrl(tab) === record.url) &&
        (typeof record.index !== "number" || tab.index === record.index) &&
        (!record.cookieStoreId || tab.cookieStoreId === record.cookieStoreId));
      if (sameId) return [sameId];
    }
    return getProtectedTabCandidates(record, tabs);
  });

  // A tab proposed by more than one saved record is ambiguous; do not assign it.
  const proposalCounts = new Map();
  candidateLists.forEach(function (candidates) {
    candidates.forEach(tab => proposalCounts.set(tab.id, (proposalCounts.get(tab.id) || 0) + 1));
  });

  const unresolved = [];
  records.forEach(function (record, index) {
    const candidates = candidateLists[index];
    if (candidates.length !== 1 || proposalCounts.get(candidates[0].id) !== 1) {
      if (record.url) unresolved.push(record);
      return;
    }
    const tab = candidates[0];
    if (!protectedTabs.includes(tab.id)) protectedTabs.push(tab.id);
    protectedTabRecords.set(tab.id, getProtectedTabRecord(tab));
    applyProtectionIndicator(tab.id);
  });
  pendingProtectedRecords = unresolved;
  persistProtectedTabs();
}

function findRecentlyClosedTab(sessionInfos, protectedRecord, closedAt) {
  if (!protectedRecord || !protectedRecord.url || typeof protectedRecord.index !== "number") {
    return null;
  }

  const candidates = (sessionInfos || []).filter(function (sessionInfo) {
    const tab = sessionInfo && sessionInfo.tab;
    if (!tab || !tab.sessionId || claimedProtectedSessionIds.has(tab.sessionId)) return false;
    if (tab.url !== protectedRecord.url || tab.index !== protectedRecord.index) return false;
    if (protectedRecord.cookieStoreId && tab.cookieStoreId !== protectedRecord.cookieStoreId) return false;
    if (typeof protectedRecord.lastAccessed !== "number" ||
        typeof tab.lastAccessed !== "number" ||
        Math.abs(tab.lastAccessed - protectedRecord.lastAccessed) > 1000) return false;
    if (protectedRecord.title && tab.title &&
        tab.title.replace(/^🛡 /, "") !== protectedRecord.title) return false;

    // sessions.Session.lastModified is milliseconds since the epoch, like
    // Date.now(). It may be present in the first query after onRemoved, so do
    // not exclude sessions merely because they were in a post-close snapshot.
    if (typeof sessionInfo.lastModified !== "number" || typeof closedAt !== "number") return false;
    if (Math.abs(sessionInfo.lastModified - closedAt) > 5000) return false;
    return true;
  });

  // Only restore when exactly one session satisfies the identifying criteria.
  return candidates.length === 1 ? candidates[0] : null;
}

function wait(milliseconds) {
  return new Promise(resolve => window.setTimeout(resolve, milliseconds));
}

async function restoreProtectedTab(protectedRecord, closedAt) {
  // Firefox may publish the recently-closed session shortly after tabs.onRemoved.
  // Do not snapshot/exclude the current list: it may already contain the target.
  for (let attempt = 0; attempt < 10; attempt++) {
    const sessionInfos = await browser.sessions.getRecentlyClosed();
    const match = findRecentlyClosedTab(sessionInfos || [], protectedRecord, closedAt);
    if (match) {
      claimedProtectedSessionIds.add(match.tab.sessionId);
      try {
        const session = await browser.sessions.restore(match.tab.sessionId);
        const restoredTab = session && session.tab;
        if (!restoredTab || typeof restoredTab.id !== "number") {
          debugLog("Firefox did not return a restored tab for the protected session.");
          return;
        }
        if (!protectedTabs.includes(restoredTab.id)) protectedTabs.push(restoredTab.id);
        protectedTabRecords.set(restoredTab.id, getProtectedTabRecord(restoredTab));
        persistProtectedTabs();
        applyProtectionIndicator(restoredTab.id);
        scheduleProtectedTabPositionUpdate();
        return;
      } finally {
        claimedProtectedSessionIds.delete(match.tab.sessionId);
      }
    }
    if (attempt < 9) await wait(100);
  }
  debugLog("Could not confidently identify the recently closed protected tab; no session was restored.");
}

function schedulePendingProtectedReconciliation(delay) {
  if (pendingProtectedRecords.length === 0) return;
  if (pendingProtectedReconcileTimer !== null) {
    window.clearTimeout(pendingProtectedReconcileTimer);
  }
  pendingProtectedReconcileTimer = window.setTimeout(function () {
    pendingProtectedReconcileTimer = null;
    browser.tabs.query({}).then(function (tabs) {
      const records = pendingProtectedRecords.slice();
      reconcileProtectedTabs(records, tabs);
    }, onError);
  }, typeof delay === "number" ? delay : 1000);
}

function retryPendingProtectedRecords() {
  // Reconcile against the complete tab set, not just the tab that happened to
  // emit onUpdated. This prevents the first duplicate URL to load winning.
  schedulePendingProtectedReconciliation(1000);
}

function scheduleProtectedTabPositionUpdate() {
  if (protectedPositionUpdateTimer !== null) {
    window.clearTimeout(protectedPositionUpdateTimer);
  }
  protectedPositionUpdateTimer = window.setTimeout(function () {
    protectedPositionUpdateTimer = null;
    if (protectedTabs.length === 0) return;
    browser.tabs.query({}).then(function (tabs) {
      const tabsById = new Map(tabs.map(tab => [tab.id, tab]));
      protectedTabs.forEach(function (tabId) {
        const tab = tabsById.get(tabId);
        if (!tab) return;
        const previous = protectedTabRecords.get(tabId) || {};
        const next = getProtectedTabRecord(tab);
        if (!next.url && previous.url) next.url = previous.url;
        protectedTabRecords.set(tabId, next);
      });
      persistProtectedTabs({ debounce: true });
    }, onError);
  }, 50);
}

function handleProtectedTabUpdated(tabId, changeInfo, tab) {
  if (changeInfo.pinned !== undefined) {
    scheduleProtectedTabPositionUpdate();
  }
  if (protectedTabs.includes(tabId)) {
    const hasMetadataChange = !!(changeInfo.url || changeInfo.title || changeInfo.status === "complete");
    if (hasMetadataChange) {
      const previous = protectedTabRecords.get(tabId) || {};
      const next = getProtectedTabRecord(tab);
      // Don't overwrite a known URL with a transient blank/about:blank value.
      if (!next.url && previous.url) {
        next.url = previous.url;
      }
      protectedTabRecords.set(tabId, next);
      persistProtectedTabs({ debounce: true });
    }

    const shouldEnsureIndicator =
      changeInfo.status === "complete" ||
      (changeInfo.title && tab && tab.status === "complete");
    if (shouldEnsureIndicator) {
      const title = (tab && tab.title) || "";
      if (!title.startsWith("🛡 ")) {
        applyProtectionIndicator(tabId);
      }
    }
    return;
  }

  // Retry unresolved protected records once a restored tab settles on a real URL.
  if (pendingProtectedRecords.length > 0 && (changeInfo.url || changeInfo.status === "complete")) {
    retryPendingProtectedRecords();
  }
}

function trimActiveTabHistory() {
  if (activeTabHistory.length <= maxActiveTabHistorySize) return;
  // Preserve as many entries immediately preceding the current one as possible,
  // then keep forward entries only when there is room.
  const maxStart = activeTabHistory.length - maxActiveTabHistorySize;
  const start = activeTabIndexOnHistory < 0
    ? maxStart
    : Math.min(maxStart, Math.max(0, activeTabIndexOnHistory - maxActiveTabHistorySize + 1));
  activeTabHistory = activeTabHistory.slice(start, start + maxActiveTabHistorySize);
  activeTabIndexOnHistory = activeTabIndexOnHistory < 0
    ? -1
    : Math.max(0, activeTabIndexOnHistory - start);
  updatePrevNextMenuState();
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

    trimActiveTabHistory();

    if (Array.isArray(result.newDomainGroup)) {
      newDomainGroup = result.newDomainGroup;
    } else {
      debugLog("Did not find any saved domain groups.");
      newDomainGroup = [];
    }

    // Load protected-tab records once. Older versions stored only numeric tab
    // IDs; those remain supported when the same browser session is still alive.
    if (!protectedTabsLoaded) {
      protectedTabsLoaded = true;
      const savedProtectedTabs = Array.isArray(result.protectedTabs)
        ? result.protectedTabs.slice()
        : [];
      pendingProtectedRecords = savedProtectedTabs.map(function (saved) {
        return typeof saved === "number" ? { tabId: saved } : saved;
      }).filter(record => record && typeof record === "object");
      // Give Firefox's session restore a short quiet period so duplicate URLs
      // from other windows are less likely to arrive after an early match.
      schedulePendingProtectedReconciliation(1500);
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
browser.tabs.onUpdated.addListener(handleProtectedTabUpdated);
browser.tabs.onCreated.addListener(function () {
  scheduleProtectedTabPositionUpdate();
  retryPendingProtectedRecords();
});
browser.tabs.onMoved.addListener(scheduleProtectedTabPositionUpdate);
browser.tabs.onDetached.addListener(scheduleProtectedTabPositionUpdate);
browser.tabs.onAttached.addListener(scheduleProtectedTabPositionUpdate);

if (browser.commands.onChanged) {
  browser.commands.onChanged.addListener(refreshNavigationMenuTitles);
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
    case "next_audible_tab":
      debugLog("next_audible_tab");
      activateNextAudibleTab().catch(onError);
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
    case "nextAudibleTab":
      debugLog("nextAudibleTab");
      activateNextAudibleTab().catch(onError);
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
    case "nextAudibleTab":
      debugLog("next audible command message received");
      activateNextAudibleTab().catch(onError);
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
