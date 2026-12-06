//jshint esversion: 6


// function tabCoordinate(tabId,windowId){
//   this.id=tabId;
//   this.windowId=windowId;
//   this.tabProtected=false;
//   this.url="";
// }
//
// function tabCoordinate(tabId,windowId,tabProtected){
//   this.id=tabId;
//   this.windowId=windowId;
//   this.tabProtected=tabProtected;
//   this.url="";
// }
// function tabCoordinate(tabId,windowId,tabProtected,url){
//   this.id=tabId;
//   this.windowId=windowId;
//   this.tabProtected=tabProtected;
//   this.url=url;
// }

var defaults={
  maxActiveTabHistorySize:100,
  // maxClosedTabHistorySize:10,
  previousActiveTabKey:"MacCtrl+Shift+Left",
  nextActiveTabKey: "MacCtrl+Shift+Right"
};
var addIconToTitleCode="document.title='🛡 '+document.title;";
//the unicode symbol counts as 2 chars!
var removeIconFromTitleCode="if(document.title.substring(0,3)==='🛡 '){console.log('removing icon');document.title=document.title.substring(3);}";
// var removeIconFromTitleCode="console.log('removing icon');console.log('XXX'+document.title.substring(0,3)+'XXX');document.title=document.title.substring(2);";

var debugMode=true;
var activeTabHistory=[];
// var closedTabHistory=[];
var protectedTabs=[];
var maxActiveTabHistorySize=100;
// var maxClosedTabHistorySize=10;
var activeTabIndexOnHistory=-1;
var justUsedNavButton=false;
var activeTabUrl="";
var platformOS="NOT_LOADED";

// function tabGroup(name, tabList){
//   this.name=name;
//   this.tabTlist=tabList;
// }
// var tabGroup1=new tabGroup("social",["facebook.com","twitter.com", "instagram.com"]);
// var tabGroup2=new tabGroup("shopping",["amazon.it", "amazon.de", "amazon.fr","ebay.com","bol.com"]);
// var tabGroups=[tabGroup1,tabGroup2];
loadSavedOptions();

let querying = browser.tabs.query({currentWindow: true, active: true});
querying.then(startActiveTabHistoryTracking);


function onError(error) {
  debugLog(`Error: ${error}`);
}

