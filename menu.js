//jshint esversion: 6
"use strict";
// document.getElementById("previous_tab_btn").style="background:red;"; //this works
// document.getElementById("previous_tab_btn").onmouseover="test();"; this does not work due to security restrictions


document.addEventListener("click", (e) => {


  switch (e.target.id) {
    case "previous_tab_btn":
    browser.runtime.sendMessage( {
      command: "previousActiveTab"
    });

    break;
    case "next_tab_btn":
    browser.runtime.sendMessage( {
      command: "nextActiveTab"
    });
    break;
    case "next_audible_tab_btn":
    browser.runtime.sendMessage( {
      command: "nextAudibleTab"
    });
    break;
    case "sort_by_url":
    browser.runtime.sendMessage( {
      command: "sort_by_url"
    });
    break;
    case "sort_by_access":
    browser.runtime.sendMessage( {
      command: "sort_by_access"
    });
    break;
    case "close_unaccessed_5_mins":
    browser.runtime.sendMessage( {
      command: "close_unaccessed_5_mins"
    });
    break;
    case "close_unaccessed_15_mins":
    browser.runtime.sendMessage( {
      command: "close_unaccessed_15_mins"
    });
    break;
    case "close_unaccessed_30_mins":
    browser.runtime.sendMessage( {
      command: "close_unaccessed_30_mins"
    });
    break;
    case "close_unaccessed_60_mins":
    browser.runtime.sendMessage( {
      command: "close_unaccessed_60_mins"
    });
    break;
    case "close_unaccessed_120_mins":
    browser.runtime.sendMessage( {
      command: "close_unaccessed_120_mins"
    });
    break;
    case "close_unaccessed_240_mins":
    browser.runtime.sendMessage( {
      command: "close_unaccessed_240_mins"
    });
    break;  

    default:

  }
});
