(function () {
  "use strict";

  var STORAGE_CONFIG = "roc-agent-config-v5";
  var PREVIOUS_STORAGE_CONFIG = "roc-agent-config-v4";
  var LEGACY_STORAGE_CONFIG = "roc-agent-config-v1";
  var STORAGE_HISTORY = "roc-agent-history-v5";
  var PREVIOUS_STORAGE_HISTORY = "roc-agent-history-v4";

  var state = {
    config: {
      enabled: true,
      provider: "ollama",
      baseUrl: "http://127.0.0.1:11434/v1",
      model: "qwen3.5:9b",
      apiKey: "",
      apiKeyConfigured: false
    },
    history: [],
    currentReport: "",
    currentData: null,
    systemPrompt: ""
  };

  var el = {};

  function byId(id) {
    return document.getElementById(id);
  }

  function cacheElements() {
    el.strategyForm = byId("strategyForm");

    el.currentA = byId("currentA");
    el.currentB = byId("currentB");
    el.productionA = byId("productionA");
    el.productionRoc = byId("productionRoc");
    el.assetError = byId("assetError");

    el.strategyInput = byId("strategyInput");
    el.inputError = byId("inputError");
    el.generateButton = byId("generateButton");
    el.clearButton = byId("clearButton");

    el.branchBadge = byId("branchBadge");
    el.metricDecision = byId("metricDecision");
    el.metricExchangeRate = byId("metricExchangeRate");
    el.metricThreshold = byId("metricThreshold");
    el.exchangeBar = byId("exchangeBar");
    el.exchangeBarValue = byId("exchangeBarValue");
    el.bank1Bar = byId("bank1Bar");
    el.bank2Bar = byId("bank2Bar");
    el.bankBar = byId("bankBar");
    el.bank1BarValue = byId("bank1BarValue");
    el.bank2BarValue = byId("bank2BarValue");
    el.bank3BarValue = byId("bank3BarValue");
    el.comparisonScale = byId("comparisonScale");

    el.reportEmpty = byId("reportEmpty");
    el.reportContent = byId("reportContent");
    el.engineBadge = byId("engineBadge");
    el.copyReport = byId("copyReport");
    el.downloadReport = byId("downloadReport");

    el.openSettings = byId("openSettings");
    el.settingsDialog = byId("settingsDialog");
    el.modelEnabled = byId("modelEnabled");
    el.modelProvider = byId("modelProvider");
    el.modelBaseUrl = byId("modelBaseUrl");
    el.modelName = byId("modelName");
    el.modelApiKey = byId("modelApiKey");
    el.modelApiHint = byId("modelApiHint");
    el.connectionResult = byId("connectionResult");
    el.testConnection = byId("testConnection");
    el.saveSettings = byId("saveSettings");

    el.sidebarStatusDot = byId("sidebarStatusDot");
    el.sidebarStatusTitle = byId("sidebarStatusTitle");
    el.sidebarStatusDetail = byId("sidebarStatusDetail");

    el.historyCount = byId("historyCount");
    el.historyList = byId("historyList");
    el.historyEmpty = byId("historyEmpty");
    el.clearHistory = byId("clearHistory");

    el.workspaceView = byId("workspaceView");
    el.historyView = byId("historyView");
    el.viewEyebrow = byId("viewEyebrow");
    el.viewTitle = byId("viewTitle");
  }

  function setDate() {
    var date = new Date();
    var currentDate = byId("currentDate");

    if (!currentDate) {
      return;
    }

    currentDate.textContent = new Intl.DateTimeFormat("zh-CN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short"
    }).format(date);
  }

  function loadLocalState() {
    try {
      var rawConfig =
        localStorage.getItem(STORAGE_CONFIG) ||
        localStorage.getItem(PREVIOUS_STORAGE_CONFIG) ||
        localStorage.getItem(LEGACY_STORAGE_CONFIG) ||
        "null";
      var savedConfig = JSON.parse(
        rawConfig
      );

      if (savedConfig) {
        state.config.enabled = savedConfig.enabled !== false;
        state.config.provider =
          savedConfig.provider || state.config.provider;
        state.config.baseUrl =
          savedConfig.baseUrl || state.config.baseUrl;
        state.config.model =
          savedConfig.model || state.config.model;

        persistSafeModelConfig();
        localStorage.removeItem(PREVIOUS_STORAGE_CONFIG);
        localStorage.removeItem(LEGACY_STORAGE_CONFIG);
      }
    } catch (error) {
      // 本地配置损坏时继续使用默认配置。
    }

    try {
      /* 旧配置可能保存过密钥，2.3启动时继续主动清除。 */
      localStorage.removeItem(LEGACY_STORAGE_CONFIG);
    } catch (error) {
      // 浏览器禁用本地存储时继续运行。
    }

    try {
      var currentHistoryRaw =
        localStorage.getItem(STORAGE_HISTORY);
      var previousHistoryRaw =
        localStorage.getItem(PREVIOUS_STORAGE_HISTORY);
      var migratedFrom22 =
        !currentHistoryRaw && Boolean(previousHistoryRaw);
      var savedHistory = JSON.parse(
        currentHistoryRaw ||
        previousHistoryRaw ||
        "[]"
      );

      state.history = Array.isArray(savedHistory)
        ? savedHistory.slice(0, 12)
        : [];

      if (migratedFrom22) {
        for (var historyIndex = 0;
          historyIndex < state.history.length;
          historyIndex += 1) {
          var legacySummary =
            state.history[historyIndex].summary || {};
          var legacyProductionRoc =
            Number(legacySummary.productionRoc);

          if (isFinite(legacyProductionRoc)) {
            legacySummary.productionRoc =
              legacyProductionRoc * 0.70;
            legacySummary.migratedFromTotalRoc = true;
            state.history[historyIndex].summary = legacySummary;
          }
        }
      }

      if (
        !currentHistoryRaw &&
        state.history.length
      ) {
        localStorage.setItem(
          STORAGE_HISTORY,
          JSON.stringify(state.history)
        );
      }
    } catch (error) {
      state.history = [];
    }
  }

  function loadServerConfig() {
    return fetch("/api/config", { cache: "no-store" })
      .then(function (response) {
        return response.json();
      })
      .then(function (config) {
        var hasSaved = localStorage.getItem(STORAGE_CONFIG);

        state.config.apiKeyConfigured =
          config.apiKeyConfigured === true;

        if (!hasSaved) {
          state.config.provider =
            config.provider || state.config.provider;
          state.config.baseUrl =
            config.baseUrl || state.config.baseUrl;
          state.config.model =
            config.model || state.config.model;
        }

        updateModelStatus("idle");
      })
      .catch(function () {
        updateModelStatus("offline", "服务配置读取失败");
      });
  }

  function loadPrompt() {
    if (state.systemPrompt) {
      return Promise.resolve(state.systemPrompt);
    }

    return fetch("agent-system.txt", { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) {
          throw new Error("系统提示词读取失败");
        }

        return response.text();
      })
      .then(function (prompt) {
        state.systemPrompt = prompt;
        return prompt;
      });
  }

  function updateModelStatus(mode, detail) {
    if (
      !el.sidebarStatusDot ||
      !el.sidebarStatusTitle ||
      !el.sidebarStatusDetail
    ) {
      return;
    }

    el.sidebarStatusDot.className = "status-dot";

    if (mode === "working") {
      el.sidebarStatusDot.classList.add("working");
      el.sidebarStatusTitle.textContent = "大模型处理中";
      el.sidebarStatusDetail.textContent =
        detail || state.config.model;
      return;
    }

    if (mode === "online") {
      el.sidebarStatusDot.classList.add("online");
      el.sidebarStatusTitle.textContent =
        state.config.provider === "ollama"
          ? "本地模型已连接"
          : "云端 API 已连接";
      el.sidebarStatusDetail.textContent =
        detail || state.config.model;
      return;
    }

    if (mode === "offline") {
      el.sidebarStatusTitle.textContent = "规则引擎已接管";
      el.sidebarStatusDetail.textContent =
        detail || "模型服务不可用";
      return;
    }

    el.sidebarStatusTitle.textContent = "规则引擎就绪";
    el.sidebarStatusDetail.textContent = state.config.enabled
      ? state.config.model + " 待连接"
      : "大模型润色已停用";
  }

  function persistSafeModelConfig() {
    localStorage.setItem(
      STORAGE_CONFIG,
      JSON.stringify({
        enabled: state.config.enabled,
        provider: state.config.provider,
        baseUrl: state.config.baseUrl,
        model: state.config.model
      })
    );
  }

  function updateProviderHint() {
    var cloud =
      el.modelProvider.value === "openai-compatible";

    el.modelBaseUrl.placeholder = cloud
      ? "https://你的服务商地址/v1"
      : "http://127.0.0.1:11434/v1";
    el.modelName.placeholder = cloud
      ? "填写服务商提供的模型名称"
      : "qwen3.5:9b";
    el.modelApiKey.placeholder = cloud
      ? "填写云端 API Key"
      : "本地模型通常可留空";

    if (state.config.apiKeyConfigured) {
      el.modelApiHint.textContent =
        "启动环境变量中已配置密钥；此处留空即可。页面输入的密钥不会写入浏览器持久存储。";
    } else {
      el.modelApiHint.textContent =
        "密钥仅保留在本次页面会话中，不写入浏览器持久存储。";
    }
  }

  function fillSettings() {
    el.modelEnabled.checked = state.config.enabled;
    el.modelProvider.value = state.config.provider;
    el.modelBaseUrl.value = state.config.baseUrl;
    el.modelName.value = state.config.model;
    el.modelApiKey.value = state.config.apiKey;
    updateProviderHint();
    el.connectionResult.textContent = "";
    el.connectionResult.className = "connection-result";
  }

  function saveSettings() {
    var baseUrl = el.modelBaseUrl.value.trim();
    var model = el.modelName.value.trim();

    if (el.modelEnabled.checked && (!baseUrl || !model)) {
      el.connectionResult.textContent =
        "启用大模型时必须填写接口地址和模型名称。";
      el.connectionResult.className =
        "connection-result error";
      return;
    }

    state.config.enabled = el.modelEnabled.checked;
    state.config.provider = el.modelProvider.value;
    state.config.baseUrl = baseUrl || state.config.baseUrl;
    state.config.model = model;
    state.config.apiKey = el.modelApiKey.value;

    persistSafeModelConfig();

    updateModelStatus("idle");
    el.settingsDialog.close();
  }

  function modelRequest(messages) {
    return fetch("/api/model", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        baseUrl: state.config.baseUrl,
        model: state.config.model,
        apiKey: state.config.apiKey,
        messages: messages
      })
    }).then(function (response) {
      return response
        .json()
        .catch(function () {
          return {
            ok: false,
            error: "模型服务返回了无效响应"
          };
        })
        .then(function (body) {
          if (!response.ok || !body.ok) {
            throw new Error(
            body.error || "模型服务连接失败"
            );
          }

          return body;
        });
    });
  }

  function testConnection() {
    var baseUrl = el.modelBaseUrl.value.trim();
    var model = el.modelName.value.trim();

    if (!baseUrl || !model) {
      el.connectionResult.textContent =
        "请填写接口地址和模型名称。";
      el.connectionResult.className =
        "connection-result error";
      return;
    }

    var previous = {
      provider: state.config.provider,
      baseUrl: state.config.baseUrl,
      model: state.config.model,
      apiKey: state.config.apiKey
    };

    state.config.provider = el.modelProvider.value;
    state.config.baseUrl = baseUrl;
    state.config.model = model;
    state.config.apiKey = el.modelApiKey.value;

    el.testConnection.disabled = true;
    el.connectionResult.textContent = "正在连接模型服务…";
    el.connectionResult.className = "connection-result";

    modelRequest([
      {
        role: "system",
        content: "Reply with exactly: OK"
      },
      {
        role: "user",
        content: "Connection test"
      }
    ])
      .then(function (result) {
        el.connectionResult.textContent =
          "连接成功，耗时 " + result.latencyMs + " ms。";
        el.connectionResult.className =
          "connection-result success";
        updateModelStatus("online", model);
      })
      .catch(function (error) {
        el.connectionResult.textContent =
          "连接失败：" + error.message;
        el.connectionResult.className =
          "connection-result error";
        updateModelStatus("offline", error.message);
      })
      .then(function () {
        el.testConnection.disabled = false;
        state.config.provider = previous.provider;
        state.config.baseUrl = previous.baseUrl;
        state.config.model = previous.model;
        state.config.apiKey = previous.apiKey;
      });
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function inlineMarkup(value) {
    return escapeHtml(value).replace(
      /\*\*(.+?)\*\*/g,
      "<strong>$1</strong>"
    );
  }

  function markdownToHtml(markdown) {
    var lines = String(markdown).split(/\r?\n/);
    var output = [];
    var listType = "";

    function closeList() {
      if (listType) {
        output.push("</" + listType + ">");
        listType = "";
      }
    }

    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i];
      var match;

      if (!line.trim()) {
        closeList();
        continue;
      }

      if ((match = /^###\s+(.+)$/.exec(line))) {
        closeList();
        output.push(
          "<h3>" + inlineMarkup(match[1]) + "</h3>"
        );
      } else if ((match = /^##\s+(.+)$/.exec(line))) {
        closeList();
        output.push(
          "<h2>" + inlineMarkup(match[1]) + "</h2>"
        );
      } else if ((match = /^#\s+(.+)$/.exec(line))) {
        closeList();
        output.push(
          "<h1>" + inlineMarkup(match[1]) + "</h1>"
        );
      } else if ((match = /^-\s+(.+)$/.exec(line))) {
        if (listType !== "ul") {
          closeList();
          listType = "ul";
          output.push("<ul>");
        }

        output.push(
          "<li>" + inlineMarkup(match[1]) + "</li>"
        );
      } else if ((match = /^\d+\.\s+(.+)$/.exec(line))) {
        if (listType !== "ol") {
          closeList();
          listType = "ol";
          output.push("<ol>");
        }

        output.push(
          "<li>" + inlineMarkup(match[1]) + "</li>"
        );
      } else {
        closeList();
        output.push(
          "<p>" + inlineMarkup(line) + "</p>"
        );
      }
    }

    closeList();
    return output.join("");
  }

  function renderReport(report, source) {
    state.currentReport = report;

    el.reportContent.innerHTML = markdownToHtml(report);
    el.reportContent.hidden = false;
    el.reportContent.scrollTop = 0;
    el.reportEmpty.hidden = true;

    el.copyReport.disabled = false;
    el.downloadReport.disabled = false;

    el.engineBadge.className = "engine-badge";

    if (source === "model") {
      el.engineBadge.textContent = "大模型 + 规则校验";
      el.engineBadge.classList.add("model");
    } else if (source === "fallback") {
      el.engineBadge.textContent = "规则引擎回退";
      el.engineBadge.classList.add("fallback");
    } else {
      el.engineBadge.textContent = "规则引擎";
    }
  }

  function renderMetrics(data) {
    state.currentData = data;

    var rate =
      RocRules.fixed2(data.exchangeDailyPercent) + "%";

    el.metricDecision.textContent =
      RocRules.decisionLabel(data);
    el.metricExchangeRate.textContent = rate;
    el.metricThreshold.textContent =
      RocRules.fixed2(data.compliantMinimumB) + " Roc";
    el.exchangeBarValue.textContent = rate;
    el.bank1BarValue.textContent = "0.50%";
    el.bank2BarValue.textContent = "1.00%";
    el.bank3BarValue.textContent = "1.30%";

    var maximumRate = Math.max(
      0.01,
      Number(data.exchangeDailyPercent) || 0,
      0.5,
      1.0,
      1.3
    );

    function barWidth(value) {
      return Math.max(0, value) / maximumRate * 100 + "%";
    }

    el.exchangeBar.style.width = barWidth(
      Number(data.exchangeDailyPercent) || 0
    );
    el.bank1Bar.style.width = barWidth(0.5);
    el.bank2Bar.style.width = barWidth(1.0);
    el.bankBar.style.width = barWidth(1.3);
    el.comparisonScale.textContent =
      "0–" + RocRules.fixed2(maximumRate) + "%";

    el.branchBadge.textContent =
      data.branch === 2 ? "汇率 + 资产" : "仅汇率";
  }

  function resetMetrics() {
    state.currentData = null;

    el.metricDecision.textContent = "--";
    el.metricExchangeRate.textContent = "--";
    el.metricThreshold.textContent = "--";
    el.exchangeBarValue.textContent = "--";
    el.exchangeBar.style.width = "0";
    el.bank1Bar.style.width = "0";
    el.bank2Bar.style.width = "0";
    el.bankBar.style.width = "0";
    el.comparisonScale.textContent = "0–1.30%";
    el.branchBadge.textContent = "待识别";
  }

  function setAssetError(message) {
    if (el.assetError) {
      el.assetError.textContent = message || "";
    }
  }

  function readCurrentAssets() {
    var rawA = el.currentA
      ? el.currentA.value.trim()
      : "0";
    var rawB = el.currentB
      ? el.currentB.value.trim()
      : "0";
    var rawProductionA = el.productionA
      ? el.productionA.value.trim()
      : "2000";
    var rawProductionRoc = el.productionRoc
      ? el.productionRoc.value.trim()
      : "30";
    var a = Number(rawA);
    var b = Number(rawB);
    var productionA = Number(rawProductionA);
    var productionRoc = Number(rawProductionRoc);

    if (
      rawA === "" ||
      !isFinite(a) ||
      a < 0 ||
      a > 1000000000000
    ) {
      return {
        ok: false,
        error: "当前持有An6必须是大于或等于0的有效数字。"
      };
    }

    if (
      rawB === "" ||
      !isFinite(b) ||
      b < 0 ||
      b > 1000000000000
    ) {
      return {
        ok: false,
        error: "当前流通Roc必须是大于或等于0的有效数字。"
      };
    }

    if (
      rawProductionA === "" ||
      !isFinite(productionA) ||
      productionA <= 0 ||
      productionA > 1000000000000
    ) {
      return {
        ok: false,
        error: "当日可产出An6数量必须是大于0的有效数字。"
      };
    }

    if (
      rawProductionRoc === "" ||
      !isFinite(productionRoc) ||
      productionRoc < 0 ||
      productionRoc > 1000000000000
    ) {
      return {
        ok: false,
        error: "对应当日流通Roc产出必须是大于或等于0的有效数字。"
      };
    }

    return {
      ok: true,
      a: a,
      b: b,
      productionA: productionA,
      productionRoc: productionRoc
    };
  }

  function buildModelMessages(parsed, canonical) {
    var userTask = [
      "用户当前资产：",
      "当前持有An6=" + RocRules.fixed2(parsed.a),
      "当前流通Roc=" + RocRules.fixed2(parsed.b),
      "当日可产出An6=" +
        RocRules.fixed2(parsed.productionA),
      "对应当日流通Roc产出=" +
        RocRules.fixed2(parsed.productionRoc),
      "测算假设=今日汇率在期限内不变，AN6流通Roc产出每日下降5%",
      "区间一/二/三时长=90/180/360天",
      "",
      "用户汇率输入：",
      parsed.raw,
      "",
      "确定性规则引擎标准报告：",
      canonical,
      "",
      "只输出完整报告。保留全部标题、顺序、结论和数字，不得增加任何新数字或题外内容。"
    ].join("\n");

    return [
      {
        role: "system",
        content: state.systemPrompt
      },
      {
        role: "user",
        content: userTask
      }
    ];
  }

  function addHistory(parsed, data, report, source) {
    var entry = {
      id: Date.now(),
      input: parsed.raw,
      report: report,
      source: source,
      createdAt: new Date().toISOString(),
      summary: {
        branch: data.branch,
        decision: data.decision,
        x: data.x,
        a: data.a,
        b: data.b,
        productionA: data.productionA,
        productionRoc: data.productionRoc,
        bank1Days: data.strategyProfile.bank1Days,
        bank2Days: data.strategyProfile.bank2Days,
        bank3Days: data.strategyProfile.bank3Days,
        optimalAction: data.optimal
          ? data.optimal.action
          : "",
        exchangeDailyPercent: data.exchangeDailyPercent,
        compliantMinimumB: data.compliantMinimumB
      }
    };

    state.history.unshift(entry);
    state.history = state.history.slice(0, 12);

    localStorage.setItem(
      STORAGE_HISTORY,
      JSON.stringify(state.history)
    );

    renderHistory();
  }

  function restoreGenerateButton() {
    el.generateButton.disabled = false;
    el.generateButton.textContent = "生成策略报告";
  }

  function generateReport(event) {
    event.preventDefault();

    el.inputError.textContent = "";
    setAssetError("");

    var assets = readCurrentAssets();

    if (!assets.ok) {
      setAssetError(assets.error);
      resetMetrics();
      return;
    }

    var parsed = RocRules.parseInput(
      el.strategyInput.value,
      {
        a: assets.a,
        b: assets.b,
        productionA: assets.productionA,
        productionRoc: assets.productionRoc
      }
    );

    if (!parsed.ok) {
      el.inputError.textContent = parsed.error;
      resetMetrics();
      return;
    }

    var data = RocRules.calculate(parsed);
    var canonical = RocRules.buildReport(data);

    renderMetrics(data);
    renderReport(canonical, "rules");

    el.generateButton.disabled = true;
    el.generateButton.textContent = "生成中…";

    if (!state.config.enabled || !state.config.model) {
      addHistory(parsed, data, canonical, "rules");
      updateModelStatus("idle");
      restoreGenerateButton();
      return;
    }

    updateModelStatus("working", state.config.model);

    loadPrompt()
      .then(function () {
        return modelRequest(
          buildModelMessages(parsed, canonical)
        );
      })
      .then(function (result) {
        var validation = RocRules.validateGenerated(
          result.content,
          canonical,
          data.branch
        );

        if (!validation.ok) {
          renderReport(canonical, "fallback");
          addHistory(
            parsed,
            data,
            canonical,
            "fallback"
          );
          updateModelStatus(
            "offline",
            validation.reason
          );
          return;
        }

        renderReport(validation.text, "model");
        addHistory(
          parsed,
          data,
          validation.text,
          "model"
        );
        updateModelStatus(
          "online",
          state.config.model +
            " · " +
            result.latencyMs +
            " ms"
        );
      })
      .catch(function (error) {
        renderReport(canonical, "fallback");
        addHistory(
          parsed,
          data,
          canonical,
          "fallback"
        );
        updateModelStatus("offline", error.message);
      })
      .then(function () {
        restoreGenerateButton();
      });
  }

  function formatHistoryDate(iso) {
    var date = new Date(iso);

    return new Intl.DateTimeFormat("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    }).format(date);
  }

  function sourceLabel(source) {
    if (source === "model") {
      return "大模型";
    }

    if (source === "fallback") {
      return "规则回退";
    }

    return "规则引擎";
  }

  function historyInputLabel(entry) {
    var summary = entry.summary || {};
    var a = Number(summary.a);
    var b = Number(summary.b);
    var productionA = Number(summary.productionA);
    var productionRoc = Number(summary.productionRoc);

    if (!isFinite(a)) {
      a = 0;
    }

    if (!isFinite(b)) {
      b = 0;
    }

    if (!isFinite(productionA) || productionA <= 0) {
      productionA = 2000;
    }

    if (!isFinite(productionRoc) || productionRoc < 0) {
      productionRoc = 30;
    }

    return (
      "An6=" +
      RocRules.fixed2(a) +
      "，Roc=" +
      RocRules.fixed2(b) +
      "，流通产出=" +
      RocRules.fixed2(productionA) +
      "An6→" +
      RocRules.fixed2(productionRoc) +
      "Roc，日降5%，" +
      entry.input
    );
  }

  function renderHistory() {
    el.historyList.textContent = "";
    el.historyCount.textContent = String(
      state.history.length
    );

    el.historyEmpty.hidden = state.history.length > 0;
    el.historyList.hidden = state.history.length === 0;

    for (var i = 0; i < state.history.length; i += 1) {
      (function (entry) {
        var button = document.createElement("button");
        button.type = "button";
        button.className = "history-item";

        var input = document.createElement("div");
        input.className = "history-input";
        input.textContent = historyInputLabel(entry);

        var meta = document.createElement("div");
        meta.className = "history-meta";

        var date = document.createElement("span");
        date.textContent = formatHistoryDate(
          entry.createdAt
        );

        var source = document.createElement("span");
        source.textContent = sourceLabel(entry.source);

        meta.appendChild(date);
        meta.appendChild(source);

        var decision = document.createElement("div");
        decision.className = "history-decision";
        decision.textContent =
          entry.summary.optimalAction === "mixed"
            ? "混合配置优先"
            : entry.summary.decision === "exchange"
            ? "定投优先"
            : entry.summary.decision === "bank"
              ? "存钱优先"
              : "收益持平";

        button.appendChild(input);
        button.appendChild(meta);
        button.appendChild(decision);

        button.addEventListener("click", function () {
          openHistoryEntry(entry);
        });

        el.historyList.appendChild(button);
      }(state.history[i]));
    }
  }

  function openHistoryEntry(entry) {
    switchView("workspace");

    var summary = entry.summary || {};
    var storedA = Number(summary.a);
    var storedB = Number(summary.b);
    var storedProductionA = Number(summary.productionA);
    var storedProductionRoc = Number(summary.productionRoc);

    if (!isFinite(storedA)) {
      storedA = 0;
    }

    if (!isFinite(storedB)) {
      storedB = 0;
    }

    if (!isFinite(storedProductionA) || storedProductionA <= 0) {
      storedProductionA = 2000;
    }

    if (!isFinite(storedProductionRoc) || storedProductionRoc < 0) {
      storedProductionRoc = 30;
    }

    if (el.currentA) {
      el.currentA.value = RocRules.fixed2(storedA);
    }

    if (el.currentB) {
      el.currentB.value = RocRules.fixed2(storedB);
    }

    if (el.productionA) {
      el.productionA.value =
        RocRules.fixed2(storedProductionA);
    }

    if (el.productionRoc) {
      el.productionRoc.value =
        RocRules.fixed2(storedProductionRoc);
    }

    el.strategyInput.value = entry.input || "";
    el.inputError.textContent = "";
    setAssetError("");

    var data = {
      branch: summary.branch || 2,
      decision: summary.decision,
      optimal: summary.optimalAction
        ? { action: summary.optimalAction }
        : null,
      exchangeDailyPercent:
        Number(summary.exchangeDailyPercent) || 0,
      compliantMinimumB:
        Number(summary.compliantMinimumB) || 0
    };

    renderMetrics(data);
    renderReport(entry.report, entry.source);
  }

  function switchView(name) {
    var workspace = name === "workspace";

    el.workspaceView.hidden = !workspace;
    el.historyView.hidden = workspace;

    el.workspaceView.classList.toggle(
      "active",
      workspace
    );
    el.historyView.classList.toggle(
      "active",
      !workspace
    );

    el.viewEyebrow.textContent = workspace
      ? "策略工作台"
      : "本地归档";
    el.viewTitle.textContent = workspace
      ? "平台资产测算"
      : "历史报告";

    var navItems = document.querySelectorAll(".nav-item");

    for (var i = 0; i < navItems.length; i += 1) {
      navItems[i].classList.toggle(
        "active",
        navItems[i].getAttribute("data-view") === name
      );
    }
  }

  function clearCurrent() {
    if (el.currentA) {
      el.currentA.value = "0";
    }

    if (el.currentB) {
      el.currentB.value = "0";
    }

    if (el.productionA) {
      el.productionA.value = "2000";
    }

    if (el.productionRoc) {
      el.productionRoc.value = "30";
    }

    el.strategyInput.value = "";
    el.inputError.textContent = "";
    setAssetError("");

    el.reportContent.hidden = true;
    el.reportEmpty.hidden = false;
    el.copyReport.disabled = true;
    el.downloadReport.disabled = true;

    el.engineBadge.textContent = "规则引擎";
    el.engineBadge.className = "engine-badge";

    state.currentReport = "";
    resetMetrics();

    if (el.currentA) {
      el.currentA.focus();
    } else {
      el.strategyInput.focus();
    }
  }

  function copyReport() {
    if (!state.currentReport) {
      return;
    }

    navigator.clipboard
      .writeText(state.currentReport)
      .then(function () {
        var previous = el.copyReport.textContent;
        el.copyReport.textContent = "已复制";

        window.setTimeout(function () {
          el.copyReport.textContent = previous;
        }, 1200);
      });
  }

  function downloadReport() {
    if (!state.currentReport) {
      return;
    }

    var blob = new Blob([state.currentReport], {
      type: "text/plain;charset=utf-8"
    });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");

    link.href = url;
    link.download = "Roc平台资产测算报告.txt";

    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function clearInputErrors() {
    el.inputError.textContent = "";
    setAssetError("");
  }

  function bindEvents() {
    el.strategyForm.addEventListener(
      "submit",
      generateReport
    );
    el.clearButton.addEventListener(
      "click",
      clearCurrent
    );
    el.copyReport.addEventListener(
      "click",
      copyReport
    );
    el.downloadReport.addEventListener(
      "click",
      downloadReport
    );

    if (el.currentA) {
      el.currentA.addEventListener(
        "input",
        clearInputErrors
      );
    }

    if (el.currentB) {
      el.currentB.addEventListener(
        "input",
        clearInputErrors
      );
    }


    if (el.productionA) {
      el.productionA.addEventListener(
        "input",
        clearInputErrors
      );
    }

    if (el.productionRoc) {
      el.productionRoc.addEventListener(
        "input",
        clearInputErrors
      );
    }


    el.strategyInput.addEventListener(
      "input",
      clearInputErrors
    );

    el.openSettings.addEventListener("click", function () {
      fillSettings();
      el.settingsDialog.showModal();
    });

    el.saveSettings.addEventListener(
      "click",
      saveSettings
    );
    el.testConnection.addEventListener(
      "click",
      testConnection
    );
    el.modelProvider.addEventListener(
      "change",
      updateProviderHint
    );

    el.clearHistory.addEventListener("click", function () {
      state.history = [];
      localStorage.removeItem(STORAGE_HISTORY);
      renderHistory();
    });

    var modeButtons = document.querySelectorAll(
      ".mode-button"
    );

    for (var i = 0; i < modeButtons.length; i += 1) {
      modeButtons[i].addEventListener("click", function () {
        for (var j = 0; j < modeButtons.length; j += 1) {
          modeButtons[j].classList.remove("active");
        }

        this.classList.add("active");
        el.strategyInput.value =
          this.getAttribute("data-sample") || "";
        clearInputErrors();
        el.strategyInput.focus();
      });
    }

    var navItems = document.querySelectorAll(".nav-item");

    for (var k = 0; k < navItems.length; k += 1) {
      navItems[k].addEventListener("click", function () {
        switchView(this.getAttribute("data-view"));
      });
    }
  }

  function init() {
    cacheElements();
    setDate();
    loadLocalState();
    fillSettings();
    renderHistory();
    bindEvents();
    loadServerConfig();
  }

  document.addEventListener("DOMContentLoaded", init);
}());
