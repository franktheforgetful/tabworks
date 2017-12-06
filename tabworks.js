//jshint esversion: 6


function tabCoordinate(tabId,windowId){
  this.tabId=tabId;
  this.windowId=windowId;
  this.tabProtected=false;
  this.url="";
}

function tabCoordinate(tabId,windowId,tabProtected){
  this.tabId=tabId;
  this.windowId=windowId;
  this.tabProtected=tabProtected;
  this.url="";
}
function tabCoordinate(tabId,windowId,tabProtected,url){
  this.tabId=tabId;
  this.windowId=windowId;
  this.tabProtected=tabProtected;
  this.url=url;
}

var defaults={
  maxActiveTabHistorySize:100,
  maxClosedTabHistorySize:10,
  previousActiveTabKey:"MacCtrl+Shift+Left",
  nextActiveTabKey: "MacCtrl+Shift+Right"
};


var debugMode=false;
var activeTabHistory=[];
var closedTabHistory=[];
var maxActiveTabHistorySize=100;
var maxClosedTabHistorySize=10;
var activeTabIndexOnHistory=-1;
var justUsedNavButton=false;
var activeTabUrl="";

querying = browser.tabs.query({currentWindow: true, active: true});
querying.then(startActiveTabHistoryTracking);

loadSavedOptions();


function onError(error) {
  debugLog(`Error: ${error}`);
}

function startActiveTabHistoryTracking(tabs){
  debugLog("startActiveTabHistoryTracking");
  activeTabHistory.push(new tabCoordinate(tabs[0].id,tabs[0].windowId));
  activeTabIndexOnHistory=0;

  //creating the previous tab menu entry
  browser.menus.create({
    id: "previous",
    title: "◀️ Previous Tab (^↑◀)",
    // icons: {"50":"/media/back-50.png"},
    enabled:false,
    contexts: ["all","tab"]
  }, onCreated);

  //creating the next tab menu entry
  browser.menus.create({
    id: "next",
    title: "▶️ Next Tab (^↑▶)",
    // icons: {"50":"/media/forward-50.png"},
    enabled:false,
    contexts: ["all","tab"]
  }, onCreated);

}

browser.menus.create({
  id: "sort_tabs_container",
  title: "📶 Sort Tabs by ...",
  enabled:true,
  contexts: ["tab"]
}, createSortMenus);

function createSortMenus(){
  browser.menus.create({
    id: "sort_by_url",
    parentId:"sort_tabs_container",
    title: "URL",
    enabled:true,
    contexts: ["tab"]
  }, onCreated);

  browser.menus.create({
    id: "sort_by_access",
    parentId:"sort_tabs_container",
    title: "last Access Time ⏱",
    enabled:true,
    contexts: ["tab"]
  }, onCreated);
}



// browser.menus.create({
//   id: "pin",
//   title: "📌 Pin/Unpin this Tab",
//   enabled:true,
//   contexts: ["tab"]
// }, onCreated);


//creating the close by hostname menu entry
browser.menus.create({
  id: "close_host",
  title: "♻︎ Close all Tabs like this (by hostname)",
  enabled:true,
  contexts: ["all","tab"]
}, onCreated);

browser.menus.create({
  id: "close_unaccessed_container",
  title: "⏱ Close Tabs not Accessed for longer than ...",
  enabled:true,
  contexts: ["tab"]
}, createCloseByLastAccessMenus);

browser.menus.create({
  id: "protect",
  title: "Protected",
  enabled:true,
  contexts: ["tab"]
}, onCreated);


