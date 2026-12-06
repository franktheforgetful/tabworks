//jshint esversion: 6

// function notifyBackgroundPage(e) {
//   var sending = browser.runtime.sendMessage({
//     message: "settingsSaved"
//   });
//   sending.then(handleResponse, handleError);
// }

// function handleResponse(message) {
//   console.log(`Message from the background script:  ${message.response}`);
// }

function tabGroup(name, tabList){
  this.name=name;
  this.tabList=tabList;
}

//save options
function saveOptions(e) {
  alert("saveOptions");
  e.preventDefault();
  console.log("Saving preferences...");
  // var domainGroupName=[];
  // var domainGroup=[];
  var newDomainGroup=[];

  let i=0;
  // while(document.querySelector("#domainGroup"+i+"Name") || i<4){
  while(document.querySelector("#domainGroup"+i+"Name") ){
    let dgName=document.querySelector("#domainGroup"+i+"Name").value;
    if(dgName.trim()!=""){

      let dgGroup=document.querySelector("#domainGroup"+i).value;

      newDomainGroup.push(new tabGroup(dgName,dgGroup.split(",").map(function(s){return s.trim();})));
      console.log("newDomainGroup: ");
      console.log(newDomainGroup);
    }
    i++;
  }
  // for(let i=0;i<4;i++){
  //   domainGroupName[i]=document.querySelector("#domainGroup"+i+"Name").value;
  //   domainGroup[i]=document.querySelector("#domainGroup"+i).value;
  // }

  browser.storage.local.set({
    maxActiveTabHistorySize: document.querySelector("#maxActiveTabHistorySize").value,
    // maxClosedTabHistorySize: document.querySelector("#maxClosedTabHistorySize").value,
    // previousActiveTabKey:document.querySelector("#previousActiveTabKey").value,
    // nextActiveTabKey: document.querySelector("#nextActiveTabKey").value,
    // domainGroupName: domainGroupName,
    // domainGroup: domainGroup,
    newDomainGroup: newDomainGroup

  });

  // browser.commands.update({
  //   name: previousActiveTab,
  //   shortcut: document.querySelector("#previousActiveTabKey").value
  // });
  // browser.commands.update({
  //   name: nextActiveTab,
  //   shortcut: document.querySelector("#nextActiveTabKey").value
  // });



  // console.dir(window);
  //restart the extension
  // browser.runtime.reload();
}

var defaults={
  maxActiveTabHistorySize:100,
  // maxClosedTabHistorySize:10,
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

//loads saved opetions
function restoreOptions() {

  var getting = browser.storage.local.get();
  getting.then(setCurrentChoice, onRestoreError);
}

function setCurrentChoice(result) {
  console.log("loaded options:");
  console.log(result);
  document.querySelector("#maxActiveTabHistorySize").value = result.maxActiveTabHistorySize || defaults.maxActiveTabHistorySize;
  // document.querySelector("#maxClosedTabHistorySize").value = result.maxClosedTabHistorySize || defaults.maxClosedTabHistorySize;
  // document.querySelector("#previousActiveTabKey").value = result.previousActiveTabKey || "MacCtrl+Shift+Left";
  // document.querySelector("#nextActiveTabKey").value = result.nextActiveTabKey || "MacCtrl+Shift+Right";

  // if(result.domainGroupName && result.domainGroup){
  //   for(let i=0;i<result.domainGroupName.length;i++){
  //
  //     document.querySelector("#domainGroup"+i+"Name").value =result.domainGroupName[i];
  //     document.querySelector("#domainGroup"+i).value =result.domainGroup[i];
  //   }
  //
  // }else{
  //   console.log("Did not find any saved domain groups.");
  // }

  if (Array.isArray(result.newDomainGroup)) {
    console.log("newDomainGroup:");
    console.log(result.newDomainGroup);
    for (let i = 0; i < result.newDomainGroup.length; i++) {
      const group = result.newDomainGroup[i];
      const nameInput = document.querySelector("#domainGroup" + i + "Name");
      const listInput = document.querySelector("#domainGroup" + i);

      // Skip undefined/sparse entries or missing inputs safely.
      if (!group || !nameInput || !listInput) {
        continue;
      }

      // document.querySelector("#domainGroup"+i+"Name").value =result.domainGroupName[i];
      // document.querySelector("#domainGroup"+i).value =result.domainGroup[i];
      nameInput.value = group.name || "";
      listInput.value = Array.isArray(group.tabList) ? group.tabList.join(", ") : (group.tabList || "");
    }

  } else {
    console.log("Did not find any saved domain groups.");
  }

  // browser.commands.update({
  //   name: previousActiveTab,
  //   shortcut: document.querySelector("#previousActiveTabKey").value
  // });
  // browser.commands.update({
  //   name: nextActiveTab,
  //   shortcut: document.querySelector("#nextActiveTabKey").value
  // });

}

function onRestoreError(error) {
  console.log(`Error: ${error}`);
}

document.addEventListener("DOMContentLoaded", restoreOptions);
document.querySelector("#optionsForm").addEventListener("submit", saveOptions);
