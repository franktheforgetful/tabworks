//jshint esversion: 6
querying = browser.tabs.query({currentWindow: true, active: true});
querying.then(onStart);

function tabCoordinate(tabId,windowId){
  this.tabId=tabId;
  this.windowId=windowId;
}

var debugMode=true;
var activeTabHistory=[];
var maxActiveTabHistorySize=100;
var activeTabIndexOnHistory=-1;
var justUsedNavButton=false;
var activeTabUrl="";

function onError(error) {
  debugLog(`Error: ${error}`);
}

function onStart(tabs){
  debugLog("onStart");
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

//creating the close by hostname menu entry
browser.menus.create({
  id: "close_host",
  title: "♻︎ Close all Tabs like this (by hostname)",
  enabled:true,
  contexts: ["all","tab"]
}, onCreated);

browser.menus.create({
  id: "sort_by_url",
  title: "📶 Sort Tabs by URL",
  enabled:true,
  contexts: ["all","tab"]
}, onCreated);

browser.menus.create({
  id: "sort_by_access",
  title: "📶 Sort Tabs by Access Time",
  enabled:true,
  contexts: ["all","tab"]
}, onCreated);

function onGotActiveTab(tabInfo){
  debugLog("onGotActiveTab");
  debugLog(tabInfo);
  activeTabUrl=tabInfo.url;
  // browser.menus.update("close_host",{
  //   title: "Close Tabs on "+extractFqdn(activeTabUrl),
  // });
}

function handleActivated(activeInfo) {
  debugLog("Tab " + activeInfo.tabId +  " was activated");
  activeTabUrl=""; //resetting it while the async retrieval takes place
  var gettingActive = browser.tabs.get(activeInfo.tabId);
  gettingActive.then(onGotActiveTab, onError);
  if(justUsedNavButton){
    justUsedNavButton=false;
    //activeTabIndexOnHistory is set on the nagivation method.
  }else{
    if(activeTabIndexOnHistory<activeTabHistory.length-1){ //it's not the last element
    activeTabHistory.splice(activeTabIndexOnHistory+1,0,new tabCoordinate(activeInfo.tabId,activeInfo.windowId));
    activeTabIndexOnHistory++;
    if(activeTabHistory.length>maxActiveTabHistorySize){
      discardedTab=activeTabHistory.shift();
      activeTabIndexOnHistory--;
    }
  }else{ // it's the last element
  activeTabHistory.push(new tabCoordinate(activeInfo.tabId,activeInfo.windowId));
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
if(activeTabIndexOnHistory<activeTabHistory.length-1){ //it's not the last one
browser.menus.update("next",{
  enabled:true
});
}else{
  browser.menus.update("next",{
    enabled:false
  });
}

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

  previousTabIdIndex=0;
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
  hostname=extractFqdn(tab.url);
  debugLog("hostname: "+hostname);
  var querying = browser.tabs.query({url: "*://"+hostname+"/*"});

  querying.then(closeTabs,onError);
}

function extractFqdn(url){
  debugLog("extractFqdn: "+url);
  link=document.createElement("a");
  link.href=url;
  debugLog("link:");
  debugLog(link);
  return link.hostname;
}
function getUrlWithoutProtocol(url){
  debugLog("extractFqdn: "+url);
  link=document.createElement("a");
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
  //remove closed tab from activeTabHistory
  // ix=activeTabHistory.indexOf(tabId);
  ix=activeTabHistory.find(function(value){
    return value.tabId===tabId;
  });
  while(ix>-1){
    activeTabHistory.splice(ix,1); //remove the element
    if(ix>=activeTabIndexOnHistory){
      activeTabIndexOnHistory--; // if the shortening happens before the active tab index update the index.
    }
    ix=activeTabHistory.find(function(value){ // search again
      return value.tabId===tabId;
    });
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
  url1=getUrlWithoutProtocol(tab1.url);
  url2=getUrlWithoutProtocol(tab2.url);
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
if (tab1.lastAccessed < tab2.lastAccessed)
return -1;
if (tab1.lastAccessed > tab2.lastAccessed)
return 1;
return 0;
}

function compareTabsByX(tab1,tab2){
  if (tab1.url < tab2.url)
  return -1;
  if (tab1.url > tab2.url)
  return 1;
  return 0;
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
  }
});

browser.commands.onCommand.addListener(function(command) {
  debugLog("commandListener");
  switch (command) {
    case "previous-tab":
    debugLog("previous");
    previousClicked();
    break;
    case "next-tab":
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
