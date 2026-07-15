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
     * 为兼容旧页面，仍允许在文本末尾填写“现有流通B”。
     */
    var pattern =
      /^今日汇率X\s*=\s*(\d+(?:\.\d+)?)\s*(?:[，,]\s*现有流通B\s*=\s*(\d+(?:\.\d+)?)\s*)?$/;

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
        error: "当前持有A必须是大于或等于0的有效数字。"
      };
    }

    if (b !== null && !isValidAsset(b)) {
      return {
        ok: false,
        error: "当前流通B必须是大于或等于0的有效数字。"
      };
    }

    return {
      ok: true,
      raw: text,
      fullInput:
        "当前持有A=" + fixed2(a) +
        "，当前流通B=" + fixed2(b === null ? 0 : b) +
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
        text: "当前暂无A持仓。"
      };
    }

    if (safeTotal < C.minA) {
      return {
        feasible: false,
        count: 1,
        regular: safeTotal,
        last: safeTotal,
        text:
          "兑换后A总持仓为" +
          fixed2(safeTotal) +
          "A，低于单个有效A账户70.00A的最低持仓要求。"
      };
    }

    var count = Math.ceil(safeTotal / C.maxA);

    var regular = Math.floor(
      (safeTotal / count + 0.0000001) * 100
    ) / 100;

    var last =
      safeTotal - regular * (count - 1);

    var text;

    if (count === 1) {
      text =
        "兑换后A总持仓为" +
        fixed2(safeTotal) +
        "A，使用1个A账户即可。";
    } else {
      text =
        "兑换后A总持仓为" +
        fixed2(safeTotal) +
        "A，按单账户最多2000.00A测算，至少需要" +
        count +
        "个A账户；前" +
        (count - 1) +
        "个账户各配置" +
        fixed2(regular) +
        "A，最后1个账户配置" +
        fixed2(last) +
        "A。";
    }

    return {
      feasible: true,
      count: count,
      regular: regular,
      last: last,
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

      var dcaFeasible =
        withdrawExecutable &&
        b >= compliantMinimumB &&
        fullExchangeA >= C.minA;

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

      result.thresholdGapB =
        Math.max(
          0,
          compliantMinimumB - b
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
        "，兑换A后产生的流通B收益高于银行3。"
      );
    }

    if (data.decision === "bank") {
      return (
        "结论：存钱优先。X＜" +
        threshold +
        "，银行3收益更高，不建议兑换A。"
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
      return "银行3";
    }

    if (allocation.bank2 > 0) {
      return "银行2";
    }

    if (allocation.bank1 > 0) {
      return "银行1";
    }

    return "流通B余额";
  }

  function addBaseSections(lines, data) {
    lines.push("## 1. 基础收益测算");

    lines.push(
      "- 当前持有A：" +
      fixed2(data.a) +
      "A"
    );

    if (data.branch === 2) {
      lines.push(
        "- 当前流通B：" +
        fixed2(data.b) +
        "B"
      );
    }

    lines.push(
      "- 当前A每日总产出：" +
      fixed2(data.currentTotalYield) +
      "B，其中流通B为" +
      fixed2(data.currentLiquidYield) +
      "B，锁定B为" +
      fixed2(data.currentLockedYield) +
      "B"
    );

    lines.push(
      "- 今日汇率X：" +
      fixed2(data.x)
    );

    lines.push(
      "- 扣除1%提取费与5%兑换费后，兑换A的流通B真实日化收益率：" +
      fixed2(data.exchangeDailyPercent) +
      "%（0.028215 × X）"
    );

    lines.push(
      "- 银行3日化收益率：1.30%"
    );

    lines.push(
      "- " + conclusionLine(data)
    );

    lines.push("");

    lines.push("## 2. 定投门槛计算");

    lines.push(
      "- 70.00 ÷（" +
      fixed2(data.x) +
      " × 0.9405）=" +
      fixed2(data.rawMinimumB) +
      "B"
    );

    lines.push(
      "- 70A门槛向上取整后需要：" +
      fixed2(data.roundedMinimumB) +
      "B"
    );

    lines.push(
      "- 同时执行20.00B起提规则，单次合规操作最少需要：" +
      fixed2(data.compliantMinimumB) +
      "B"
    );

    lines.push("");
  }

  function addInventorySections(lines, data) {
    var bank = data.bank;

    lines.push("## 3. 存量资金测算");

    lines.push("### 3.1 存量全存银行分配明细");

    lines.push(
      "- 银行3：存入" +
      fixed2(bank.bank3) +
      "B，每日利息" +
      fixed2(bank.interest3) +
      "B"
    );

    lines.push(
      "- 银行2：存入" +
      fixed2(bank.bank2) +
      "B，每日利息" +
      fixed2(bank.interest2) +
      "B"
    );

    lines.push(
      "- 银行1：存入" +
      fixed2(bank.bank1) +
      "B，每日利息" +
      fixed2(bank.interest1) +
      "B"
    );

    lines.push(
      "- 不足10.00B暂留流通：" +
      fixed2(bank.liquid) +
      "B"
    );

    lines.push(
      "- 每日存款总利息：" +
      fixed2(bank.totalInterest) +
      "B"
    );

    lines.push(
      "- 加上当前A每日流通产出后，每日可流通收益合计：" +
      fixed2(data.bankScenarioLiquidYield) +
      "B"
    );

    lines.push("");

    lines.push("### 3.2 全额兑换测算");

    lines.push(
      "- 当前流通B：" +
      fixed2(data.b) +
      "B"
    );

    lines.push(
      "- 扣除1%提取费后：" +
      fixed2(data.afterWithdrawB) +
      "B"
    );

    lines.push(
      "- 再扣除5%兑换费后，理论到手A：" +
      fixed2(data.fullExchangeA) +
      "A"
    );

    lines.push(
      "- 上述新增A理论每日产生流通B：" +
      fixed2(data.theoreticalAddedLiquidYield) +
      "B"
    );

    lines.push(
      "- 上述新增A理论每日产生锁定B：" +
      fixed2(data.theoreticalAddedLockedYield) +
      "B"
    );

    if (!data.withdrawExecutable) {
      lines.push(
        "- 当前不足20.00B起提门槛，上述结果仅为公式测算，不能实际执行提取。"
      );
    }

    lines.push("");

    lines.push("### 3.3 定投可行性判断");

    if (data.dcaFeasible) {
      lines.push(
        "- 当前" +
        fixed2(data.b) +
        "B ≥ " +
        fixed2(data.compliantMinimumB) +
        "B，满足单次定投最低门槛。"
      );

      lines.push(
        "- 全额兑换后实际到手" +
        fixed2(data.fullExchangeA) +
        "A，满足实际到手A≥70.00A。"
      );
    } else {
      lines.push(
        "- 当前" +
        fixed2(data.b) +
        "B ＜ " +
        fixed2(data.compliantMinimumB) +
        "B，不满足单次定投最低门槛。"
      );

      lines.push(
        "- 还需积累" +
        fixed2(data.thresholdGapB) +
        "B后才能执行合规定投。"
      );
    }

    lines.push("");

    lines.push("### 3.4 两套方案每日收益对比");

    lines.push(
      "- 方案①当前A继续产出、流通B全部存银行：每日可流通收益" +
      fixed2(data.bankScenarioLiquidYield) +
      "B，其中当前A产出" +
      fixed2(data.currentLiquidYield) +
      "B，银行利息" +
      fixed2(bank.totalInterest) +
      "B"
    );

    if (data.dcaFeasible) {
      lines.push(
        "- 方案②流通B全部兑换A：每日可流通收益" +
        fixed2(data.exchangeScenarioLiquidYield) +
        "B，其中当前A产出" +
        fixed2(data.currentLiquidYield) +
        "B，新增A产出" +
        fixed2(data.addedLiquidYield) +
        "B"
      );

      lines.push(
        "- 方案②每日锁定B合计：" +
        fixed2(data.exchangeScenarioLockedYield) +
        "B，其中新增锁定B为" +
        fixed2(data.addedLockedYield) +
        "B"
      );
    } else {
      lines.push(
        "- 方案②当前未达到定投门槛，暂不能兑换A；流通B按存款规则处理，每日可流通收益仍为" +
        fixed2(data.exchangeScenarioLiquidYield) +
        "B"
      );
    }

    lines.push("");

    lines.push("### 3.5 基于现有资金的最优分配精确方案");

    if (
      data.decision === "exchange" &&
      data.dcaFeasible
    ) {
      lines.push(
        "- 兑换" +
        fixed2(data.b) +
        "B，扣除双重手续费后得到" +
        fixed2(data.fullExchangeA) +
        "A；剩余流通B为0.00B。"
      );

      lines.push(
        "- " + data.accountPlan.text
      );

      lines.push(
        "- 兑换方案每日可流通收益为" +
        fixed2(data.exchangeScenarioLiquidYield) +
        "B，比全部存银行多" +
        fixed2(data.exchangeAdvantage) +
        "B/天。"
      );
    } else if (
      data.decision === "exchange" &&
      !data.dcaFeasible
    ) {
      lines.push(
        "- 当前汇率适合定投，但资金尚未达到最低门槛；暂将" +
        fixed2(data.b) +
        "B分配至" +
        bankDestination(bank) +
        "，还需积累" +
        fixed2(data.thresholdGapB) +
        "B。"
      );

      lines.push(
        "- 当前每日可流通收益为" +
        fixed2(data.bankScenarioLiquidYield) +
        "B，达到门槛后再执行定投。"
      );
    } else {
      lines.push(
        "- 不兑换A；将" +
        fixed2(data.b) +
        "B全部按最高可用档位分配至" +
        bankDestination(bank) +
        "。"
      );

      lines.push(
        "- 具体分配：银行3 " +
        fixed2(bank.bank3) +
        "B，银行2 " +
        fixed2(bank.bank2) +
        "B，银行1 " +
        fixed2(bank.bank1) +
        "B，暂留流通 " +
        fixed2(bank.liquid) +
        "B。"
      );

      lines.push(
        "- 当前A产出与银行利息合计，每日可流通收益为" +
        fixed2(data.bankScenarioLiquidYield) +
        "B。"
      );
    }

    lines.push("");
  }

  function addStrategy(lines, data, headingNumber) {
    var threshold = fixed6(C.breakEvenX);

    lines.push(
      "## " +
      headingNumber +
      ". 完整标准化操作策略"
    );

    lines.push(
      "1. 当前持有" +
      fixed2(data.a) +
      "A。按每1000.00A每日生成30.00个流通B和10.00个锁定B计算，当前A每日生成流通B " +
      fixed2(data.currentLiquidYield) +
      "B，锁定B " +
      fixed2(data.currentLockedYield) +
      "B。"
    );

    if (data.decision === "exchange") {
      lines.push(
        "2. 流通B达到" +
        fixed2(data.compliantMinimumB) +
        "B后执行定投；每次先扣1%提取费，再扣5%兑换费，实际到手A不得低于70.00A。"
      );

      if (
        data.branch === 2 &&
        data.dcaFeasible
      ) {
        lines.push(
          "3. 本次兑换后A总持仓按账户上限重新测算；" +
          data.accountPlan.text
        );
      } else {
        lines.push(
          "3. 单个A账户最多持有2000.00A，每个有效账户至少持有70.00A；新增A应优先补足未满账户，超过上限后再使用独立账户。"
        );
      }

      lines.push(
        "4. 未达到定投门槛的流通B按最高可用银行档位存放：1000.00B及以上用银行3，400.00B至999.99B用银行2，10.00B至399.99B用银行1临时周转。"
      );
    } else {
      lines.push(
        "2. 流通B优先存款：1000.00B及以上存银行3，400.00B至999.99B存银行2，10.00B至399.99B存银行1。"
      );

      lines.push(
        "3. 银行存款本息全额复投；当前X未高于" +
        threshold +
        "，不执行B换A。"
      );

      lines.push(
        "4. 后续仅在X＞" +
        threshold +
        "且流通B达到" +
        fixed2(data.compliantMinimumB) +
        "B时，才重新进入定投流程。"
      );
    }

    lines.push("");
  }

  function addWarnings(lines, headingNumber) {
    lines.push(
      "## " +
      headingNumber +
      ". 专属避坑提醒"
    );

    lines.push(
      "- 锁定资金：每1000.00A每日生成10.00B锁定B，锁定360.00天，期间不能提取、兑换或存银行，也不计入可操作日化收益比较。"
    );

    lines.push(
      "- 流通产出：每1000.00A每日只有30.00B属于流通B，可用于存银行、提取和兑换A；不能把40.00B总产出全部计入复投收益。"
    );

    lines.push(
      "- 手续费：B换A必须连续计入1%提取费和5%兑换费，综合折算系数只能使用0.9405；存银行手续费为0.00%。"
    );

    lines.push(
      "- 仓位限制：单个A账户上限2000.00A，新开或加仓后有效账户持仓不得低于70.00A。"
    );

    lines.push(
      "- 提取限制：流通B低于20.00B时不能发起提取兑换。"
    );
  }

  function buildReport(data) {
    var lines = [
      "# 平台资产测算报告",
      ""
    ];

    addBaseSections(lines, data);

    if (data.branch === 2) {
      addInventorySections(lines, data);
      addStrategy(lines, data, 4);
      addWarnings(lines, 5);
    } else {
      addStrategy(lines, data, 3);
      addWarnings(lines, 4);
    }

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
        "## 1. 基础收益测算",
        "## 2. 定投门槛计算",
        "## 3. 存量资金测算",
        "### 3.1 存量全存银行分配明细",
        "### 3.2 全额兑换测算",
        "### 3.3 定投可行性判断",
        "### 3.4 两套方案每日收益对比",
        "### 3.5 基于现有资金的最优分配精确方案",
        "## 4. 完整标准化操作策略",
        "## 5. 专属避坑提醒"
      ];
    } else {
      required = [
        "# 平台资产测算报告",
        "## 1. 基础收益测算",
        "## 2. 定投门槛计算",
        "## 3. 完整标准化操作策略",
        "## 4. 专属避坑提醒"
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