function createCloseByLastAccessMenus(){
  browser.menus.create({
    id: "close_unaccessed_5_mins",
    parentId: "close_unaccessed_container",
    title: "5 minutes",
    enabled:true,
    contexts: ["tab"]
  }, onCreated);
  browser.menus.create({
    id: "close_unaccessed_15_mins",
    parentId: "close_unaccessed_container",
    title: "15 minutes",
    enabled:true,
    contexts: ["tab"]
  }, onCreated);
  browser.menus.create({
    id: "close_unaccessed_30_mins",
    parentId: "close_unaccessed_container",
    title: "30 minutes",
    enabled:true,
    contexts: ["tab"]
  }, onCreated);
  browser.menus.create({
    id: "close_unaccessed_60_mins",
    parentId: "close_unaccessed_container",
    title: "1 hour",
    enabled:true,
    contexts: ["tab"]
  }, onCreated);
  browser.menus.create({
    id: "close_unaccessed_120_mins",
    parentId: "close_unaccessed_container",
    title: "2 hours",
    enabled:true,
    contexts: ["tab"]
  }, onCreated);
  browser.menus.create({
    id: "close_unaccessed_240_mins",
    parentId: "close_unaccessed_container",
    title: "4 hours",
    enabled:true,
    contexts: ["tab"]
  }, onCreated);
}

function onGotActiveTab(tabInfo){
  debugLog("onGotActiveTab");
  debugLog(tabInfo);
  activeTabUrl=tabInfo.url;

  if(justUsedNavButton){
    justUsedNavButton=false;
    //activeTabIndexOnHistory is set on the nagivation method.
  }else{

    if(activeTabIndexOnHistory<activeTabHistory.length-1){ //it's not the last element
    activeTabHistory.splice(activeTabIndexOnHistory+1,0,new tabCoordinate(tabInfo.tabId,tabInfo.windowId));
    activeTabIndexOnHistory++;
    if(activeTabHistory.length>maxActiveTabHistorySize){
      discardedTab=activeTabHistory.shift();
      activeTabIndexOnHistory--;
    }
  }else{
    // it's the last element
    activeTabHistory.push(new tabCoordinate(tabInfo.tabId,tabInfo.windowId));
    if(activeTabHistory.length>maxActiveTabHistorySize){
      discardedTab=activeTabHistory.shift();
    }
    activeTabIndexOnHistory=activeTabHistory.length-1;
  }
  }
  debugLog(activeTabHistory);
  debugLog("activeTabHistory.length: "+activeTabHistory.length);
  debugLog("activeTabIndexOnHistory: "+activeTabIndexOnHistory);

  if(activeTabIndexOnHistory>0){
  browser.menus.update("previous",{
    enabled:true
  });
  }else{
  browser.menus.update("previous",{
    enabled:false
  });
  }
  if(activeTabIndexOnHistory<activeTabHistory.length-1){
  //it's not the last one
  browser.menus.update("next",{
    enabled:true
  });
  }else{
  browser.menus.update("next",{
    enabled:false
  });
  }

}

function handleActivated(activeInfo) {
  var discardedTab;
  debugLog("Tab " + activeInfo.tabId +  " was activated");
  activeTabUrl=""; //resetting it while the async retrieval takes place
  var gettingActive = browser.tabs.get(activeInfo.tabId);
  gettingActive.then(onGotActiveTab, onError);


}

function previousClicked(){
  debugLog("previousClicked!");
  activatePreviousTab();
}
function nextClicked(){
  debugLog("previousClicked!");
  activateNextTab();
}

function onCreated() {
  if (browser.runtime.lastError) {
    debugLog("error creating item:" + browser.runtime.lastError);
  } else {
    debugLog("item created successfully");
  }
}



