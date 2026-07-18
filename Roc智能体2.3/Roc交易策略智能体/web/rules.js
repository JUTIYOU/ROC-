(function (global) {
  "use strict";

  var C = {
    withdrawFactor: 0.99,
    exchangeFactor: 0.95,

    defaultProductionA: 2000,
    defaultProductionRoc: 30,
    legacyProductionA: 1000,
    liquidShare: 0.70,
    lockedShare: 0.30,
    bank1Days: 90,
    bank2Days: 180,
    bank3Days: 360,
    productionDailyDecline: 0.05,

    bank3Rate: 0.013,
    bank2Rate: 0.01,
    bank1Rate: 0.005,
    bank3Minimum: 1000,
    bank2Minimum: 400,
    bank1Minimum: 10,

    minWithdrawB: 20,
    minTopUpA: 10,
    addStepA: 10,
    minA: 70,
    maxA: 2000
  };

  C.combinedFactor =
    C.withdrawFactor * C.exchangeFactor;

  /*
   * 以下字段仅用于兼容旧版脚本调用。2.3界面始终提交用户
   * 填写的“当日可产出An6 / 对应流通Roc”。
   */
  C.aYieldUnit = C.legacyProductionA;
  C.liquidBPer1000A =
    C.defaultProductionRoc;
  C.lockedBPer1000A =
    C.defaultProductionRoc *
    C.lockedShare /
    C.liquidShare;
  C.totalBPer1000A =
    C.liquidBPer1000A + C.lockedBPer1000A;
  C.exchangeDailyFactor =
    C.combinedFactor *
    C.defaultProductionRoc /
    C.legacyProductionA;
  C.breakEvenX = C.bank3Rate / C.exchangeDailyFactor;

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

  function buildYieldProfile(productionA, productionRoc) {
    var safeA = Number(productionA);
    var safeRoc = Number(productionRoc);
    var liquidProductionRoc = safeRoc;
    var totalProductionRoc =
      safeRoc / C.liquidShare;
    var lockedProductionRoc =
      totalProductionRoc * C.lockedShare;
    var totalRocPerA = totalProductionRoc / safeA;
    var liquidRocPerA = liquidProductionRoc / safeA;
    var lockedRocPerA =
      lockedProductionRoc / safeA;
    var exchangeDailyFactor =
      C.combinedFactor * liquidRocPerA;

    return {
      productionA: safeA,
      productionRoc: safeRoc,
      totalProductionRoc: totalProductionRoc,
      liquidProductionRoc: liquidProductionRoc,
      lockedProductionRoc: lockedProductionRoc,
      totalRocPerA: totalRocPerA,
      liquidRocPerA: liquidRocPerA,
      lockedRocPerA: lockedRocPerA,
      exchangeDailyFactor: exchangeDailyFactor,
      breakEvenX: exchangeDailyFactor > 0
        ? C.bank3Rate / exchangeDailyFactor
        : Number.POSITIVE_INFINITY
    };
  }

  function effectiveAverageDailyRate(rate, days) {
    var safeRate = Math.max(0, Number(rate) || 0);
    var safeDays = Math.max(1, Math.round(Number(days) || 1));

    return (
      Math.pow(1 + safeRate, safeDays) - 1
    ) / safeDays;
  }

  function decliningProductionSum(days) {
    var safeDays = Math.max(1, Math.round(Number(days) || 1));
    var retention = 1 - C.productionDailyDecline;

    return (
      1 - Math.pow(retention, safeDays)
    ) / C.productionDailyDecline;
  }

  function decliningProductionAverage(days) {
    var safeDays = Math.max(1, Math.round(Number(days) || 1));

    return decliningProductionSum(safeDays) / safeDays;
  }

  function comparisonTermForBalance(balance) {
    var safeBalance = Math.max(0, Number(balance) || 0);

    if (safeBalance >= C.bank3Minimum) {
      return {
        name: "区间三",
        days: C.bank3Days,
        rate: C.bank3Rate
      };
    }

    if (safeBalance >= C.bank2Minimum) {
      return {
        name: "区间二",
        days: C.bank2Days,
        rate: C.bank2Rate
      };
    }

    return {
      name: "区间一",
      days: C.bank1Days,
      rate: C.bank1Rate
    };
  }

  function buildStrategyProfile(parsed, yieldProfile) {
    var baseExchangeRate =
      C.combinedFactor * parsed.x *
      yieldProfile.liquidRocPerA;

    var comparisonTerm = comparisonTermForBalance(parsed.b);
    var comparisonProductionMultiplier =
      decliningProductionAverage(comparisonTerm.days);

    return {
      exchangeVolatility: 0,
      productionVolatility: 0,
      lowX: parsed.x,
      baseX: parsed.x,
      highX: parsed.x,
      lowProductionRoc: yieldProfile.productionRoc,
      baseProductionRoc: yieldProfile.productionRoc,
      highProductionRoc: yieldProfile.productionRoc,
      lowLiquidRocPerA: yieldProfile.liquidRocPerA,
      baseLiquidRocPerA: yieldProfile.liquidRocPerA,
      highLiquidRocPerA: yieldProfile.liquidRocPerA,
      conservativeExchangeRate: baseExchangeRate,
      baseExchangeRate: baseExchangeRate,
      optimisticExchangeRate: baseExchangeRate,
      productionDailyDecline: C.productionDailyDecline,
      comparisonTermName: comparisonTerm.name,
      comparisonDays: comparisonTerm.days,
      comparisonProductionMultiplier:
        comparisonProductionMultiplier,
      comparisonLiquidRocPerA:
        yieldProfile.liquidRocPerA *
        comparisonProductionMultiplier,
      comparisonExchangeEffectiveRate:
        baseExchangeRate * comparisonProductionMultiplier,
      bank1Days: C.bank1Days,
      bank2Days: C.bank2Days,
      bank3Days: C.bank3Days,
      bank1EffectiveRate:
        effectiveAverageDailyRate(C.bank1Rate, C.bank1Days),
      bank2EffectiveRate:
        effectiveAverageDailyRate(C.bank2Rate, C.bank2Days),
      bank3EffectiveRate:
        effectiveAverageDailyRate(C.bank3Rate, C.bank3Days)
    };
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

    var hasProductionA =
      hasHoldings &&
      typeof holdings.productionA !== "undefined";

    var hasProductionRoc =
      hasHoldings &&
      typeof holdings.productionRoc !== "undefined";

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

    var productionA = hasProductionA
      ? Number(holdings.productionA)
      : C.legacyProductionA;

    var productionRoc = hasProductionRoc
      ? Number(holdings.productionRoc)
      : C.defaultProductionRoc;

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

    if (!isValidAsset(productionA) || productionA <= 0) {
      return {
        ok: false,
        error: "当日可产出An6数量必须是大于0的有效数字。"
      };
    }

    if (!isValidAsset(productionRoc)) {
      return {
        ok: false,
        error: "对应当日流通Roc产出必须是大于或等于0的有效数字。"
      };
    }

    return {
      ok: true,
      raw: text,
      fullInput:
        "当前持有An6=" + fixed2(a) +
        "，当前流通Roc=" + fixed2(b === null ? 0 : b) +
        "，当日可产出An6=" + fixed2(productionA) +
        "，对应当日流通Roc产出=" + fixed2(productionRoc) +
        "，区间时长=" + C.bank1Days + "/" + C.bank2Days + "/" + C.bank3Days + "天" +
        "，期限内按当日汇率不变、AN6流通Roc产出每日下降5.00%测算" +
        "，" + text,
      x: x,
      a: a,
      b: b,
      productionA: productionA,
      productionRoc: productionRoc,
      bank1Days: C.bank1Days,
      bank2Days: C.bank2Days,
      bank3Days: C.bank3Days,
      branch: b === null ? 1 : 2
    };
  }

  function compareDecision(x, breakEvenX) {
    var epsilon = 0.0000005;
    var threshold = Number(breakEvenX);

    if (!isFinite(threshold)) {
      return "bank";
    }

    var difference = x - threshold;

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

  function strategicBankEquivalent(allocation, strategyProfile) {
    return (
      allocation.bank3 * strategyProfile.bank3EffectiveRate +
      allocation.bank2 * strategyProfile.bank2EffectiveRate +
      allocation.bank1 * strategyProfile.bank1EffectiveRate
    );
  }

  function buildHorizonComparisons(strategyProfile) {
    var definitions = [
      {
        name: "区间一",
        rate: C.bank1Rate,
        days: strategyProfile.bank1Days
      },
      {
        name: "区间二",
        rate: C.bank2Rate,
        days: strategyProfile.bank2Days
      },
      {
        name: "区间三",
        rate: C.bank3Rate,
        days: strategyProfile.bank3Days
      }
    ];
    var results = [];

    for (var i = 0; i < definitions.length; i += 1) {
      var item = definitions[i];
      var bankCumulativeRate =
        Math.pow(1 + item.rate, item.days) - 1;
      var productionSum = decliningProductionSum(item.days);
      var baseExchangeCumulative =
        strategyProfile.baseExchangeRate * productionSum;

      results.push({
        name: item.name,
        rate: item.rate,
        days: item.days,
        bankCumulativeRate: bankCumulativeRate,
        productionSum: productionSum,
        finalDayProductionMultiplier:
          Math.pow(
            1 - C.productionDailyDecline,
            item.days - 1
          ),
        conservativeExchangeCumulative:
          baseExchangeCumulative,
        baseExchangeCumulative: baseExchangeCumulative,
        optimisticExchangeCumulative:
          baseExchangeCumulative,
        conservativeWinner:
          baseExchangeCumulative > bankCumulativeRate
            ? "exchange"
            : "bank"
      });
    }

    return results;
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

  function positionRemainder(totalA) {
    var safeTotal = Math.max(0, Number(totalA) || 0);
    var remainder = safeTotal % C.maxA;

    if (
      Math.abs(remainder) < 0.0000001 ||
      Math.abs(remainder - C.maxA) < 0.0000001
    ) {
      return 0;
    }

    return remainder;
  }

  function hasEstablishedPartialPosition(totalA) {
    var remainder = positionRemainder(totalA);

    return remainder >= C.minA - 0.0000001 &&
      remainder < C.maxA - 0.0000001;
  }

  function minimumAdditionForPosition(totalA) {
    return hasEstablishedPartialPosition(totalA)
      ? C.minTopUpA
      : C.minA;
  }

  function isAdditionStepValid(addedA) {
    var safeAdded = Number(addedA);

    if (!isFinite(safeAdded) || safeAdded <= 0) {
      return false;
    }

    var units = safeAdded / C.addStepA;

    return Math.abs(units - Math.round(units)) < 0.0000001;
  }

  function minimumExecutableAddition(a, x, minimumB) {
    var factor = Number(x) * C.combinedFactor;
    var rocFloor = Math.max(
      C.minWithdrawB,
      Number(minimumB) || 0
    );

    if (!isFinite(factor) || factor <= 0) {
      return Number.MAX_VALUE;
    }

    var minimumA = minimumAdditionForPosition(a);
    var requiredA = Math.max(minimumA, rocFloor * factor);
    var units = Math.ceil(
      requiredA / C.addStepA - 0.0000000001
    );

    for (var i = 0; i < 250; i += 1) {
      var addedA = (units + i) * C.addStepA;

      if (
        addedA >= minimumA - 0.0000001 &&
        buildAccountPlan(a + addedA).feasible
      ) {
        return addedA;
      }
    }

    return Number.MAX_VALUE;
  }

  function minimumExecutableExchange(a, x, minimumB) {
    var factor = Number(x) * C.combinedFactor;
    var addedA = minimumExecutableAddition(
      a,
      x,
      minimumB
    );

    return isFinite(addedA) && factor > 0
      ? addedA / factor
      : Number.MAX_VALUE;
  }

  function optimizeAllocation(
    a,
    b,
    x,
    minimumB,
    yieldProfile,
    strategyProfile
  ) {
    yieldProfile = yieldProfile || buildYieldProfile(
      C.legacyProductionA,
      C.defaultProductionRoc
    );

    strategyProfile = strategyProfile || buildStrategyProfile(
      {
        x: x,
        b: b,
        bank1Days: C.bank1Days,
        bank2Days: C.bank2Days,
        bank3Days: C.bank3Days
      },
      yieldProfile
    );

    var factor = x * C.combinedFactor;
    var bankOnly = allocateBank(b);
    var bankOnlyStrategicEquivalent =
      strategicBankEquivalent(
        bankOnly,
        strategyProfile
      );
    var minimumAdditionA =
      minimumAdditionForPosition(a);
    var maxAddedA = b * factor;
    var best = {
      action: "bank",
      exchangeB: 0,
      remainingB: b,
      afterWithdrawB: 0,
      addedA: 0,
      addedLiquidYield: 0,
      addedConservativeYield: 0,
      addedLockedYield: 0,
      bank: bankOnly,
      bankInterest: bankOnly.totalInterest,
      bankStrategicEquivalent:
        bankOnlyStrategicEquivalent,
      dailyLiquidYield:
        a * yieldProfile.liquidRocPerA +
        bankOnly.totalInterest,
      strategicDailyEquivalent:
        a * strategyProfile.comparisonLiquidRocPerA +
        bankOnlyStrategicEquivalent,
      accountPlan: buildAccountPlan(a)
    };
    var candidates = {};

    function addCandidateFromAddition(value) {
      var addedA = Number(value);

      if (
        !isFinite(addedA) ||
        addedA < minimumAdditionA - 0.0000001 ||
        addedA > maxAddedA + 0.0000001 ||
        !isAdditionStepValid(addedA)
      ) {
        return;
      }

      var exchangeB = addedA / factor;

      if (
        exchangeB < minimumB - 0.0000001 ||
        exchangeB < C.minWithdrawB - 0.0000001
      ) {
        return;
      }

      var key = addedA.toFixed(6);

      if (candidates[key]) {
        return;
      }
      candidates[key] = true;

      var accountPlan = buildAccountPlan(a + addedA);

      if (!accountPlan.feasible) {
        return;
      }

      var remainingB = b - exchangeB;

      if (Math.abs(remainingB) < 0.0000001) {
        remainingB = 0;
      }

      var bank = allocateBank(remainingB);
      var addedLiquidYield =
        addedA * yieldProfile.liquidRocPerA;
      var addedConservativeYield =
        addedA * strategyProfile.comparisonLiquidRocPerA;
      var bankStrategicEquivalent =
        strategicBankEquivalent(bank, strategyProfile);
      var dailyLiquidYield =
        a * yieldProfile.liquidRocPerA +
        addedLiquidYield +
        bank.totalInterest;
      var strategicDailyEquivalent =
        a * strategyProfile.comparisonLiquidRocPerA +
        addedConservativeYield +
        bankStrategicEquivalent;

      if (
        strategicDailyEquivalent >
        best.strategicDailyEquivalent + 0.0000001
      ) {
        best = {
          action: remainingB > 0.0000001
            ? "mixed"
            : "exchange",
          exchangeB: exchangeB,
          remainingB: remainingB,
          afterWithdrawB: exchangeB * C.withdrawFactor,
          addedA: addedA,
          addedLiquidYield: addedLiquidYield,
          addedConservativeYield:
            addedConservativeYield,
          addedLockedYield:
            addedA * yieldProfile.lockedRocPerA,
          bank: bank,
          bankInterest: bank.totalInterest,
          bankStrategicEquivalent:
            bankStrategicEquivalent,
          dailyLiquidYield: dailyLiquidYield,
          strategicDailyEquivalent:
            strategicDailyEquivalent,
          accountPlan: accountPlan
        };
      }
    }

    if (b < minimumB - 0.0000001 || factor <= 0) {
      return best;
    }

    function addAroundExchange(value) {
      var exchangeB = Number(value);

      if (!isFinite(exchangeB) || exchangeB < 0) {
        return;
      }

      var targetA = Math.min(b, exchangeB) * factor;
      var baseUnits = Math.floor(
        targetA / C.addStepA + 0.0000000001
      );

      for (var offset = -8; offset <= 8; offset += 1) {
        addCandidateFromAddition(
          (baseUnits + offset) * C.addStepA
        );
      }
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

    for (var j = 0; j < points.length; j += 1) {
      addAroundExchange(points[j]);
    }

    return best;
  }

  function calculate(parsed) {
    var x = Number(parsed.x);
    var a = Number(parsed.a || 0);
    var b = parsed.b === null
      ? null
      : Number(parsed.b || 0);

    var yieldProfile = buildYieldProfile(
      parsed.productionA || C.legacyProductionA,
      typeof parsed.productionRoc === "undefined"
        ? C.defaultProductionRoc
        : parsed.productionRoc
    );

    var strategyProfile = buildStrategyProfile(
      parsed,
      yieldProfile
    );
    var horizonComparisons =
      buildHorizonComparisons(strategyProfile);

    var exchangeDailyRate =
      yieldProfile.exchangeDailyFactor * x;

    var exchangeFactorA = x * C.combinedFactor;
    var establishedPartialPosition =
      hasEstablishedPartialPosition(a);
    var minimumAdditionA =
      minimumAdditionForPosition(a);

    var rawMinimumB =
      minimumAdditionA / exchangeFactorA;

    var roundedMinimumB =
      ceilAsset(rawMinimumB);

    var compliantMinimumB =
      minimumExecutableExchange(
        a,
        x,
        C.minWithdrawB
      );

    var minimumExecutableAddedA =
      compliantMinimumB * exchangeFactorA;

    var currentLiquidYield =
      a * yieldProfile.liquidRocPerA;

    var currentLockedYield =
      a * yieldProfile.lockedRocPerA;

    var currentTotalYield =
      currentLiquidYield +
      currentLockedYield;

    var result = {
      branch: parsed.branch,
      raw: parsed.raw,
      x: x,
      a: a,
      b: b,

      productionA: yieldProfile.productionA,
      productionRoc: yieldProfile.productionRoc,
      totalProductionRoc:
        yieldProfile.totalProductionRoc,
      liquidProductionRoc:
        yieldProfile.liquidProductionRoc,
      lockedProductionRoc:
        yieldProfile.lockedProductionRoc,
      liquidShare: C.liquidShare,
      lockedShare: C.lockedShare,
      productionDailyDecline:
        C.productionDailyDecline,
      strategyProfile: strategyProfile,
      horizonComparisons: horizonComparisons,
      liquidRocPerA: yieldProfile.liquidRocPerA,
      lockedRocPerA: yieldProfile.lockedRocPerA,
      breakEvenX: yieldProfile.breakEvenX,

      decision: compareDecision(
        x,
        yieldProfile.breakEvenX
      ),

      exchangeDailyRate: exchangeDailyRate,
      exchangeDailyPercent:
        exchangeDailyRate * 100,
      conservativeExchangeDailyPercent:
        strategyProfile.conservativeExchangeRate * 100,
      optimisticExchangeDailyPercent:
        strategyProfile.optimisticExchangeRate * 100,
      bank1DailyPercent: C.bank1Rate * 100,
      bank2DailyPercent: C.bank2Rate * 100,
      bank3DailyPercent: C.bank3Rate * 100,

      rawMinimumB: rawMinimumB,
      roundedMinimumB: roundedMinimumB,
      compliantMinimumB: compliantMinimumB,
      minimumExecutableB: compliantMinimumB,
      minimumExecutableAddedA:
        minimumExecutableAddedA,
      minimumAdditionA: minimumAdditionA,
      additionStepA: C.addStepA,
      establishedPartialPosition:
        establishedPartialPosition,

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
        fullExchangeA * yieldProfile.liquidRocPerA;

      var theoreticalAddedLockedYield =
        fullExchangeA * yieldProfile.lockedRocPerA;

      var withdrawExecutable =
        b >= C.minWithdrawB;

      var baseDcaFeasible =
        withdrawExecutable &&
        b >= compliantMinimumB &&
        fullExchangeA >= minimumAdditionA;

      var projectedAccountPlan =
        buildAccountPlan(a + fullExchangeA);
      var fullExchangeStepValid =
        isAdditionStepValid(fullExchangeA);
      var fullExchangeStepBlocked =
        baseDcaFeasible &&
        !fullExchangeStepValid;
      var fullExchangePositionBlocked =
        baseDcaFeasible &&
        fullExchangeStepValid &&
        !projectedAccountPlan.feasible;
      var fullExchangeFeasible =
        baseDcaFeasible &&
        fullExchangeStepValid &&
        projectedAccountPlan.feasible;
      var optimal = optimizeAllocation(
        a,
        b,
        x,
        compliantMinimumB,
        yieldProfile,
        strategyProfile
      );
      var dcaFeasible =
        optimal.exchangeB > 0.0000001;

      var bankScenarioLiquidYield =
        currentLiquidYield +
        bank.totalInterest;

      var bankScenarioLockedYield =
        currentLockedYield;

      var bankScenarioStrategicYield =
        a * strategyProfile.comparisonLiquidRocPerA +
        strategicBankEquivalent(bank, strategyProfile);

      var exchangeScenarioLiquidYield =
        optimal.dailyLiquidYield;

      var exchangeScenarioLockedYield =
        currentLockedYield +
        optimal.addedLockedYield;

      var exchangeScenarioStrategicYield =
        optimal.strategicDailyEquivalent;

      var totalAAfterExchange =
        a + optimal.addedA;

      /*
       * 有实际余额时，结论必须来自约束优化结果，而不是固定拿
       * 区间三的1.3%门槛替代当前可用区间。
       */
      result.decision = dcaFeasible
        ? "exchange"
        : "bank";
      result.benchmarkDecision = compareDecision(
        x,
        yieldProfile.breakEvenX
      );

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
      result.fullExchangeStepValid =
        fullExchangeStepValid;
      result.fullExchangeStepBlocked =
        fullExchangeStepBlocked;
      result.projectedAccountPlan =
        projectedAccountPlan;
      result.positionGapB = Math.max(
        0,
        compliantMinimumB - b
      );
      result.positionGapAn6 =
        fullExchangePositionBlocked
          ? projectedAccountPlan.gapToValidAn6
          : 0;

      result.thresholdGapB =
        Math.max(
          0,
          compliantMinimumB - b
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

      result.bankScenarioStrategicYield =
        bankScenarioStrategicYield;

      result.exchangeScenarioStrategicYield =
        exchangeScenarioStrategicYield;

      result.strategicAdvantage =
        exchangeScenarioStrategicYield -
        bankScenarioStrategicYield;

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
    var threshold = fixed6(data.breakEvenX);

    if (data.branch === 2) {
      if (data.optimal.action === "mixed") {
        return (
          "结论：混合配置优先。约束优化器建议部分兑换、剩余Roc存入最高可用区间；按当日汇率在对应期限内不变、AN6流通Roc产出每日下降5.00%测算，预计比全部存区间每日多" +
          fixed2(data.strategicAdvantage) +
          " Roc期限日均等效收益。"
        );
      }

      if (data.optimal.action === "exchange") {
        return (
          "结论：定投优先。按当日汇率在对应期限内不变、AN6流通Roc产出每日下降5.00%，并结合当前余额、适用区间与仓位约束计算，兑换方案预计比全部存区间每日多" +
          fixed2(data.strategicAdvantage) +
          " Roc期限日均等效收益。"
        );
      }

      return (
        "结论：存钱优先。按当日汇率在对应期限内不变、AN6流通Roc产出每日下降5.00%、区间复利、定投门槛与仓位约束计算，兑换方案未形成更高的期限日均等效收益。"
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
      if (!isFinite(data.breakEvenX)) {
        return (
          "结论：存钱优先。当前对应当日流通Roc产出为0，兑换新增An6不会增加当日可流通收益。"
        );
      }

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

    lines.push("- 区间一基础日化收益率：0.50%");
    lines.push("- 区间二基础日化收益率：1.00%");
    lines.push("- 区间三基础日化收益率：1.30%");

    if (data.branch === 2) {
      lines.push(
        "- 当前流通Roc：" +
        fixed2(data.b) +
        " Roc"
      );
    }

    lines.push(
      "- 当日产出参数：每" +
      fixed2(data.productionA) +
      " An6对应产生流通Roc " +
      fixed2(data.productionRoc) +
      "；按流通占70.00%反推总Roc " +
      fixed2(data.totalProductionRoc) +
      "，报告另列锁定Roc " +
      fixed2(data.lockedProductionRoc)
    );

    lines.push(
      "- 期限测算中，每日AN6流通Roc产出按前一日下降5.00%；区间一/二/三分别按90/180/360天计算。"
    );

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
      "%（0.9405 × " +
      fixed2(data.productionRoc) +
      " ÷ " +
      fixed2(data.productionA) +
      " × X）"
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
    }

    lines.push(
      "- " + conclusionLine(data)
    );

    lines.push("");

    lines.push("### 2.2 定投门槛计算");

    lines.push(
      data.establishedPartialPosition
        ? "- 当前末仓已达到70.00 An6且低于2000.00 An6，属于已建立的未满仓；单次最少新增10.00 An6。"
        : "- 当前没有已建立的未满仓；如需新建仓位，首次持仓至少为70.00 An6。"
    );

    lines.push(
      "- 每次实际新增An6必须为10.00 An6的整数倍。"
    );

    lines.push(
      "- 当前基础新增门槛" +
      fixed2(data.minimumAdditionA) +
      " ÷（" +
      fixed2(data.x) +
      " × 0.9405）=" +
      fixed2(data.rawMinimumB) +
      " Roc"
    );

    lines.push(
      "- 同时满足20.00 Roc起提、10.00 An6倍数与仓位有效性后，最早可执行兑换为：" +
      fixed2(data.compliantMinimumB) +
      " Roc，对应新增" +
      fixed2(data.minimumExecutableAddedA) +
      " An6"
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
        " An6，满足本次最低新增要求，且为10.00 An6的整数倍。"
      );

      lines.push(
        "- 仓位检查通过：" +
        data.projectedAccountPlan.text
      );
    } else if (data.fullExchangeStepBlocked) {
      lines.push(
        "- 金额已达到基础定投门槛，但全额兑换理论新增" +
        fixed2(data.fullExchangeA) +
        " An6，不是10.00 An6的整数倍，因此不能直接全额兑换；优化器会向下搜索合规加仓额。"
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
        " An6（10.00 An6的整数倍）；仓位检查通过：" +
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
        "- 当前存在合规兑换金额，但其期限日均等效收益不高于全部存入最高可用区间，优化器不执行兑换。"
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
        "- 基准参数下，优化方案比全部存区间每日增加可流通收益：" +
        fixed2(data.exchangeAdvantage) +
        " Roc"
      );

      lines.push(
        "- 按当日汇率在对应期限内不变、AN6流通Roc产出每日下降5.00%、区间收益复利折算后，优化方案比全部存区间增加期限日均等效收益：" +
        fixed2(data.strategicAdvantage) +
        " Roc"
      );
    } else {
      lines.push(
        "- 期限约束优化器未找到期限日均等效收益严格高于全部存区间的可执行兑换配置；建议方案基准每日可流通收益为" +
        fixed2(data.exchangeScenarioLiquidYield) +
        " Roc"
      );

      lines.push(
        "- 期限日均等效收益：最终方案" +
        fixed2(data.exchangeScenarioStrategicYield) +
        " Roc，全部存区间" +
        fixed2(data.bankScenarioStrategicYield) +
        " Roc。"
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
        " Roc/天；期限日均等效优势为" +
        fixed2(data.strategicAdvantage) +
        " Roc。"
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

  function addOptimalStrategy(lines, data) {
    var profile = data.strategyProfile;

    lines.push("## 最优策略");
    lines.push("- " + conclusionLine(data));
    lines.push(
      "- 核心假设：对应期限内汇率保持为今日X=" +
      fixed2(profile.baseX) +
      "；今日每" +
      fixed2(data.productionA) +
      " An6产出" +
      fixed2(data.productionRoc) +
      "流通Roc，之后每日按前一日下降5.00%。"
    );
    lines.push(
      "- 当日基础日化比较：兑换An6 " +
      fixed2(data.exchangeDailyPercent) +
      "%，区间一 0.50%，区间二 1.00%，区间三 1.30%。"
    );
    lines.push(
      "- 本次余额的对应机会成本是" +
      profile.comparisonTermName +
      "（" +
      profile.comparisonDays +
      "天）；优化器在该期限上比较等量Roc的区间复利与兑换An6后逐日递减的累计流通Roc产出。"
    );

    for (var i = 0; i < data.horizonComparisons.length; i += 1) {
      var comparison = data.horizonComparisons[i];

      lines.push(
        "- " +
        comparison.name +
        "按" +
        comparison.days +
        "天复利测算累计收益" +
        fixed2(comparison.bankCumulativeRate * 100) +
        "%；同额Roc按今日汇率兑换An6后，同期递减产出累计为原Roc的" +
        fixed2(comparison.baseExchangeCumulative * 100) +
        "%（当日产出等效累加" +
        fixed2(comparison.productionSum) +
        "天）；优先" +
        (comparison.conservativeWinner === "exchange"
          ? "兑换An6"
          : comparison.name) +
        "。"
      );
    }

    if (data.branch === 2 && data.optimal.exchangeB > 0) {
      lines.push(
        "- 最优执行配置：兑换" +
        fixed2(data.optimal.exchangeB) +
        " Roc，新增" +
        fixed2(data.optimal.addedA) +
        " An6，保留" +
        fixed2(data.optimal.remainingB) +
        " Roc按实际可用区间处理。"
      );
    } else if (data.branch === 2) {
      lines.push(
        "- 最优执行配置：本次不兑换An6，将当前" +
        fixed2(data.b) +
        " Roc按" +
        bankDestination(data.bank) +
        "规则处理。"
      );
    }

    lines.push("");
  }

  function addStrategy(lines, data, headingNumber) {
    var threshold = fixed6(data.breakEvenX);

    lines.push(
      "## " +
      headingNumber +
      ". 完整操作流程"
    );

    lines.push(
      "1. 当前持有" +
      fixed2(data.a) +
      " An6。按本次输入的产出关系（每" +
      fixed2(data.productionA) +
      " An6每日生成流通Roc " +
      fixed2(data.productionRoc) +
      "；按流通占70.00%反推总Roc " +
      fixed2(data.totalProductionRoc) +
      "，其中锁定Roc " +
      fixed2(data.lockedProductionRoc) +
      "个）计算，当前An6每日生成流通Roc " +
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
        "实际新增An6为10.00的整数倍；" +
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
          "3. 结合当前" +
          fixed2(data.minimumAdditionA) +
          " An6最低新增要求、10.00 An6倍数和仓位边界，还需积累" +
          fixed2(data.thresholdGapB) +
          " Roc后才存在合规兑换方案。"
        );
      } else {
        lines.push(
        "3. 当前虽存在合规兑换金额，但按今日汇率不变、AN6流通Roc产出每日下降5.00%、区间时长复利和仓位约束综合计算后不支持兑换，因此保持存款。"
        );
      }

      lines.push(
        "4. 每次新增An6必须为10.00的整数倍；已建立且未满的仓位单次最少增加10.00 An6；只有当前仓满2000.00 An6后才能新建下一仓，新仓首次不得低于70.00 An6。"
      );
    } else if (data.decision === "exchange") {
      lines.push(
        "2. 流通Roc达到" +
        fixed2(data.compliantMinimumB) +
        " Roc后执行定投；每次先扣1%提取费，再扣5%兑换费，实际新增An6必须为10.00的整数倍，并须同时通过仓位检查。"
      );

      lines.push(
        "3. 已建立且未满的仓位单次最少增加10.00 An6；只有当前仓满2000.00 An6后才能新建下一仓，新仓首次不得低于70.00 An6。"
      );

      lines.push(
        "4. 未同时达到定投与仓位门槛的流通Roc按最高可用区间存放：1000.00 Roc及以上用区间三，400.00 Roc至999.99 Roc用区间二，10.00 Roc至399.99 Roc用区间一临时周转。"
      );
    } else if (isFinite(data.breakEvenX)) {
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
        " Roc时，才重新进入定投流程；每次新增An6仍必须为10.00的整数倍，并先补满当前仓至2000.00 An6，之后才可开新仓。"
      );
    } else {
      lines.push(
        "2. 当前对应当日流通Roc产出为0，本次不执行Roc换An6。"
      );

      lines.push(
        "3. 流通Roc按最高可用区间存放：1000.00 Roc及以上存区间三，400.00 Roc至999.99 Roc存区间二，10.00 Roc至399.99 Roc存区间一。"
      );

      lines.push(
        "4. 当产出参数发生变化时，重新填写当日可产出An6与对应流通Roc产出后再生成策略。"
      );
    }

    lines.push("");
  }

  function addWarnings(lines, headingNumber, data) {
    lines.push(
      "## " +
      headingNumber +
      ". 提醒"
    );

    lines.push(
      "- 锁定资金：按本次输入每" +
      fixed2(data.productionA) +
      " An6对应流通Roc " +
      fixed2(data.productionRoc) +
      "，按流通占总产出70.00%反推锁定部分为" +
      fixed2(data.lockedProductionRoc) +
      " Roc锁定产出；锁定360.00天，期间不能提取、兑换或存入区间，也不计入可操作日化收益比较。"
    );

    lines.push(
      "- 流通产出：界面中的对应当日Roc数量直接按流通Roc处理，可用于存入区间、提取和兑换An6；反推的锁定Roc只在报告中列示，不参与策略收益与复投比较。"
    );

    lines.push(
      "- 手续费：Roc换An6必须连续计入1%提取费和5%兑换费，综合折算系数只能使用0.9405；存入区间手续费为0.00%。"
    );

    lines.push(
      "- 仓位限制：单仓上限2000.00 An6；已建立且未满的仓位单次最少增加10.00 An6，每次新增必须为10.00的整数倍；必须先装满当前仓才允许新建下一仓，新仓首次持仓不得低于70.00 An6。"
    );

    lines.push(
      "- 提取限制：流通Roc低于20.00 Roc时不能发起提取兑换。"
    );

    lines.push(
      "- 最优口径：本报告将用户当日输入的汇率作为对应期限内的不变汇率，并将当日AN6流通Roc产出按每日下降5.00%求累计值；再与区间一的90天、区间二的180天、区间三的360天复利收益比较。"
    );

    lines.push(
      "- 风险边界：实际汇率会波动，本报告依用户指定只做“期限内汇率不变”的对照测算；未模拟逐日汇率路径、平台信用、规则调整、流动性和锁定Roc到期价值，实际操作前应单独评估这些风险。"
    );
  }

  function buildReport(data) {
    var lines = [
      "# 平台资产测算报告",
      ""
    ];

    addOptimalStrategy(lines, data);

    addStrategy(lines, data, 1);

    lines.push("## 2. 细致分析计算");
    lines.push("");

    addBaseSections(lines, data);

    if (data.branch === 2) {
      addInventorySections(lines, data);
    }

    addWarnings(lines, 3, data);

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
        "## 最优策略",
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
        "## 最优策略",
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
    buildYieldProfile: buildYieldProfile,
    buildStrategyProfile: buildStrategyProfile,
    buildHorizonComparisons: buildHorizonComparisons,
    strategicBankEquivalent: strategicBankEquivalent,
    decliningProductionSum: decliningProductionSum,
    decliningProductionAverage:
      decliningProductionAverage,
    hasEstablishedPartialPosition:
      hasEstablishedPartialPosition,
    minimumAdditionForPosition:
      minimumAdditionForPosition,
    isAdditionStepValid: isAdditionStepValid,
    minimumExecutableExchange:
      minimumExecutableExchange,
    fixed2: fixed2,
    fixed6: fixed6
  };
}(this));