function prettifyShortcutString(shortcut){
  // browser.runtime.get
  switch(this.parent.platformOs){
    case "mac":
    shortcut=shortcut.replace("Ctrl","⌘").replace("Command","⌘").replace("Shift","⇧").replace("MacCtrl","⌃").replace("Alt","⌥").replace("+","");
    break;
    default:
  }
  return this.parent.platformOs+" AAA "+shortcut;
  }

  function startActiveTabHistoryTracking(tabs){
    debugLog("startActiveTabHistoryTracking");
    activeTabHistory.push(tabs[0]);
    activeTabIndexOnHistory=0;

    var getCommands = browser.commands.getAll();
    getCommands.then(createPrevAndNextTabMenus);
    // browser.runtime.getPlatformInfo().then(function(result){this.parent.platformOS= result;});
    browser.runtime.getPlatformInfo().then(function(result){this.parent.platformOS= result.os;});

  }

  function createPrevAndNextTabMenus(commands){
    //creating the previous tab menu entry

    browser.menus.create({
      id: "previous",
      title: "◀️ Previous Tab " + prettifyShortcutString(commands.find(command => command.name ==="previousActiveTab").shortcut), //TODO: make shortcut text dynamic
      // icons: {"50":"/media/back-50.png"},
      enabled:false,
      contexts: ["all","tab"]
    }, onCreated);

    //creating the next tab menu entry
    browser.menus.create({
      id: "next",
      title: "▶️ Next Tab (^↑▶)", //TODO: make shortcut text dynamic
      // icons: {"50":"/media/forward-50.png"},
      enabled:false,
      contexts: ["all","tab"]
    }, onCreated);
  }


  function createMenus(){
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

    browser.menus.create({
      id: "close_tabs_by_group_container",
      title: "Close tabs of group: ...",
      enabled:true,
      contexts: ["tab"]
    }, createCloseByGroupMenus);

    function test(sss){
      debugLog("onclick from menu for closing tabgroup");
      debugLog(this);
      // alert("test");
    }

    function createCloseByGroupMenus(){
      // for(i=0; i<domainGroupName.length;i++){
      //   browser.menus.create({
      //     id: "close_by_group"+i,
      //     parentId:"close_tabs_by_group_container",
      //     title: domainGroupName[i],
      //     enabled:true,
      //     contexts: ["tab"]
      //   }, onCreated);
      //
      // }
      for(let i=0; i<newDomainGroup.length;i++){
        browser.menus.create({
          id: "close_by_group"+i,
          parentId:"close_tabs_by_group_container",
          title: newDomainGroup[i].name,
          onclick:function(){
            closeByDomainGroup(i);
          },
          enabled:true,
          contexts: ["tab"]
        }, onCreated);

      }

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
      title: "🗑 Close all Tabs like this (by hostname)",
      enabled:true,
      contexts: ["all","tab"]
    }, onCreated);

    //creating the close by hostname menu entry
    browser.menus.create({
      id: "close_domain",
      title: "🗑 Close all Tabs like this (by domain)",
      enabled:true,
      contexts: ["all","tab"]
    }, onCreated);

    browser.menus.create({
      id: "close_unaccessed_container",
      title: "🗑 Close Tabs not Accessed for longer than ⏱...",
      enabled:true,
      contexts: ["tab"]
    }, createCloseByLastAccessMenus);

    browser.menus.create({
      id: "protect",
      title: "Protect/Unprotect",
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

    // browser.menus.create({
    //   id: "undo_close",
    //   title: "↩️ Reopen last closed Tab",
    //   enabled:false,
    //   contexts: ["tab"]
    // }, onCreated);

    //creating the close by hostname menu entry
    browser.menus.create({
      id: "open_settings",
      title: "⚙ Settings ...",
      enabled:true,
      contexts: ["all","tab"],
      onclick:function(){
        var opening = browser.runtime.openOptionsPage();
        opening.then(function(){console.log("Opened Settings")}, function(){console.log("Error opening Settings")});
      },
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
        activeTabHistory.splice(activeTabIndexOnHistory+1,0,tabInfo);
        activeTabIndexOnHistory++;
        if(activeTabHistory.length>maxActiveTabHistorySize){
          discardedTab=activeTabHistory.shift();
          activeTabIndexOnHistory--;
        }
      }else{
        // it's the last element
        activeTabHistory.push(tabInfo);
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
    previousTabId=activeTabHistory[previousTabIdIndex].id;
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
    nextTabId=activeTabHistory[nextTabIdIndex].id;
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

  function closeByDomain(info,tab){
    // var querying = browser.tabs.query({url: "*://*.mozilla.org/*"});
    var domain=extractDomain(tab.url);
    debugLog("hostname: "+domain);
    var querying = browser.tabs.query({url: "*://*."+domain+"/*"});

    querying.then(closeTabs,onError);
  }

  function closeByDomainGroup(i){

    console.log("closeByDomainGroup("+i+")");
    var suffix="*";
    for(j=0;j<newDomainGroup[i].tabList.length;j++){
      console.log("Gonna close all tabs on: '"+ newDomainGroup[i].tabList[j]+"'");
      var querying = browser.tabs.query({url: "*://*."+newDomainGroup[i].tabList[j]+"/*"});

      querying.then(closeTabs,onError);
    }


  }

  function extractFqdn(url){
    debugLog("extractFqdn: "+url);
    var link=document.createElement("a");
    link.href=url;
    debugLog("link:");
    debugLog(link);
    return link.hostname;
  }

  function extractDomain(url){
    var fqdn=extractFqdn(url);
    var components= fqdn.split(".");
    if (components.length<2){
      return components.join(".");
    }else{
      return components[components.length-2]+"."+components[components.length-1];
    }
  }

  function getUrlWithoutProtocol(url){
    debugLog("getUrlWithoutProtocol: "+url);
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
      return value.id===tabId;
    });
    while(ix>-1){
      closedTab=activeTabHistory.splice(ix,1)[0]; //remove the element
      debugLog("closedTab:");
      debugLog(closedTab);
      if(ix>=activeTabIndexOnHistory){
        activeTabIndexOnHistory--; // if the shortening happens before the active tab index update the index.
      }
      ix=activeTabHistory.find(function(value){ // search again
        return value.id===tabId;
      });
    }

    // closedTabHistory.push(closedTab);
    // if(closedTabHistory.length>maxClosedTabHistorySize){
    //   discardedTab=closedTabHistory.shift();
    // }
    // if(closedTabHistory.length>0){
    //   browser.menus.update("undo_close",{
    //     enabled:true
    //   });
    // }else{
    //   browser.menus.update("undo_close",{
    //     enabled:false
    //   });
    // }

    //tab protection code:

    var restoreClosedProtected=function(){
      if (!sessionInfos.length) {
        console.log("No sessions found");
        return;
      }
      let sessionInfo = sessionInfos[0];
      if (sessionInfo.tab && sessionInfo.tab.id == tabId) {
        browser.sessions.restore(sessionInfo.tab.sessionId);
      } else {
        browser.sessions.restore(sessionInfo.window.sessionId);
      }

    };
    ix=protectedTabs.indexOf(tabId);
    console.log("ix:");
    console.log(ix);
    if(ix>-1){
      console.log("Just clsoed a protected tab!");
      var gettingSessions = browser.sessions.getRecentlyClosed({

      });
      gettingSessions.then(restoreClosedProtected, onError);
    }

  }

  function restoreClosedProtected(sessionInfos) {
    debugLog("restoreClosedProtected");
    if (!sessionInfos.length) {
      console.log("No sessions found");
      return;
    }
    let sessionInfo = sessionInfos[0];
    if (sessionInfo.tab) {
      browser.sessions.restore(sessionInfo.tab.sessionId);
    } else {
      browser.sessions.restore(sessionInfo.window.sessionId);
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
    var minutes=parseInt(info.menuItemId.replace("close_unaccessed_","").replace("_mins",""));
    debugLog("minutes_1: ");
    debugLog(minutes);
    closeTabsByUnaccessedTimePre(minutes);
  }

  function closeTabsByUnaccessedTimePre(minutes){
    var tabsQuery = browser.tabs.query({currentWindow: true}); //here i can filter this window only if necessary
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
  //   browser.tabs.update(tab.id,{pinned:!tab.pinned});
  //
  // }

  function protectClicked(info,tab){
    debugLog("protectClicked");
    // debugLog("info");
    //
    // debugLog(info);
    // debugLog("tab");
    // debugLog(tab);
    var ix=protectedTabs.indexOf(tab.id);
    if(ix==-1){
      //it was not protected
      debugLog("Was not a protected tab, protecting");
      protectedTabs.push(tab.id);
      browser.tabs.executeScript(
        tab.id,
        {
          code:addIconToTitleCode
        }
      );
    }else{
      debugLog("Was a protected tab, unprotecting");
      protectedTabs.splice(ix,1);
      browser.tabs.executeScript(
        tab.id,
        {
          code:removeIconFromTitleCode
        }
      );
    }

  }

  // function undoCloseTabClicked(info,tab){
  //   debugLog("undoCloseTabClicked, closedTabHistory:");
  //   debugLog(closedTabHistory);
  //   var lastClosedTab=closedTabHistory.pop();
  //   debugLog("lastClosedTab:");
  //   debugLog(lastClosedTab);
  //
  //   var creating = browser.tabs.create({url:lastClosedTab.url,windowId:lastClosedTab.windowId,active:lastClosedTab.active,index:lastClosedTab.index,pinned:lastClosedTab.pinned});
  //   if(closedTabHistory.length>0){
  //     browser.menus.update("undo_close",{
  //       enabled:true
  //     });
  //   }else{
  //     browser.menus.update("undo_close",{
  //       enabled:false
  //     });
  //   }
  //
  // }

  function loadSavedOptions() {
    debugLog("loading options");

    function setLocalVariables(result) {
      debugLog("loaded options in tabworks.js:");
      debugLog(result);
      function setCommandsSettings(commands){
        commands.forEach(function(command) {
          debugLog("command:");
          debugLog(command);
          //No longer used, adopting firefox built-in keyboard shortcut managment
          // if(result[command.name+"Key"]){
          //   command.shortcut=result[command.name+"Key"];
          //   debugLog("For command: "+command.name);
          //   debugLog("set command.shortcut: "+command.shortcut);
          // }
        });
      }
      maxActiveTabHistorySize = result.maxActiveTabHistorySize || defaults.maxActiveTabHistorySize;
      // maxClosedTabHistorySize = result.maxClosedTabHistorySize || defaults.maxClosedTabHistorySize;

      // if(result.domainGroupName && result.domainGroup){
      //   domainGroupName=result.domainGroupName;
      //   domainGroup=result.domainGroup;
      //   // for(let i=0;i<result.domainGroupName.length;i++){
      //   // document.querySelector("#domainGroup"+i+"Name").value = result["domainGroup"+i+"Name"];
      //   // document.querySelector("#domainGroup"+i+"Name").value =result.domainGroupName[i];
      //   // document.querySelector("#domainGroup"+i).value =result.domainGroup[i];
      //   // }
      //
      // }else{
      //   console.log("Did not find any saved domain groups.");
      // }

      if(result.newDomainGroup){
        domainGroupName=result.domainGroupName;
        domainGroup=result.domainGroup;
        newDomainGroup=result.newDomainGroup;
        // for(let i=0;i<result.domainGroupName.length;i++){
        // document.querySelector("#domainGroup"+i+"Name").value = result["domainGroup"+i+"Name"];
        // document.querySelector("#domainGroup"+i+"Name").value =result.domainGroupName[i];
        // document.querySelector("#domainGroup"+i).value =result.domainGroup[i];
        // }

      }else{
        console.log("Did not find any saved domain groups.");
      }

      var getCommands = browser.commands.getAll();
      getCommands.then(setCommandsSettings);
      createMenus();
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
      closeByHost(info,tab);
      break;
      case "close_domain":
      closeByDomain(info,tab);
      break;
      // case "close_domain_group":
      // closeByDomainGroup(info,tab);
      // break;
      case "sort_by_url":
      sortTabsByUrlClicked(info,tab);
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
      protectClicked(info,tab);
      break;

      // case "undo_close":
      // undoCloseTabClicked();
      // break;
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

  browser.menus.onShown.addListener(async function(info, tab) {
    // alert("onShown");
    var hostname=extractFqdn(tab.url);
    browser.menus.update("close_host",
    {
      title: "Close all tabs on: "+hostname
    }
  );
  var domain=extractDomain(tab.url);
  browser.menus.update("close_domain",
  {
    title: "Close all tabs on: "+domain
  }
);
browser.menus.refresh();




// Now use menus.create/update + menus.refresh.
});

browser.menus.onHidden.addListener(function() {
  //xxx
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
    sortTabsByUrlClicked(null,null);
    break;
    case "sort_by_access":
    sortTabsByAccessClicked(null,null);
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
  }

});