function activatePreviousTab(){
  debugLog("activatePreviousTab!");
  justUsedNavButton=true;

  var previousTabIdIndex=0;
  if (activeTabIndexOnHistory>1){
    previousTabIdIndex=activeTabIndexOnHistory-1;
  }
  previousTabId=activeTabHistory[previousTabIdIndex].tabId;
  previousWindowId=activeTabHistory[previousTabIdIndex].windowId;
  currentWindowId=activeTabHistory[activeTabIndexOnHistory].windowId;
  debugLog("previousTabId:"+previousTabId);

  if(previousWindowId!==currentWindowId){
    browser.windows.update(previousWindowId,{focused:true});
  }
  browser.tabs.update(previousTabId,{active:true});
  activeTabIndexOnHistory=previousTabIdIndex;
  // debugLog("activatePreviousTab: after swithcing active tab");

}
function activateNextTab(){
  debugLog("activateNextTab!");
  justUsedNavButton=true;

  nextTabIdIndex=0;
  if (activeTabIndexOnHistory<activeTabHistory.length-1){
    nextTabIdIndex=activeTabIndexOnHistory+1;
  }
  nextTabId=activeTabHistory[nextTabIdIndex].tabId;
  debugLog("nextTabId:"+nextTabId);
  browser.tabs.update(nextTabId,{active:true});
  activeTabIndexOnHistory=nextTabIdIndex;
  // debugLog("activateNextTab: after swithcing active tab");

}

function closeByHost(info,tab){
  // var querying = browser.tabs.query({url: "*://*.mozilla.org/*"});
  var hostname=extractFqdn(tab.url);
  debugLog("hostname: "+hostname);
  var querying = browser.tabs.query({url: "*://"+hostname+"/*"});

  querying.then(closeTabs,onError);
}

function extractFqdn(url){
  debugLog("extractFqdn: "+url);
  var link=document.createElement("a");
  link.href=url;
  debugLog("link:");
  debugLog(link);
  return link.hostname;
}
function getUrlWithoutProtocol(url){
  debugLog("extractFqdn: "+url);
  var link=document.createElement("a");
  link.href=url;
  debugLog("link:");
  debugLog(link);

  return link.href.replace(link.protocol,"");
}


function doNothing(){

}

function handleRemoved(tabId, removeInfo) {
  debugLog("Tab: " + tabId + " is closing");
  debugLog("Window ID: " + removeInfo.windowId);
  debugLog("Window is closing: " + removeInfo.isWindowClosing);
  var closedTab;
  var discardedTab;
  //remove closed tab from activeTabHistory
  // ix=activeTabHistory.indexOf(tabId);
  var ix=activeTabHistory.find(function(value){
    return value.tabId===tabId;
  });
  while(ix>-1){
    closedTab=activeTabHistory.splice(ix,1)[0]; //remove the element
    if(ix>=activeTabIndexOnHistory){
      activeTabIndexOnHistory--; // if the shortening happens before the active tab index update the index.
    }
    ix=activeTabHistory.find(function(value){ // search again
      return value.tabId===tabId;
    });
  }
  // closedTabHistory.push(new tabCoordinate(tabId,removeInfo.windowId));
  closedTabHistory.push(closedTab);
  if(closedTabHistory.length>maxClosedTabHistorySize){
    discardedTab=closedTabHistory.shift();
  }
}

function closeTabs(tabs){
  debugLog("closeTabs: ");
  debugLog(tabs);
  for (let tab of tabs) {
    debugLog(tab.url);
    var removed=  browser.tabs.remove(tab.id);
    removed.then(doNothing,onError);
  }
}

function getCurrentWindowTabs() {
  return browser.tabs.query({currentWindow: true});
}



function sortTabsByUrlClicked(info,tab){
  debugLog("sortTabsByUrlClicked");
  var querying = browser.tabs.query({currentWindow: true});
  querying.then(sortTabsByUrl, onError);
}

function sortTabsByUrl(tabs){
  debugLog("sortTabsByUrl:");
  debugLog(tabs);
  tabs.sort(compareTabsByUrl);
  for(i=0;i<tabs.length;i++){
    browser.tabs.move(tabs[i].id, {index: i});
  }
}

function compareTabsByUrl(tab1,tab2){
  var url1=getUrlWithoutProtocol(tab1.url);
  var url2=getUrlWithoutProtocol(tab2.url);
  return url1.localeCompare(url2);
}

function sortTabsByAccessClicked(info,tab){
  debugLog("sortTabsByUrlClicked");
  var querying = browser.tabs.query({currentWindow: true});
  querying.then(sortTabsByAccess, onError);
}

