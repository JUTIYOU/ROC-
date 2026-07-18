"use strict";

var fs = require("fs");
var path = require("path");
var vm = require("vm");

var root = path.resolve(__dirname, "..");
var context = {};

vm.createContext(context);
vm.runInContext(
  fs.readFileSync(path.join(root, "web", "rules.js"), "utf8"),
  context
);

var rules = context.RocRules;
var passed = 0;

function assert(name, condition, detail) {
  if (!condition) {
    throw new Error(
      "OPTIMIZER_TEST_FAILED: " + name +
      (detail ? "\n" + detail : "")
    );
  }
  passed += 1;
}

function close(left, right, epsilon) {
  return Math.abs(left - right) <= (epsilon || 0.000001);
}

function calculate(x, a, b, productionA, productionRoc) {
  return rules.calculate(
    rules.parseInput("今日汇率X=" + x, {
      a: a,
      b: b,
      productionA: productionA,
      productionRoc: productionRoc
    })
  );
}

function sampledBest(data) {
  var best = data.bankScenarioStrategicYield;
  var factor = data.x * rules.constants.combinedFactor;
  var maxAddedA = data.b * factor;

  function evaluate(addedA) {
    var exchangeB = addedA / factor;

    if (
      exchangeB < data.compliantMinimumB - 0.0000001 ||
      exchangeB > data.b + 0.0000001
    ) {
      return;
    }

    var plan = rules.buildAccountPlan(data.a + addedA);

    if (
      addedA < data.minimumAdditionA - 0.0000001 ||
      !plan.feasible
    ) {
      return;
    }

    var bank = rules.allocateBank(data.b - exchangeB);
    var daily =
      data.a *
        data.strategyProfile.comparisonLiquidRocPerA +
      addedA *
        data.strategyProfile.comparisonLiquidRocPerA +
      rules.strategicBankEquivalent(
        bank,
        data.strategyProfile
      );

    if (daily > best) {
      best = daily;
    }
  }

  for (
    var addedA = rules.constants.addStepA;
    addedA <= maxAddedA + 0.0000001;
    addedA += rules.constants.addStepA
  ) {
    evaluate(addedA);
  }

  return best;
}

var examples = [
  calculate(0.4, 1000, 500),
  calculate(0.7, 1900, 3200),
  calculate(0.7, 1950, 107),
  calculate(0.4, 1000, 1000)
];

for (var i = 0; i < examples.length; i += 1) {
  var example = examples[i];
  var optimal = example.optimal;

  assert(
    "allocation conserves Roc " + i,
    close(
      optimal.exchangeB + optimal.remainingB,
      example.b
    )
  );

  assert(
    "reported daily yield recomputes " + i,
    close(
      optimal.dailyLiquidYield,
      example.currentLiquidYield +
      optimal.addedLiquidYield +
      optimal.bank.totalInterest
    )
  );
}

var seed = 20260715;

function random() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}

for (var testIndex = 0; testIndex < 120; testIndex += 1) {
  var x = 0.08 + random() * 2.92;
  var a = random() * 8000;
  var b = random() * 2200;
  var productionA = 500 + random() * 4500;
  var productionRoc = 5 + random() * 115;
  var data = calculate(
    x,
    a,
    b,
    productionA,
    productionRoc
  );
  var sampled = sampledBest(data);
  var detail = JSON.stringify({
    x: x,
    a: a,
    b: b,
    productionA: productionA,
    productionRoc: productionRoc,
    analytic: data.optimal.strategicDailyEquivalent,
    sampled: sampled,
    optimal: data.optimal
  });

  assert(
    "analytic result dominates sampled search " + testIndex,
    data.optimal.strategicDailyEquivalent + 0.000001 >= sampled,
    detail
  );

  assert(
    "random allocation conserves Roc " + testIndex,
    close(
      data.optimal.exchangeB + data.optimal.remainingB,
      b
    ),
    detail
  );

  if (data.optimal.exchangeB > 0) {
    assert(
      "random exchange obeys minimum " + testIndex,
      data.optimal.exchangeB + 0.0000001 >=
        data.compliantMinimumB &&
      data.optimal.addedA + 0.0000001 >=
        data.minimumAdditionA &&
      close(
        data.optimal.addedA % rules.constants.addStepA,
        0
      ) &&
      data.optimal.accountPlan.feasible,
      detail
    );
  }
}

console.log(
  "OPTIMIZER_TESTS_PASSED " + passed + " assertions"
);
