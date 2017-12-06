//jshint esversion: 6

// function notifyBackgroundPage(e) {
//   var sending = browser.runtime.sendMessage({
//     message: "settingsSaved"
//   });
//   sending.then(handleResponse, handleError);
// }

function handleResponse(message) {
  console.log(`Message from the background script:  ${message.response}`);
}

function saveOptions(e) {
  e.preventDefault();
  console.log("Saving preferences...");

  browser.storage.local.set({
    maxActiveTabHistorySize: document.querySelector("#maxActiveTabHistorySize").value,
    maxClosedTabHistorySize: document.querySelector("#maxClosedTabHistorySize").value,
    previousActiveTabKey:document.querySelector("#previousActiveTabKey").value,
    nextActiveTabKey: document.querySelector("#nextActiveTabKey").value
  });



  // console.dir(window);
  //restart the extension
  // browser.runtime.reload();
}

var defaults={
  maxActiveTabHistorySize:100,
  maxClosedTabHistorySize:10,
  previousActiveTabKey:"MacCtrl+Shift+Left",
  nextActiveTabKey: "MacCtrl+Shift+Right"
};

//set shortcuts based on platform
function updateDefaultsForPlatform(){
  switch(browser.runtime.PlatformOs){
    case "mac":
    defaults.previousActiveTabKey="MacCtrl+Shift+Left";
    defaults.nextActiveTabKey="MacCtrl+Shift+Right";
    break;
    default:
    defaults.previousActiveTabKey="Ctrl+Shift+Left";
    defaults.nextActiveTabKey="Ctrl+Shift+Right";
  }

}

function restoreOptions() {

  function setCurrentChoice(result) {
    console.log("loaded options:");
    console.log(result);
    document.querySelector("#maxActiveTabHistorySize").value = result.maxActiveTabHistorySize || defaults.maxActiveTabHistorySize;
    document.querySelector("#maxClosedTabHistorySize").value = result.maxClosedTabHistorySize || defaults.maxClosedTabHistorySize;
    document.querySelector("#previousActiveTabKey").value = result.previousActiveTabKey || "MacCtrl+Shift+Left";
    document.querySelector("#nextActiveTabKey").value = result.nextActiveTabKey || "MacCtrl+Shift+Right";

  }

  function onError(error) {
    console.log(`Error: ${error}`);
  }

  var getting = browser.storage.local.get();
  getting.then(setCurrentChoice, onError);
}

document.addEventListener("DOMContentLoaded", restoreOptions);
document.querySelector("form").addEventListener("submit", saveOptions);
