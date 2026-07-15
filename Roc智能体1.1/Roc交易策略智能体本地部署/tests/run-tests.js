"use strict";

var fs = require("fs");
var path = require("path");
var vm = require("vm");

var root = path.resolve(__dirname, "..");
var rulesPath = path.join(root, "web", "rules.js");
var testsPath = path.join(__dirname, "browser-tests.html");
var appPath = path.join(root, "web", "app.js");
var cssPath = path.join(root, "web", "styles.css");
var indexPath = path.join(root, "web", "index.html");
var elements = {};

function assertSource(name, condition) {
  if (!condition) {
    throw new Error("SOURCE_TEST_FAILED: " + name);
  }
}

var appSource = fs.readFileSync(appPath, "utf8");
var cssSource = fs.readFileSync(cssPath, "utf8");
var indexSource = fs.readFileSync(indexPath, "utf8");

assertSource(
  "hidden report placeholder is removed from layout",
  /\[hidden\]\s*\{[\s\S]*?display:\s*none\s*!important/.test(
    cssSource
  )
);

assertSource(
  "report starts at the top after generation",
  appSource.indexOf("el.reportContent.scrollTop = 0") > -1 &&
  appSource.indexOf("el.reportEmpty.hidden = true") > -1
);

assertSource(
  "interface uses renamed assets and ranges",
  indexSource.indexOf("当前持有An6") > -1 &&
  indexSource.indexOf("当前流通Roc") > -1 &&
  indexSource.indexOf("区间三") > -1 &&
  indexSource.indexOf("A/B") === -1
);

function getElementById(id) {
  if (!elements[id]) {
    elements[id] = {
      textContent: "",
      setAttribute: function () {}
    };
  }

  return elements[id];
}

var context = {
  console: console,
  document: {
    getElementById: getElementById,
    body: {
      setAttribute: function () {}
    }
  }
};

context.window = context;
vm.createContext(context);

vm.runInContext(
  fs.readFileSync(rulesPath, "utf8"),
  context,
  { filename: rulesPath }
);

var html = fs.readFileSync(testsPath, "utf8");
var scripts = [];
var pattern = /<script>([\s\S]*?)<\/script>/g;
var match;

while ((match = pattern.exec(html))) {
  scripts.push(match[1]);
}

if (!scripts.length) {
  throw new Error("No inline browser test script found.");
}

vm.runInContext(
  scripts[scripts.length - 1],
  context,
  { filename: testsPath }
);

var result = getElementById("result").textContent;
console.log(result);

if (result.indexOf("ALL_TESTS_PASSED") !== 0) {
  process.exitCode = 1;
}
