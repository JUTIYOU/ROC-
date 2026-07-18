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
var serverPath = path.join(root, "server.ps1");
var rulesSource = fs.readFileSync(rulesPath, "utf8");
var elements = {};

function assertSource(name, condition) {
  if (!condition) {
    throw new Error("SOURCE_TEST_FAILED: " + name);
  }
}

var appSource = fs.readFileSync(appPath, "utf8");
var cssSource = fs.readFileSync(cssPath, "utf8");
var indexSource = fs.readFileSync(indexPath, "utf8");
var serverSource = fs.readFileSync(serverPath, "utf8");
var safeConfigSource = appSource.slice(
  appSource.indexOf("function persistSafeModelConfig"),
  appSource.indexOf("function updateProviderHint")
);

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

assertSource(
  "2.3 liquid production interface is exposed below assets",
  indexSource.indexOf('id="productionA"') > -1 &&
  indexSource.indexOf('id="productionRoc"') > -1 &&
  indexSource.indexOf("2.3 期限策略") > -1 &&
  indexSource.indexOf("对应当日流通Roc") > -1 &&
  appSource.indexOf("productionA: assets.productionA") > -1 &&
  appSource.indexOf("productionRoc: assets.productionRoc") > -1
);

assertSource(
  "2.3 split and position increments are enforced",
  rulesSource.indexOf("liquidShare: 0.70") > -1 &&
  rulesSource.indexOf("lockedShare: 0.30") > -1 &&
  rulesSource.indexOf("minTopUpA: 10") > -1 &&
  rulesSource.indexOf("addStepA: 10") > -1 &&
  rulesSource.indexOf("isAdditionStepValid") > -1
);

assertSource(
  "2.3 fixed horizons and daily production decline are enforced",
  rulesSource.indexOf("bank1Days: 90") > -1 &&
  rulesSource.indexOf("bank2Days: 180") > -1 &&
  rulesSource.indexOf("bank3Days: 360") > -1 &&
  rulesSource.indexOf("productionDailyDecline: 0.05") > -1 &&
  rulesSource.indexOf("decliningProductionSum") > -1 &&
  indexSource.indexOf("每日下降5%") > -1
);

assertSource(
  "all four daily return bars use a shared dynamic scale",
  indexSource.indexOf('id="exchangeBar"') > -1 &&
  indexSource.indexOf('id="bank1Bar"') > -1 &&
  indexSource.indexOf('id="bank2Bar"') > -1 &&
  indexSource.indexOf('id="bankBar"') > -1 &&
  appSource.indexOf("var maximumRate = Math.max") > -1 &&
  appSource.indexOf("el.exchangeBar.style.width = barWidth") > -1
);

assertSource(
  "cloud API provider is exposed",
  indexSource.indexOf("openai-compatible") > -1 &&
  indexSource.indexOf("云端 API") > -1 &&
  appSource.indexOf("modelProvider") > -1
);

assertSource(
  "API key is excluded from persistent config",
  /function persistSafeModelConfig\(\)[\s\S]*?JSON\.stringify\(\{[\s\S]*?model: state\.config\.model[\s\S]*?\}\)/.test(
    appSource
  ) &&
  safeConfigSource.indexOf("apiKey:") === -1
);

assertSource(
  "environment API key is endpoint-bound",
  serverSource.indexOf("Get-NormalizedBaseUrl") > -1 &&
  serverSource.indexOf("Roc-Agent/2.3") > -1 &&
  serverSource.indexOf("Invoke-ModelApi") > -1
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
