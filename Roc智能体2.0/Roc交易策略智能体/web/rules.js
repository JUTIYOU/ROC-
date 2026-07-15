(function (global) {
  "use strict";

  var C = {
    withdrawFactor: 0.99,
    exchangeFactor: 0.95,

    liquidBPer1000A: 30,
    lockedBPer1000A: 10,
    aYieldUnit: 1000,

    bank3Rate: 0.013,
    bank2Rate: 0.01,
    bank1Rate: 0.005,
    bank3Minimum: 1000,
    bank2Minimum: 400,
    bank1Minimum: 10,

    minWithdrawB: 20,
    minA: 70,
    maxA: 2000
  };

  C.combinedFactor =
    C.withdrawFactor * C.exchangeFactor;

  C.totalBPer1000A =
    C.liquidBPer1000A + C.lockedBPer1000A;

  C.exchangeDailyFactor =
    C.combinedFactor *
    C.liquidBPer1000A /
    C.aYieldUnit;

  C.breakEvenX =
    C.bank3Rate /
    C.exchangeDailyFactor;

  function fixed(value, digits) {
    var number = Number(value);

    if (!isFinite(number)) {
      number = 0;
    }

    var safe = Math.abs(number) < 0.0000001
      ? 0
      : number;
    var scale = Math.pow(10, digits);
    var shifted = safe * scale;
    var tolerance = Math.min(
      0.0000001,
      Number.EPSILON * Math.abs(shifted) * 4
    );
    var rounded = Math.round(
      shifted + (shifted >= 0 ? tolerance : -tolerance)
    ) / scale;

    return rounded.toFixed(digits);
  }

  function fixed2(value) {
    return fixed(value, 2);
  }

  function fixed6(value) {
    return fixed(value, 6);
  }

  function ceilAsset(value) {
    return Math.ceil(value - 0.0000000001);
  }

  function isValidAsset(value) {
    return (
      isFinite(value) &&
      value >= 0 &&
      value <= 1000000000000
    );
  }

  function parseInput(raw, holdings) {
    var text = String(raw || "").trim();

    /*
     * 新版界面只需要在文本框中输入今日汇率。
     * 为兼容旧页面，仍允许在文本末尾填写“现有流通B”；
     * 新名称使用“现有流通Roc”。
     */
    var pattern =
      /^今日汇率X\s*=\s*(\d+(?:\.\d+)?)\s*(?:[，,]\s*现有流通(?:Roc|B)\s*=\s*(\d+(?:\.\d+)?)\s*)?$/;

    var match = pattern.exec(text);

    if (!match) {
      return {
        ok: false,
        error: "请输入标准句式：今日汇率X=数字。"
      };
    }

    var x = Number(match[1]);
    var hasHoldings =
      holdings &&
      typeof holdings === "object";

    var hasHoldingA =
      hasHoldings &&
      typeof holdings.a !== "undefined";

    var hasHoldingB =
      hasHoldings &&
      typeof holdings.b !== "undefined";

    var hasLegacyB =
      typeof match[2] !== "undefined";

    var a = hasHoldingA
      ? Number(holdings.a)
      : 0;

    var b = hasHoldingB
      ? Number(holdings.b)
      : hasLegacyB
        ? Number(match[2])
        : null;

    if (
      !isFinite(x) ||
      x <= 0 ||
      x > 1000000000000
    ) {
      return {
        ok: false,
        error: "汇率X必须是大于0的有效数字。"
      };
    }

    if (!isValidAsset(a)) {
      return {
        ok: false,
        error: "当前持有An6必须是大于或等于0的有效数字。"
      };
    }

    if (b !== null && !isValidAsset(b)) {
      return {
        ok: false,
        error: "当前流通Roc必须是大于或等于0的有效数字。"
      };
    }

    return {
      ok: true,
      raw: text,
      fullInput:
        "当前持有An6=" + fixed2(a) +
        "，当前流通Roc=" + fixed2(b === null ? 0 : b) +
        "，" + text,
      x: x,
      a: a,
      b: b,
      branch: b === null ? 1 : 2
    };
  }

  function compareDecision(x) {
    var epsilon = 0.0000005;
    var difference = x - C.breakEvenX;

    if (Math.abs(difference) <= epsilon) {
      return "equal";
    }

    return difference > 0
      ? "exchange"
      : "bank";
  }

  function allocateBank(totalB) {
    var safeTotal = Number(totalB);

    if (!isFinite(safeTotal) || safeTotal < 0) {
      safeTotal = 0;
    }

    var allocation = {
      bank3: 0,
      bank2: 0,
      bank1: 0,
      liquid: 0,
      interest3: 0,
      interest2: 0,
      interest1: 0,
      totalInterest: 0
    };

    if (safeTotal >= C.bank3Minimum) {
      allocation.bank3 = safeTotal;
    } else if (safeTotal >= C.bank2Minimum) {
      allocation.bank2 = safeTotal;
    } else if (safeTotal >= C.bank1Minimum) {
      allocation.bank1 = safeTotal;
    } else {
      allocation.liquid = safeTotal;
    }

    allocation.interest3 =
      allocation.bank3 * C.bank3Rate;

    allocation.interest2 =
      allocation.bank2 * C.bank2Rate;

    allocation.interest1 =
      allocation.bank1 * C.bank1Rate;

    allocation.totalInterest =
      allocation.interest3 +
      allocation.interest2 +
      allocation.interest1;

    return allocation;
  }

  function buildAccountPlan(totalA) {
    var safeTotal = Number(totalA);

    if (!isFinite(safeTotal) || safeTotal <= 0) {
      return {
        feasible: true,
        count: 0,
        regular: 0,
        last: 0,
        gapToValidAn6: 0,
        text: "当前暂无An6持仓。"
      };
    }

    if (safeTotal < C.minA) {
      return {
        feasible: false,
        count: 1,
        regular: safeTotal,
        last: safeTotal,
        gapToValidAn6: C.minA - safeTotal,
        text:
          "兑换后An6总持仓为" +
          fixed2(safeTotal) +
          " An6，低于单个有效仓位70.00 An6的最低持仓要求。"
      };
    }

    var fullCount = Math.floor(
      safeTotal / C.maxA + 0.0000000001
    );

    var remainder =
      safeTotal - fullCount * C.maxA;

    if (Math.abs(remainder) < 0.0000001) {
      remainder = 0;
    }

    var count = fullCount + (remainder > 0 ? 1 : 0);
    var regular = fullCount > 0 ? C.maxA : safeTotal;
    var last = remainder > 0 ? remainder : C.maxA;
    var feasible = remainder === 0 || remainder >= C.minA;
    var gapToValidAn6 = feasible ? 0 : C.minA - remainder;
    var text;

    if (fullCount === 0) {
      text =
        "兑换后An6总持仓为" +
        fixed2(safeTotal) +
        " An6，全部放入第1仓；必须先将第1仓补满2000.00 An6，才允许新建第2仓。";
    } else if (remainder === 0) {
      text =
        "兑换后An6总持仓为" +
        fixed2(safeTotal) +
        " An6，按顺序装满" +
        fullCount +
        "个仓，每仓2000.00 An6；当前不新建空仓。";
    } else if (feasible) {
      text =
        "兑换后An6总持仓为" +
        fixed2(safeTotal) +
        " An6；前" +
        fullCount +
        "个仓各装满2000.00 An6后，才新建第" +
        count +
        "仓并放入" +
        fixed2(remainder) +
        " An6。";
    } else {
      text =
        "兑换后An6总持仓将形成" +
        fixed2(remainder) +
        " An6的新仓余额，低于70.00 An6有效仓位门槛；先保持前" +
        fullCount +
        "个仓各满2000.00 An6，至少再积累" +
        fixed2(gapToValidAn6) +
        " An6后才能新建下一仓。";
    }

    return {
      feasible: feasible,
      count: count,
      regular: regular,
      last: last,
      fullCount: fullCount,
      remainder: remainder,
      gapToValidAn6: gapToValidAn6,
      text: text
    };
  }

  function nextFeasibleExchange(a, factor, value, upper) {
    var candidate = Math.max(0, Number(value));
    var limit = Number(upper);

    if (!isFinite(candidate) || !isFinite(factor) || factor <= 0) {
      return null;
    }

    var totalA = a + candidate * factor;

    if (buildAccountPlan(totalA).feasible) {
      return candidate <= limit + 0.0000001
        ? candidate
        : null;
    }

    var completed = Math.floor(
      totalA / C.maxA + 0.0000000001
    );
    var targetA = completed * C.maxA + C.minA;
    var adjusted = (targetA - a) / factor;

    return adjusted >= candidate - 0.0000001 &&
      adjusted <= limit + 0.0000001
      ? adjusted
      : null;
  }

  function previousFeasibleExchange(a, factor, value, lower) {
    var candidate = Math.max(0, Number(value));
    var floorValue = Number(lower);

    if (!isFinite(candidate) || !isFinite(factor) || factor <= 0) {
      return null;
    }

    var totalA = a + candidate * factor;

    if (buildAccountPlan(totalA).feasible) {
      return candidate >= floorValue - 0.0000001
        ? candidate
        : null;
    }

    var completed = Math.floor(
      totalA / C.maxA + 0.0000000001
    );
    var targetA = completed * C.maxA;
    var adjusted = (targetA - a) / factor;

    return adjusted >= floorValue - 0.0000001 &&
      adjusted <= candidate + 0.0000001 &&
      buildAccountPlan(targetA).feasible
      ? adjusted
      : null;
  }

  function minimumExecutableExchange(a, x, minimumB) {
    var factor = x * C.combinedFactor;
    var candidate = nextFeasibleExchange(
      a,
      factor,
      minimumB,
      Number.MAX_VALUE
    );

    if (candidate === null) {
      return Number.MAX_VALUE;
    }
    /* 基础70 An6门槛已向上取整；仓位补足量允许按资产小数精度计算。 */
    return candidate;
  }

  function optimizeAllocation(a, b, x, minimumB) {
    var factor = x * C.combinedFactor;
    var exchangeDailyRate =
      C.exchangeDailyFactor * x;
    var bankOnly = allocateBank(b);
    var best = {
      action: "bank",
      exchangeB: 0,
      remainingB: b,
      afterWithdrawB: 0,
      addedA: 0,
      addedLiquidYield: 0,
      addedLockedYield: 0,
      bank: bankOnly,
      bankInterest: bankOnly.totalInterest,
      dailyLiquidYield:
        a / C.aYieldUnit * C.liquidBPer1000A +
        bankOnly.totalInterest,
      accountPlan: buildAccountPlan(a)
    };
    var candidates = {};

    function addCandidate(value) {
      if (value === null || !isFinite(value)) {
        return;
      }

      var exchangeB = Math.max(0, Math.min(b, value));

      if (
        exchangeB < minimumB - 0.0000001 ||
        exchangeB < C.minWithdrawB - 0.0000001
      ) {
        return;
      }

      var key = exchangeB.toFixed(8);

      if (candidates[key]) {
        return;
      }
      candidates[key] = true;

      var addedA = exchangeB * factor;
      var accountPlan = buildAccountPlan(a + addedA);

      if (
        addedA < C.minA - 0.0000001 ||
        !accountPlan.feasible
      ) {
        return;
      }

      var remainingB = b - exchangeB;

      if (Math.abs(remainingB) < 0.0000001) {
        remainingB = 0;
      }

      var bank = allocateBank(remainingB);
      var addedLiquidYield =
        exchangeB * exchangeDailyRate;
      var dailyLiquidYield =
        a / C.aYieldUnit * C.liquidBPer1000A +
        addedLiquidYield +
        bank.totalInterest;

      if (dailyLiquidYield > best.dailyLiquidYield + 0.0000001) {
        best = {
          action: remainingB > 0.0000001
            ? "mixed"
            : "exchange",
          exchangeB: exchangeB,
          remainingB: remainingB,
          afterWithdrawB: exchangeB * C.withdrawFactor,
          addedA: addedA,
          addedLiquidYield: addedLiquidYield,
          addedLockedYield:
            addedA /
            C.aYieldUnit *
            C.lockedBPer1000A,
          bank: bank,
          bankInterest: bank.totalInterest,
          dailyLiquidYield: dailyLiquidYield,
          accountPlan: accountPlan
        };
      }
    }

    if (b < minimumB - 0.0000001 || factor <= 0) {
      return best;
    }

    var points = [minimumB, b];
    var bankThresholds = [
      C.bank1Minimum,
      C.bank2Minimum,
      C.bank3Minimum
    ];

    for (var i = 0; i < bankThresholds.length; i += 1) {
      var point = b - bankThresholds[i];

      if (
        point > minimumB + 0.0000001 &&
        point < b - 0.0000001
      ) {
        points.push(point);
      }
    }

    points.sort(function (left, right) {
      return left - right;
    });

    for (var j = 0; j < points.length; j += 1) {
      addCandidate(points[j]);

      if (j < points.length - 1) {
        addCandidate(
          nextFeasibleExchange(
            a,
            factor,
            points[j],
            points[j + 1]
          )
        );
        addCandidate(
          previousFeasibleExchange(
            a,
            factor,
            points[j + 1],
            points[j]
          )
        );
      }
    }

    return best;
  }

  function calculate(parsed) {
    var x = Number(parsed.x);
    var a = Number(parsed.a || 0);
    var b = parsed.b === null
      ? null
      : Number(parsed.b || 0);

    var exchangeDailyRate =
      C.exchangeDailyFactor * x;

    var rawMinimumB =
      C.minA /
      (x * C.combinedFactor);

    var roundedMinimumB =
      ceilAsset(rawMinimumB);

    var compliantMinimumB =
      Math.max(
        C.minWithdrawB,
        roundedMinimumB
      );

    var currentLiquidYield =
      a /
      C.aYieldUnit *
      C.liquidBPer1000A;

    var currentLockedYield =
      a /
      C.aYieldUnit *
      C.lockedBPer1000A;

    var currentTotalYield =
      currentLiquidYield +
      currentLockedYield;

    var result = {
      branch: parsed.branch,
      raw: parsed.raw,
      x: x,
      a: a,
      b: b,

      decision: compareDecision(x),

      exchangeDailyRate: exchangeDailyRate,
      exchangeDailyPercent:
        exchangeDailyRate * 100,

      rawMinimumB: rawMinimumB,
      roundedMinimumB: roundedMinimumB,
      compliantMinimumB: compliantMinimumB,

      currentLiquidYield: currentLiquidYield,
      currentLockedYield: currentLockedYield,
      currentTotalYield: currentTotalYield
    };

    if (parsed.branch === 2) {
      var bank = allocateBank(b);
      var afterWithdrawB = b * C.withdrawFactor;
      var fullExchangeA =
        b * x * C.combinedFactor;

      var theoreticalAddedLiquidYield =
        fullExchangeA /
        C.aYieldUnit *
        C.liquidBPer1000A;

      var theoreticalAddedLockedYield =
        fullExchangeA /
        C.aYieldUnit *
        C.lockedBPer1000A;

      var withdrawExecutable =
        b >= C.minWithdrawB;

      var baseDcaFeasible =
        withdrawExecutable &&
        b >= compliantMinimumB &&
        fullExchangeA >= C.minA;

      var projectedAccountPlan =
        buildAccountPlan(a + fullExchangeA);
      var fullExchangePositionBlocked =
        baseDcaFeasible &&
        !projectedAccountPlan.feasible;
      var fullExchangeFeasible =
        baseDcaFeasible &&
        projectedAccountPlan.feasible;
      var minimumExecutableB =
        minimumExecutableExchange(
          a,
          x,
          compliantMinimumB
        );
      var optimal = optimizeAllocation(
        a,
        b,
        x,
        compliantMinimumB
      );
      var dcaFeasible =
        optimal.exchangeB > 0.0000001;

      var bankScenarioLiquidYield =
        currentLiquidYield +
        bank.totalInterest;

      var bankScenarioLockedYield =
        currentLockedYield;

      var exchangeScenarioLiquidYield =
        optimal.dailyLiquidYield;

      var exchangeScenarioLockedYield =
        currentLockedYield +
        optimal.addedLockedYield;

      var totalAAfterExchange =
        a + optimal.addedA;

      /*
       * 有实际余额时，结论必须来自约束优化结果，而不是固定拿
       * 区间三的1.3%门槛替代当前可用区间。
       */
      result.decision = dcaFeasible
        ? "exchange"
        : "bank";
      result.benchmarkDecision = compareDecision(x);

      result.bank = bank;
      result.afterWithdrawB = afterWithdrawB;
      result.fullExchangeA = fullExchangeA;

      result.theoreticalAddedLiquidYield =
        theoreticalAddedLiquidYield;

      result.theoreticalAddedLockedYield =
        theoreticalAddedLockedYield;

      result.withdrawExecutable =
        withdrawExecutable;

      result.dcaFeasible = dcaFeasible;
      result.fullExchangeFeasible =
        fullExchangeFeasible;
      result.baseDcaFeasible = baseDcaFeasible;
      result.positionConstraintBlocked =
        fullExchangePositionBlocked;
      result.fullExchangePositionBlocked =
        fullExchangePositionBlocked;
      result.projectedAccountPlan =
        projectedAccountPlan;
      result.minimumExecutableB =
        minimumExecutableB;
      result.positionGapB = Math.max(
        0,
        minimumExecutableB - b
      );
      result.positionGapAn6 =
        fullExchangePositionBlocked
          ? projectedAccountPlan.gapToValidAn6
          : 0;

      result.thresholdGapB =
        Math.max(
          0,
          minimumExecutableB - b
        );

      result.optimal = optimal;
      result.mixedExchangeB = optimal.exchangeB;
      result.mixedRemainingB = optimal.remainingB;
      result.mixedBank = optimal.bank;

      result.actualAddedA = optimal.addedA;
      result.addedLiquidYield =
        optimal.addedLiquidYield;
      result.addedLockedYield =
        optimal.addedLockedYield;

      result.bankScenarioLiquidYield =
        bankScenarioLiquidYield;

      result.bankScenarioLockedYield =
        bankScenarioLockedYield;

      result.exchangeScenarioLiquidYield =
        exchangeScenarioLiquidYield;

      result.exchangeScenarioLockedYield =
        exchangeScenarioLockedYield;

      result.exchangeAdvantage =
        exchangeScenarioLiquidYield -
        bankScenarioLiquidYield;

      result.totalAAfterExchange =
        totalAAfterExchange;

      result.accountPlan =
        optimal.accountPlan;

      /*
       * 保留旧字段名，避免旧测试或旧页面引用时报错。
       */
      result.mixedExchangeYield =
        optimal.addedLiquidYield;

      result.mixedTotalYield =
        exchangeScenarioLiquidYield;
    }

    return result;
  }

  function conclusionLine(data) {
    var threshold = fixed6(C.breakEvenX);

    if (data.branch === 2) {
      if (data.optimal.action === "mixed") {
        return (
          "结论：混合配置优先。约束优化器建议部分兑换、剩余Roc存入最高可用区间；预计比全部存区间每日多" +
          fixed2(data.exchangeAdvantage) +
          " Roc可流通收益。"
        );
      }

      if (data.optimal.action === "exchange") {
        return (
          "结论：定投优先。按当前余额、适用区间与仓位约束计算，兑换方案预计比全部存区间每日多" +
          fixed2(data.exchangeAdvantage) +
          " Roc可流通收益。"
        );
      }

      return (
        "结论：存钱优先。按当前余额、适用区间、定投门槛与仓位约束计算，兑换方案未形成更高的当日可流通收益。"
      );
    }

    if (data.decision === "exchange") {
      return (
        "结论：定投优先。X＞" +
        threshold +
        "，兑换An6后产生的流通Roc收益高于区间三。"
      );
    }

    if (data.decision === "bank") {
      return (
        "结论：存钱优先。X＜" +
        threshold +
        "，区间三收益更高，不建议兑换An6。"
      );
    }

    return (
      "结论：收益接近持平。X≈" +
      threshold +
      "，优先存款，操作更简单且没有兑换手续费。"
    );
  }

  function decisionLabel(data) {
    if (
      data.optimal &&
      data.optimal.action === "mixed"
    ) {
      return "混合配置优先";
    }

    if (data.decision === "exchange") {
      return "定投优先";
    }

    if (data.decision === "bank") {
      return "存钱优先";
    }

    return "收益持平";
  }

  function bankDestination(allocation) {
    if (allocation.bank3 > 0) {
      return "区间三";
    }

    if (allocation.bank2 > 0) {
      return "区间二";
    }

    if (allocation.bank1 > 0) {
      return "区间一";
    }

    return "流通Roc余额";
  }

  function addBaseSections(lines, data) {
    lines.push("### 2.1 基础收益测算");

    lines.push(
      "- 当前持有An6：" +
      fixed2(data.a) +
      " An6"
    );

    if (data.branch === 2) {
      lines.push(
        "- 当前流通Roc：" +
        fixed2(data.b) +
        " Roc"
      );
    }

    lines.push(
      "- 当前An6每日总产出：" +
      fixed2(data.currentTotalYield) +
      " Roc，其中流通Roc为" +
      fixed2(data.currentLiquidYield) +
      " Roc，锁定Roc为" +
      fixed2(data.currentLockedYield) +
      " Roc"
    );

    lines.push(
      "- 今日汇率X：" +
      fixed2(data.x)
    );

    lines.push(
      "- 扣除1%提取费与5%兑换费后，兑换An6的流通Roc真实日化收益率：" +
      fixed2(data.exchangeDailyPercent) +
      "%（0.028215 × X）"
    );

    if (data.branch === 2) {
      lines.push(
        "- 当前余额全部存入最高可用区间的实际日化收益率：" +
        fixed2(
          data.b > 0
            ? data.bank.totalInterest / data.b * 100
            : 0
        ) +
        "%"
      );
    } else {
      lines.push(
        "- 区间三日化收益率：1.30%"
      );
    }

    lines.push(
      "- " + conclusionLine(data)
    );

    lines.push("");

    lines.push("### 2.2 定投门槛计算");

    lines.push(
      "- 70.00 ÷（" +
      fixed2(data.x) +
      " × 0.9405）=" +
      fixed2(data.rawMinimumB) +
      " Roc"
    );

    lines.push(
      "- 70.00 An6门槛向上取整后需要：" +
      fixed2(data.roundedMinimumB) +
      " Roc"
    );

    lines.push(
      "- 同时执行20.00 Roc起提规则，单次合规操作最少需要：" +
      fixed2(data.compliantMinimumB) +
      " Roc"
    );

    if (data.branch === 2) {
      lines.push(
        "- 结合当前An6仓位后的最早可执行兑换门槛：" +
        fixed2(data.minimumExecutableB) +
        " Roc"
      );
    }

    lines.push("");
  }

  function addInventorySections(lines, data) {
    var bank = data.bank;

    lines.push("### 2.3 存量资金测算");

    lines.push("### 2.3.1 存量全存区间分配明细");

    lines.push(
      "- 区间三：存入" +
      fixed2(bank.bank3) +
      " Roc，每日利息" +
      fixed2(bank.interest3) +
      " Roc"
    );

    lines.push(
      "- 区间二：存入" +
      fixed2(bank.bank2) +
      " Roc，每日利息" +
      fixed2(bank.interest2) +
      " Roc"
    );

    lines.push(
      "- 区间一：存入" +
      fixed2(bank.bank1) +
      " Roc，每日利息" +
      fixed2(bank.interest1) +
      " Roc"
    );

    lines.push(
      "- 不足10.00 Roc暂留流通：" +
      fixed2(bank.liquid) +
      " Roc"
    );

    lines.push(
      "- 每日存款总利息：" +
      fixed2(bank.totalInterest) +
      " Roc"
    );

    lines.push(
      "- 加上当前An6每日流通产出后，每日可流通收益合计：" +
      fixed2(data.bankScenarioLiquidYield) +
      " Roc"
    );

    lines.push("");

    lines.push("### 2.3.2 全额兑换测算");

    lines.push(
      "- 当前流通Roc：" +
      fixed2(data.b) +
      " Roc"
    );

    lines.push(
      "- 扣除1%提取费后：" +
      fixed2(data.afterWithdrawB) +
      " Roc"
    );

    lines.push(
      "- 再扣除5%兑换费后，理论到手An6：" +
      fixed2(data.fullExchangeA) +
      " An6"
    );

    lines.push(
      "- 上述新增An6理论每日产生流通Roc：" +
      fixed2(data.theoreticalAddedLiquidYield) +
      " Roc"
    );

    lines.push(
      "- 上述新增An6理论每日产生锁定Roc：" +
      fixed2(data.theoreticalAddedLockedYield) +
      " Roc"
    );

    if (!data.withdrawExecutable) {
      lines.push(
        "- 当前不足20.00 Roc起提门槛，上述结果仅为公式测算，不能实际执行提取。"
      );
    }

    lines.push("");

    lines.push("### 2.3.3 定投与仓位可行性判断");

    if (data.fullExchangeFeasible) {
      lines.push(
        "- 当前" +
        fixed2(data.b) +
        " Roc ≥ " +
        fixed2(data.compliantMinimumB) +
        " Roc，满足单次定投最低门槛。"
      );

      lines.push(
        "- 全额兑换后实际到手" +
        fixed2(data.fullExchangeA) +
        " An6，满足实际到手An6≥70.00 An6。"
      );

      lines.push(
        "- 仓位检查通过：" +
        data.projectedAccountPlan.text
      );
    } else if (data.fullExchangePositionBlocked) {
      lines.push(
        "- 金额已达到基础定投门槛，但本次全额兑换会产生不足70.00 An6的无效新仓，因此不能采用全额兑换。"
      );

      lines.push(
        "- " + data.projectedAccountPlan.text
      );
    } else {
      lines.push(
        "- 当前" +
        fixed2(data.b) +
        " Roc ＜ " +
        fixed2(data.compliantMinimumB) +
        " Roc，不满足单次定投最低门槛。"
      );

    }

    if (data.optimal.exchangeB > 0) {
      lines.push(
        "- 优化器找到可执行兑换额" +
        fixed2(data.optimal.exchangeB) +
        " Roc，实际新增" +
        fixed2(data.optimal.addedA) +
        " An6；仓位检查通过：" +
        data.optimal.accountPlan.text
      );
    } else if (data.thresholdGapB > 0) {
      lines.push(
        "- 结合基础门槛和仓位边界，还需积累" +
        fixed2(data.thresholdGapB) +
        " Roc后才存在合规兑换方案。"
      );
    } else {
      lines.push(
        "- 当前存在合规兑换金额，但其当日可流通收益不高于全部存入最高可用区间，优化器不执行兑换。"
      );
    }

    lines.push("");

    lines.push("### 2.3.4 两套方案每日收益对比");

    lines.push(
      "- 方案①当前An6继续产出、流通Roc全部存区间：每日可流通收益" +
      fixed2(data.bankScenarioLiquidYield) +
      " Roc，其中当前An6产出" +
      fixed2(data.currentLiquidYield) +
      " Roc，区间利息" +
      fixed2(bank.totalInterest) +
      " Roc"
    );

    if (data.optimal.exchangeB > 0) {
      lines.push(
        "- 方案②约束优化配置：兑换" +
        fixed2(data.optimal.exchangeB) +
        " Roc、保留" +
        fixed2(data.optimal.remainingB) +
        " Roc按区间规则处理；每日可流通收益" +
        fixed2(data.exchangeScenarioLiquidYield) +
        " Roc，其中当前An6产出" +
        fixed2(data.currentLiquidYield) +
        " Roc，新增An6产出" +
        fixed2(data.addedLiquidYield) +
        " Roc，剩余Roc区间利息" +
        fixed2(data.optimal.bankInterest) +
        " Roc"
      );

      lines.push(
        "- 方案②每日锁定Roc合计：" +
        fixed2(data.exchangeScenarioLockedYield) +
        " Roc，其中新增锁定Roc为" +
          fixed2(data.addedLockedYield) +
          " Roc"
      );

      lines.push(
        "- 优化方案比全部存区间每日增加可流通收益：" +
        fixed2(data.exchangeAdvantage) +
        " Roc"
      );
    } else {
      lines.push(
        "- 约束优化器未找到收益严格高于全部存区间的可执行兑换配置；建议方案每日可流通收益仍为" +
        fixed2(data.exchangeScenarioLiquidYield) +
        " Roc"
      );
    }

    lines.push("");

    lines.push("### 2.3.5 基于现有资金的最优分配精确方案");

    if (data.optimal.exchangeB > 0) {
      lines.push(
        "- 兑换" +
        fixed2(data.optimal.exchangeB) +
        " Roc，扣除双重手续费后得到" +
        fixed2(data.optimal.addedA) +
        " An6；剩余流通Roc为" +
        fixed2(data.optimal.remainingB) +
        " Roc。"
      );

      lines.push(
        "- " + data.accountPlan.text
      );

      if (data.optimal.remainingB > 0) {
        lines.push(
          "- 剩余Roc分配：区间三 " +
          fixed2(data.optimal.bank.bank3) +
          " Roc，区间二 " +
          fixed2(data.optimal.bank.bank2) +
          " Roc，区间一 " +
          fixed2(data.optimal.bank.bank1) +
          " Roc，暂留流通 " +
          fixed2(data.optimal.bank.liquid) +
          " Roc。"
        );
      }

      lines.push(
        "- 优化方案每日可流通收益为" +
        fixed2(data.exchangeScenarioLiquidYield) +
        " Roc，比全部存区间多" +
        fixed2(data.exchangeAdvantage) +
        " Roc/天。"
      );
    } else {
      lines.push(
        "- 不兑换An6；将" +
        fixed2(data.b) +
        " Roc全部按最高可用档位分配至" +
        bankDestination(bank) +
        "。"
      );

      lines.push(
        "- 具体分配：区间三 " +
        fixed2(bank.bank3) +
        " Roc，区间二 " +
        fixed2(bank.bank2) +
        " Roc，区间一 " +
        fixed2(bank.bank1) +
        " Roc，暂留流通 " +
        fixed2(bank.liquid) +
        " Roc。"
      );

      lines.push(
        "- 当前An6产出与区间利息合计，每日可流通收益为" +
        fixed2(data.bankScenarioLiquidYield) +
        " Roc。"
      );
    }

    lines.push("");
  }

  function addStrategy(lines, data, headingNumber) {
    var threshold = fixed6(C.breakEvenX);

    lines.push(
      "## " +
      headingNumber +
      ". 完整操作流程"
    );

    lines.push(
      "1. 当前持有" +
      fixed2(data.a) +
      " An6。按每1000.00 An6每日生成30.00个流通Roc和10.00个锁定Roc计算，当前An6每日生成流通Roc " +
      fixed2(data.currentLiquidYield) +
      " Roc，锁定Roc " +
      fixed2(data.currentLockedYield) +
      " Roc。"
    );

    if (
      data.branch === 2 &&
      data.optimal.exchangeB > 0
    ) {
      lines.push(
        "2. 本次提取" +
        fixed2(data.optimal.exchangeB) +
        " Roc，扣除1%提取费后剩余" +
        fixed2(data.optimal.afterWithdrawB) +
        " Roc，再扣除5%兑换费，按今日汇率得到" +
        fixed2(data.optimal.addedA) +
        " An6。"
      );

      lines.push(
        "3. 本次兑换后严格按先满仓、后开仓的顺序操作；" +
        data.accountPlan.text
      );

      if (data.optimal.remainingB > 0) {
        lines.push(
          "4. 本次操作后保留" +
          fixed2(data.optimal.remainingB) +
          " Roc，按" +
          bankDestination(data.optimal.bank) +
          "规则处理；后续每次操作前重新运行约束优化，继续遵守先满仓、后开仓。"
        );
      } else {
        lines.push(
          "4. 本次操作后流通Roc为0.00 Roc；后续每次操作前重新运行约束优化，继续遵守先满仓、后开仓。"
        );
      }
    } else if (data.branch === 2) {
      lines.push(
        "2. 本次暂不兑换An6；将当前" +
        fixed2(data.b) +
        " Roc暂存至" +
        bankDestination(data.bank) +
        "，每日区间利息为" +
        fixed2(data.bank.totalInterest) +
        " Roc。"
      );

      if (data.thresholdGapB > 0) {
        lines.push(
          "3. 结合70.00 An6最低到手要求和当前仓位边界，还需积累" +
          fixed2(data.thresholdGapB) +
          " Roc后才存在合规兑换方案。"
        );
      } else {
        lines.push(
          "3. 当前虽存在合规兑换金额，但约束优化结果显示其当日可流通收益不高于全部存入最高可用区间，因此保持存款。"
        );
      }

      lines.push(
        "4. 新增An6必须优先补入当前仓；只有当前仓满2000.00 An6后才能新建下一仓，严禁提前分仓；每个新仓首次持仓不得低于70.00 An6。"
      );
    } else if (data.decision === "exchange") {
      lines.push(
        "2. 流通Roc达到" +
        fixed2(data.compliantMinimumB) +
        " Roc后执行定投；每次先扣1%提取费，再扣5%兑换费，实际到手An6不得低于70.00 An6，并须同时通过仓位检查。"
      );

      lines.push(
        "3. 新增An6必须优先补入当前仓；只有当前仓满2000.00 An6后才能新建下一仓，严禁提前分仓；每个新仓首次持仓不得低于70.00 An6。"
      );

      lines.push(
        "4. 未同时达到定投与仓位门槛的流通Roc按最高可用区间存放：1000.00 Roc及以上用区间三，400.00 Roc至999.99 Roc用区间二，10.00 Roc至399.99 Roc用区间一临时周转。"
      );
    } else {
      lines.push(
        "2. 流通Roc优先存款：1000.00 Roc及以上存区间三，400.00 Roc至999.99 Roc存区间二，10.00 Roc至399.99 Roc存区间一。"
      );

      lines.push(
        "3. 区间存款本息全额复投；当前X未高于" +
        threshold +
        "，不执行Roc换An6。"
      );

      lines.push(
        "4. 后续仅在X＞" +
        threshold +
        "且流通Roc达到" +
        fixed2(data.compliantMinimumB) +
        " Roc时，才重新进入定投流程；新增An6仍必须先补满当前仓至2000.00 An6，之后才可开新仓。"
      );
    }

    lines.push("");
  }

  function addWarnings(lines, headingNumber) {
    lines.push(
      "## " +
      headingNumber +
      ". 提醒"
    );

    lines.push(
      "- 锁定资金：每1000.00 An6每日生成10.00 Roc锁定Roc，锁定360.00天，期间不能提取、兑换或存入区间，也不计入可操作日化收益比较。"
    );

    lines.push(
      "- 流通产出：每1000.00 An6每日只有30.00 Roc属于流通Roc，可用于存入区间、提取和兑换An6；不能把40.00 Roc总产出全部计入复投收益。"
    );

    lines.push(
      "- 手续费：Roc换An6必须连续计入1%提取费和5%兑换费，综合折算系数只能使用0.9405；存入区间手续费为0.00%。"
    );

    lines.push(
      "- 仓位限制：单仓上限2000.00 An6，必须先装满当前仓才允许新建下一仓；新仓首次持仓不得低于70.00 An6。"
    );

    lines.push(
      "- 提取限制：流通Roc低于20.00 Roc时不能发起提取兑换。"
    );

    lines.push(
      "- 最优口径：本报告中的最优方案仅指在当前汇率、固定日化、手续费和仓位约束不变时，使下一日可流通Roc收益最大；不代表长期收益或风险调整后收益最优。"
    );

    lines.push(
      "- 风险边界：算法未计入平台信用、资产价格变化、规则调整、流动性和锁定Roc到期价值，实际操作前应单独评估这些风险。"
    );
  }

  function buildReport(data) {
    var lines = [
      "# 平台资产测算报告",
      ""
    ];

    addStrategy(lines, data, 1);

    lines.push("## 2. 细致分析计算");
    lines.push("");

    addBaseSections(lines, data);

    if (data.branch === 2) {
      addInventorySections(lines, data);
    }

    addWarnings(lines, 3);

    return lines.join("\n");
  }

  function stripCodeFence(text) {
    var clean = String(text || "").trim();

    clean = clean.replace(
      /^```(?:markdown|md|text)?\s*/i,
      ""
    );

    clean = clean.replace(
      /\s*```$/,
      ""
    );

    return clean.trim();
  }

  function numberBag(text) {
    var matches =
      String(text).match(/\d+(?:\.\d+)?/g) || [];

    var bag = {};

    for (var i = 0; i < matches.length; i += 1) {
      bag[matches[i]] = (bag[matches[i]] || 0) + 1;
    }

    return bag;
  }

  function validateGenerated(
    generated,
    canonical,
    branch
  ) {
    var text = stripCodeFence(generated);

    var banned = [
      "外汇",
      "美元",
      "欧元",
      "日元",
      "英镑",
      "三角套利",
      "汇率套利",
      "货币政策",
      "宏观经济",
      "大类资产配置"
    ];

    var required;

    if (branch === 2) {
      required = [
        "# 平台资产测算报告",
        "## 1. 完整操作流程",
        "## 2. 细致分析计算",
        "### 2.1 基础收益测算",
        "### 2.2 定投门槛计算",
        "### 2.3 存量资金测算",
        "### 2.3.1 存量全存区间分配明细",
        "### 2.3.2 全额兑换测算",
        "### 2.3.3 定投与仓位可行性判断",
        "### 2.3.4 两套方案每日收益对比",
        "### 2.3.5 基于现有资金的最优分配精确方案",
        "## 3. 提醒"
      ];
    } else {
      required = [
        "# 平台资产测算报告",
        "## 1. 完整操作流程",
        "## 2. 细致分析计算",
        "### 2.1 基础收益测算",
        "### 2.2 定投门槛计算",
        "## 3. 提醒"
      ];
    }

    if (
      !text ||
      text.length < canonical.length * 0.65 ||
      text.length > canonical.length * 1.45
    ) {
      return {
        ok: false,
        text: text,
        reason: "模型输出长度未通过规则校验"
      };
    }

    for (var i = 0; i < banned.length; i += 1) {
      if (text.indexOf(banned[i]) !== -1) {
        return {
          ok: false,
          text: text,
          reason: "模型输出包含禁用内容"
        };
      }
    }

    var previous = -1;

    for (var j = 0; j < required.length; j += 1) {
      var position = text.indexOf(required[j]);

      if (
        position === -1 ||
        position < previous
      ) {
        return {
          ok: false,
          text: text,
          reason: "模型输出结构未通过规则校验"
        };
      }

      previous = position;
    }

    var expectedNumbers =
      numberBag(canonical);

    var actualNumbers =
      numberBag(text);

    var key;

    for (key in expectedNumbers) {
      if (
        Object.prototype.hasOwnProperty.call(
          expectedNumbers,
          key
        ) &&
        actualNumbers[key] !== expectedNumbers[key]
      ) {
        return {
          ok: false,
          text: text,
          reason: "模型中的确定性数字或出现次数不一致"
        };
      }
    }

    for (key in actualNumbers) {
      if (
        Object.prototype.hasOwnProperty.call(
          actualNumbers,
          key
        ) &&
        actualNumbers[key] !== expectedNumbers[key]
      ) {
        return {
          ok: false,
          text: text,
          reason: "模型添加或重复了未经允许的数字"
        };
      }
    }

    return {
      ok: true,
      text: text,
      reason: ""
    };
  }

  global.RocRules = {
    constants: C,
    parseInput: parseInput,
    calculate: calculate,
    buildReport: buildReport,
    validateGenerated: validateGenerated,
    decisionLabel: decisionLabel,
    allocateBank: allocateBank,
    buildAccountPlan: buildAccountPlan,
    optimizeAllocation: optimizeAllocation,
    minimumExecutableExchange:
      minimumExecutableExchange,
    fixed2: fixed2,
    fixed6: fixed6
  };
}(this));
