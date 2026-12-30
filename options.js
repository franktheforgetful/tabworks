//jshint esversion: 6
"use strict";

var defaults = {
  maxActiveTabHistorySize: 100
};

// Shown as empty, illustrative rows when there are no saved groups yet.
// These are placeholders only: empty rows are never saved.
var suggestedGroups = [
  { name: "work", domains: "workdomain1.com, workdomain2.com" },
  { name: "social", domains: "facebook.com, x.com, instagram.com, pinterest.com" }
];

document.addEventListener("DOMContentLoaded", init);

function init() {
  document.querySelector("#addGroupBtn").addEventListener("click", function () {
    addGroupRow().querySelector(".group-name").focus();
  });

  document.querySelector("#groupRows").addEventListener("click", function (event) {
    var removeButton = event.target.closest(".remove-group");
    if (removeButton) {
      removeGroupRow(removeButton.closest("tr"));
    }
  });

  document.querySelector("#optionsForm").addEventListener("submit", saveOptions);
  document.querySelector("#manageShortcutsBtn").addEventListener("click", openShortcutSettings);

  refreshShortcutDisplay();
  if (browser.commands.onChanged) {
    browser.commands.onChanged.addListener(refreshShortcutDisplay);
  }

  restoreOptions();
}

function createGroupRow(group) {
  var template = document.querySelector("#groupRowTemplate");
  var row = template.content.firstElementChild.cloneNode(true);

  if (group) {
    row.querySelector(".group-name").value = group.name || "";
    row.querySelector(".group-domains").value = Array.isArray(group.tabList)
      ? group.tabList.join(", ")
      : (group.tabList || "");
  }

  return row;
}

function addGroupRow(group) {
  var row = createGroupRow(group);
  document.querySelector("#groupRows").appendChild(row);
  return row;
}

function removeGroupRow(row) {
  var name = row.querySelector(".group-name").value.trim();
  var label = name ? '"' + name + '"' : "this empty row";

  if (window.confirm("Delete " + label + "?")) {
    row.remove();
  }
}

function renderGroups(groups) {
  var rows = document.querySelector("#groupRows");
  rows.innerHTML = "";

  if (groups.length === 0) {
    suggestedGroups.forEach(function (suggestion) {
      var row = addGroupRow();
      row.querySelector(".group-name").placeholder = suggestion.name;
      row.querySelector(".group-domains").placeholder = suggestion.domains;
    });
    return;
  }

  groups.forEach(function (group) {
    addGroupRow(group);
  });
}

function showError(message) {
  var error = document.querySelector("#formError");
  error.textContent = message;
  error.hidden = !message;
}

var saveStatusTimeout = null;

function showStatus(message) {
  var status = document.querySelector("#saveStatus");
  status.textContent = message;
  if (saveStatusTimeout !== null) {
    window.clearTimeout(saveStatusTimeout);
  }
  saveStatusTimeout = window.setTimeout(function () {
    status.textContent = "";
    saveStatusTimeout = null;
  }, 2000);
}

function showShortcutStatus(message) {
  document.querySelector("#shortcutStatus").textContent = message;
}

function findCommand(commands, name) {
  return commands.find(function (command) {
    return command.name === name;
  });
}

function refreshShortcutDisplay() {
  browser.commands.getAll().then(function (commands) {
    var previousCommand = findCommand(commands, "previousActiveTab");
    var nextCommand = findCommand(commands, "nextActiveTab");
    var audibleCommand = findCommand(commands, "nextAudibleTab");

    document.querySelector("#previousShortcutValue").textContent =
      previousCommand && previousCommand.shortcut ? previousCommand.shortcut : "Not set";
    document.querySelector("#nextShortcutValue").textContent =
      nextCommand && nextCommand.shortcut ? nextCommand.shortcut : "Not set";
    document.querySelector("#nextAudibleShortcutValue").textContent =
      audibleCommand && audibleCommand.shortcut ? audibleCommand.shortcut : "Not set";
    showShortcutStatus("");
  }, function (error) {
    showShortcutStatus("Could not read shortcuts: " + error);
  });
}

function openShortcutSettings() {
  showShortcutStatus("");

  if (typeof browser.commands.openShortcutSettings !== "function") {
    showShortcutStatus("Open about:addons and use the gear menu → Manage Extension Shortcuts.");
    return;
  }

  try {
    var opening = browser.commands.openShortcutSettings();
    if (opening && typeof opening.then === "function") {
      opening.catch(function (error) {
        showShortcutStatus("Could not open shortcut settings: " + error);
      });
    }
  } catch (error) {
    showShortcutStatus("Could not open shortcut settings: " + error);
  }
}

function collectGroups() {
  var rows = document.querySelectorAll("#groupRows tr.group-row");
  var groups = [];

  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    var nameInput = row.querySelector(".group-name");
    var domainsInput = row.querySelector(".group-domains");
    var name = nameInput.value.trim();
    var domains = domainsInput.value
      .split(",")
      .map(function (domain) { return domain.trim(); })
      .filter(function (domain) { return domain.length > 0; });

    // Empty suggestion rows are ignored and never saved.
    if (!name && domains.length === 0) {
      continue;
    }
    if (!name) {
      nameInput.focus();
      throw new Error("Please give every group a name, or clear the row.");
    }
    if (domains.length === 0) {
      domainsInput.focus();
      throw new Error('Please add at least one domain for the group "' + name + '".');
    }

    groups.push({
      name: name,
      tabList: Array.from(new Set(domains))
    });
  }

  return groups;
}

function saveOptions(event) {
  event.preventDefault();
  showError("");

  var maxSize = parseInt(document.querySelector("#maxActiveTabHistorySize").value, 10);
  if (!Number.isFinite(maxSize) || maxSize < 1) {
    document.querySelector("#maxActiveTabHistorySize").focus();
    showError("Active Tab History Size must be a positive number.");
    return;
  }

  var groups;
  try {
    groups = collectGroups();
  } catch (error) {
    showError(error.message);
    return;
  }

  browser.storage.local.set({
    maxActiveTabHistorySize: maxSize,
    newDomainGroup: groups
  }).then(function () {
    showStatus("Saved");
  }, onError);
}

function restoreOptions() {
  browser.storage.local.get().then(function (result) {
    document.querySelector("#maxActiveTabHistorySize").value =
      result.maxActiveTabHistorySize || defaults.maxActiveTabHistorySize;

    var groups = Array.isArray(result.newDomainGroup)
      ? result.newDomainGroup.filter(function (group) {
          return group && typeof group === "object";
        })
      : [];
    renderGroups(groups);
  }, onError);
}

function onError(error) {
  console.log("Error: " + error);
  showError("Could not load or save settings: " + error);
}
