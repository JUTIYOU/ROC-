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

  function fixed2(value) {
    var number = Number(value);

    if (!isFinite(number)) {
      number = 0;
    }

    var safe = Math.abs(number) < 0.0000001
      ? 0
      : number;

    return safe.toFixed(2);
  }

  function fixed6(value) {
    var number = Number(value);

    if (!isFinite(number)) {
      number = 0;
    }

    var safe = Math.abs(number) < 0.0000001
      ? 0
      : number;

    return safe.toFixed(6);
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

    if (safeTotal >= 1000) {
      allocation.bank3 = safeTotal;
    } else if (safeTotal >= 400) {
      allocation.bank2 = safeTotal;
    } else if (safeTotal >= 10) {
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

      var afterWithdrawB =
        b * C.withdrawFactor;

      var fullExchangeA =
        afterWithdrawB *
        x *
        C.exchangeFactor;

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

      var positionConstraintBlocked =
        baseDcaFeasible &&
        !projectedAccountPlan.feasible;

      var positionGapAn6 = positionConstraintBlocked
        ? projectedAccountPlan.gapToValidAn6
        : 0;

      var positionGapB = positionConstraintBlocked
        ? ceilAsset(
          positionGapAn6 /
          (x * C.combinedFactor)
        )
        : 0;

      var dcaFeasible =
        baseDcaFeasible &&
        projectedAccountPlan.feasible;

      var mixedExchangeB =
        dcaFeasible ? b : 0;

      var mixedRemainingB =
        dcaFeasible ? 0 : b;

      var mixedBank =
        allocateBank(mixedRemainingB);

      var actualAddedA =
        dcaFeasible ? fullExchangeA : 0;

      var addedLiquidYield =
        dcaFeasible
          ? theoreticalAddedLiquidYield
          : 0;

      var addedLockedYield =
        dcaFeasible
          ? theoreticalAddedLockedYield
          : 0;

      var bankScenarioLiquidYield =
        currentLiquidYield +
        bank.totalInterest;

      var bankScenarioLockedYield =
        currentLockedYield;

      var exchangeScenarioLiquidYield =
        currentLiquidYield +
        addedLiquidYield +
        mixedBank.totalInterest;

      var exchangeScenarioLockedYield =
        currentLockedYield +
        addedLockedYield;

      var totalAAfterExchange =
        a + actualAddedA;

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

      result.baseDcaFeasible = baseDcaFeasible;
      result.positionConstraintBlocked =
        positionConstraintBlocked;
      result.positionGapAn6 = positionGapAn6;
      result.positionGapB = positionGapB;
      result.projectedAccountPlan =
        projectedAccountPlan;

      result.thresholdGapB =
        Math.max(
          0,
          compliantMinimumB - b,
          positionGapB
        );

      result.mixedExchangeB = mixedExchangeB;
      result.mixedRemainingB = mixedRemainingB;
      result.mixedBank = mixedBank;

      result.actualAddedA = actualAddedA;
      result.addedLiquidYield = addedLiquidYield;
      result.addedLockedYield = addedLockedYield;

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
        buildAccountPlan(totalAAfterExchange);

      /*
       * 保留旧字段名，避免旧测试或旧页面引用时报错。
       */
      result.mixedExchangeYield =
        addedLiquidYield;

      result.mixedTotalYield =
        exchangeScenarioLiquidYield;
    }

    return result;
  }

  function conclusionLine(data) {
    var threshold = fixed6(C.breakEvenX);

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

    lines.push(
      "- 区间三日化收益率：1.30%"
    );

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

    if (data.dcaFeasible) {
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
    } else if (data.positionConstraintBlocked) {
      lines.push(
        "- 金额已达到基础定投门槛，但本次全额兑换会产生不足70.00 An6的无效新仓，因此暂不执行。"
      );

      lines.push(
        "- " + data.projectedAccountPlan.text
      );

      lines.push(
        "- 至少再积累" +
        fixed2(data.positionGapB) +
        " Roc，使新仓达到有效持仓门槛后再执行。"
      );
    } else {
      lines.push(
        "- 当前" +
        fixed2(data.b) +
        " Roc ＜ " +
        fixed2(data.compliantMinimumB) +
        " Roc，不满足单次定投最低门槛。"
      );

      lines.push(
        "- 还需积累" +
        fixed2(data.thresholdGapB) +
        " Roc后才能执行合规定投。"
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

    if (data.dcaFeasible) {
      lines.push(
        "- 方案②流通Roc全部兑换An6：每日可流通收益" +
        fixed2(data.exchangeScenarioLiquidYield) +
        " Roc，其中当前An6产出" +
        fixed2(data.currentLiquidYield) +
        " Roc，新增An6产出" +
        fixed2(data.addedLiquidYield) +
        " Roc"
      );

      lines.push(
        "- 方案②每日锁定Roc合计：" +
        fixed2(data.exchangeScenarioLockedYield) +
        " Roc，其中新增锁定Roc为" +
        fixed2(data.addedLockedYield) +
        " Roc"
      );
    } else {
      lines.push(
        "- 方案②当前未同时通过定投与仓位门槛，暂不能兑换An6；流通Roc按区间规则处理，每日可流通收益仍为" +
        fixed2(data.exchangeScenarioLiquidYield) +
        " Roc"
      );
    }

    lines.push("");

    lines.push("### 2.3.5 基于现有资金的最优分配精确方案");

    if (
      data.decision === "exchange" &&
      data.dcaFeasible
    ) {
      lines.push(
        "- 兑换" +
        fixed2(data.b) +
        " Roc，扣除双重手续费后得到" +
        fixed2(data.fullExchangeA) +
        " An6；剩余流通Roc为0.00 Roc。"
      );

      lines.push(
        "- " + data.accountPlan.text
      );

      lines.push(
        "- 兑换方案每日可流通收益为" +
        fixed2(data.exchangeScenarioLiquidYield) +
        " Roc，比全部存区间多" +
        fixed2(data.exchangeAdvantage) +
        " Roc/天。"
      );
    } else if (
      data.decision === "exchange" &&
      !data.dcaFeasible
    ) {
      lines.push(
        "- 当前汇率适合定投，但尚未同时满足金额与仓位门槛；暂将" +
        fixed2(data.b) +
        " Roc分配至" +
        bankDestination(bank) +
        "，还需积累" +
        fixed2(data.thresholdGapB) +
        " Roc。"
      );

      lines.push(
        "- 当前每日可流通收益为" +
        fixed2(data.bankScenarioLiquidYield) +
        " Roc，达到门槛后再执行定投。"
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
      data.decision === "exchange" &&
      data.branch === 2 &&
      data.dcaFeasible
    ) {
      lines.push(
        "2. 本次提取全部" +
        fixed2(data.b) +
        " Roc，扣除1%提取费后剩余" +
        fixed2(data.afterWithdrawB) +
        " Roc，再扣除5%兑换费，按今日汇率得到" +
        fixed2(data.fullExchangeA) +
        " An6。"
      );

      lines.push(
        "3. 本次兑换后严格按先满仓、后开仓的顺序操作；" +
        data.accountPlan.text
      );

      lines.push(
        "4. 本次操作后流通Roc为0.00 Roc；后续流通Roc再次达到" +
        fixed2(data.compliantMinimumB) +
        " Roc时重新测算，并继续先补满当前仓至2000.00 An6，满仓后才可开新仓。"
      );
    } else if (
      data.decision === "exchange" &&
      data.branch === 2
    ) {
      lines.push(
        "2. 本次暂不兑换An6；将当前" +
        fixed2(data.b) +
        " Roc暂存至" +
        bankDestination(data.bank) +
        "，每日区间利息为" +
        fixed2(data.bank.totalInterest) +
        " Roc。"
      );

      if (data.positionConstraintBlocked) {
        lines.push(
          "3. 当前金额虽达到基础定投门槛，但新仓余额不足70.00 An6；至少再积累" +
          fixed2(data.positionGapB) +
          " Roc后重新测算。"
        );
      } else {
        lines.push(
          "3. 当前距离单次合规操作门槛还差" +
          fixed2(data.thresholdGapB) +
          " Roc；达到门槛后再执行提取和兑换。"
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
      if (data.branch === 2) {
        lines.push(
          "2. 本次不兑换An6；将当前" +
          fixed2(data.b) +
          " Roc按最高可用档位分配：区间三" +
          fixed2(data.bank.bank3) +
          " Roc、区间二" +
          fixed2(data.bank.bank2) +
          " Roc、区间一" +
          fixed2(data.bank.bank1) +
          " Roc，暂留流通" +
          fixed2(data.bank.liquid) +
          " Roc。"
        );
      } else {
        lines.push(
          "2. 流通Roc优先存款：1000.00 Roc及以上存区间三，400.00 Roc至999.99 Roc存区间二，10.00 Roc至399.99 Roc存区间一。"
        );
      }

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

  function numberSet(text) {
    var matches =
      String(text).match(/\d+(?:\.\d+)?/g) || [];

    var set = {};

    for (var i = 0; i < matches.length; i += 1) {
      set[matches[i]] = true;
    }

    return set;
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
      numberSet(canonical);

    var actualNumbers =
      numberSet(text);

    var key;

    for (key in expectedNumbers) {
      if (
        Object.prototype.hasOwnProperty.call(
          expectedNumbers,
          key
        ) &&
        !actualNumbers[key]
      ) {
        return {
          ok: false,
          text: text,
          reason: "模型遗漏了确定性计算结果"
        };
      }
    }

    for (key in actualNumbers) {
      if (
        Object.prototype.hasOwnProperty.call(
          actualNumbers,
          key
        ) &&
        !expectedNumbers[key]
      ) {
        return {
          ok: false,
          text: text,
          reason: "模型添加了未经规则引擎计算的数字"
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
    fixed2: fixed2,
    fixed6: fixed6
  };
}(this));