function sortTabsByAccess(tabs){
  debugLog("sortTabsByAccess:");
  debugLog(tabs);
  tabs.sort(compareTabsByAccess);
  for(i=0;i<tabs.length;i++){
    browser.tabs.move(tabs[i].id, {index: i});
  }
}

function compareTabsByAccess(tab1,tab2){
  if (tab1.lastAccessed < tab2.lastAccessed){
    return -1;
  }
  if (tab1.lastAccessed > tab2.lastAccessed){
    return 1;
  }
  return 0;
}

function closeTabsByUnaccessedTimeClicked(info,tab){
  var tabsQuery = browser.tabs.query({});
  var minutes=parseInt(info.menuItemId.replace("close_unaccessed_","").replace("_mins",""));
  tabsQuery.then( function(tabs){closeTabsByUnaccessedTime(tabs,minutes);});
}


function closeTabsByUnaccessedTime(tabs,minutes){
  debugLog("closeTabsByUnaccessedTime");
  debugLog("minutes: ");
  debugLog(minutes);
  debugLog("tabs: ");
  debugLog(tabs);
  var nowTimestamp=Date.now();
  var toClose=tabs.filter(item => ((nowTimestamp-item.lastAccessed)/60000 > minutes ));
  closeTabs(toClose);
}

// function pinTabClicked(info,tab){
//   browser.tabs.update(tab.tabId,{pinned:!tab.pinned});
//
// }

function protectClicked(info,tab){
  // activeTabHistory

}

function undoCloseTabClicked(info,tab){
  lastClosedTab=closedTabHistory.pop();
  var creating = browser.tabs.create({

  }
);


}

function loadSavedOptions() {
  debugLog("loading options");

  function setLocalVariables(result) {
    debugLog("loaded options in tabworks.js:");
    debugLog(result);
    function setCommandsSettings(commands){
      commands.forEach(function(command) {
        debugLog("command:");
        debugLog(command);
        if(result[command.name+"Key"]){
          command.shortcut=result[command.name+"Key"];
          debugLog("For command: "+command.name);
          debugLog("set command.shortcut: "+command.shortcut);
        }
      });
    }
    maxActiveTabHistorySize = result.maxActiveTabHistorySize || defaults.maxActiveTabHistorySize;
    maxClosedTabHistorySize = result.maxClosedTabHistorySize || defaults.maxClosedTabHistorySize;

    var getCommands = browser.commands.getAll();
    getCommands.then(setCommandsSettings);
  }



  function onError(error) {
    console.log(`Error: ${error}`);
  }

  var getting = browser.storage.local.get();
  getting.then(setLocalVariables, onError);
}

browser.tabs.onRemoved.addListener(handleRemoved);

browser.tabs.onActivated.addListener(handleActivated);

//menu click menu handler
browser.menus.onClicked.addListener(function(info, tab) {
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
    closeByHost(info,tab);
    break;
    case "close_host":
    closeByHost(info,tab);
    break;
    case "sort_by_url":
    sortTabsByUrlClicked(info,tab);
    break;
    case "sort_by_access":
    sortTabsByAccessClicked(info,tab);
    break;
    case "sort_by_access":
    sortTabsByAccessClicked(info,tab);
    break;
    case "close_unaccessed_5_mins":
    case "close_unaccessed_15_mins":
    case "close_unaccessed_30_mins":
    case "close_unaccessed_60_mins":
    case "close_unaccessed_120_mins":
    case "close_unaccessed_240_mins":
    closeTabsByUnaccessedTimeClicked(info,tab);
    break;
    case "protect":
    protectClicked();
    break;
    case "undo_close":
    undoCloseTabClicked();
    break;
    // case "pin":
    // pinTabClicked(info,tab);
    // break;
  }
});

browser.storage.onChanged.addListener(loadSavedOptions);

browser.commands.onCommand.addListener(function(command) {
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
  }
});

//prints debugs to console if running in debug mode
function debugLog(message){
  if(debugMode){
    console.log(message);
  }
}
