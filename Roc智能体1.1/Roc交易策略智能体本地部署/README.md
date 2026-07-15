# Roc 交易策略智能体

这是一个在本机运行的 An6/Roc 平台资产测算智能体。项目默认连接 Ollama 的 `qwen3.5:9b`，并用确定性规则引擎锁定所有关键计算结果。

生成报告后，右侧等待区会立即被报告替换。报告固定按照“完整操作流程 → 细致分析计算 → 提醒”的顺序输出。

## 当前默认模型

```text
服务：Ollama
地址：http://127.0.0.1:11434/v1
模型：qwen3.5:9b
```

启动器只在环境变量未设置时使用以上默认值，仍可通过 `ROC_MODEL_BASE_URL`、`ROC_MODEL` 和 `ROC_MODEL_API_KEY` 覆盖。

## 启动

Windows 下双击 `start-agent.cmd`，或在 PowerShell 中运行：

```powershell
.\Start-RocAgent.ps1
```

浏览器会打开 `http://127.0.0.1:8765/`。停止服务时在启动窗口按 `Ctrl+C`。

如需指定端口且不自动打开浏览器：

```powershell
.\Start-RocAgent.ps1 -Port 8877 -NoBrowser
```

项目不依赖 Python、Node.js 或第三方包。

## Ollama 准备

本机尚未安装模型时运行：

```powershell
ollama pull qwen3.5:9b
```

确认 Ollama 服务已启动：

```powershell
ollama list
```

页面右上角的模型设置可用于测试连接或临时切换模型。

## 标准输入

```text
今日汇率X=0.70
今日汇率X=0.70，现有流通Roc=1500
```

其他句式会被拒绝，不会向用户追问额外信息。

## 计算链路

1. 严格解析两种标准句式。
2. 规则引擎计算双重手续费、区间收益、定投门槛和仓位拆分。
3. 仓位按顺序装填：当前仓未满2000 An6时必须先补满，满仓后才能建立下一仓，新仓首次持仓不得低于70 An6。
4. `qwen3.5:9b` 基于标准报告生成最终文本。
5. 校验器检查固定标题、禁用内容和全部数字。
6. 模型离线或输出不合规时，自动回退规则引擎标准报告。

## 测试

有 Node.js 时可直接运行规则与界面结构测试：

```text
node tests/run-tests.js
```

Windows 下也可调用浏览器测试脚本：

```powershell
.\tests\run-tests.ps1
```

测试覆盖两种输入分支、临界汇率、三个区间、双手续费、70 An6 门槛、2000 An6 顺序满仓规则、20 Roc 起提和模型输出校验。
