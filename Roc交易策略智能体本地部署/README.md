# Roc 交易策略智能体

这是一个在本机运行的 A/B 平台资产测算智能体。项目默认连接 Ollama 的 `qwen3.5:9b`，并用确定性规则引擎锁定所有关键计算结果。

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
今日汇率X=0.70，现有流通B=1500
```

其他句式会被拒绝，不会向用户追问额外信息。

## 计算链路

1. 严格解析两种标准句式。
2. 规则引擎计算双重手续费、银行收益、定投门槛和仓位拆分。
3. `qwen3.5:9b` 基于标准报告生成最终文本。
4. 校验器检查固定标题、禁用内容和全部数字。
5. 模型离线或输出不合规时，自动回退规则引擎标准报告。

## 测试

```powershell
.\tests\run-tests.ps1
```

测试覆盖两种输入分支、临界汇率、三档银行、双手续费、70A 门槛、20B 起提和模型输出校验。
