function buildStepFallbackDetail(action, target, status) {
  return [action, target, status].filter(Boolean).join(" · ");
}

export function parseAgentMessage(message) {
  const stripAnsi = (str = "") =>
    String(str)
      .replace(/\x1b\[[0-9;]*[a-zA-Z]/g, "")
      .replace(/\u001b\[[0-9;]*[a-zA-Z]/g, "")
      .replace(/␛\[[0-9;]*[a-zA-Z]/g, "");

  const rawText = stripAnsi(message.cleanContent ?? message.content ?? "");
  const cleanLines = [];
  const autoSteps = [];

  for (const line of rawText.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) {
      cleanLines.push("");
      continue;
    }

    if (/квот|quota|failover|переключ/i.test(trimmed) && /[⚡⚠]|limit|исчерпан/i.test(trimmed)) {
      const targetText = trimmed.replace(/^[⚡⚠\s]+/, "");
      autoSteps.push({
        action: "quota",
        target: targetText,
        detail: buildStepFallbackDetail("quota", targetText, "warn"),
        status: "warn",
      });
      continue;
    }

    const thoughtMatch = trimmed.match(/^(?:▸|>)\s*Thought for\s+([0-9.]+s)/i);
    if (thoughtMatch) {
      autoSteps.push({
        action: "thought",
        target: "Глубокий анализ контекста и архитектуры",
        detail: "Декомпозиция входящей задачи, сверка зависимостей проекта и выбор оптимального маршрута выполнения.",
        duration: thoughtMatch[1],
        status: "done",
      });
      continue;
    }

    if (/^\[(LEAD|CODER|TEAM)[^\]]*\]/i.test(trimmed) || /^✔\s*(Lead|Coder)\s+response/i.test(trimmed)) {
      continue;
    }

    const cmdMatch = trimmed.match(/^>\s*(read|write|edit|bash|run|build|test|grep|search)\b\s*(.*)/i);
    if (cmdMatch) {
      const act = cmdMatch[1].toLowerCase();
      const tgt = cmdMatch[2] || "выполнение";
      autoSteps.push({
        action: act,
        target: tgt,
        detail: buildStepFallbackDetail(act, tgt, "done"),
        status: "done",
      });
      continue;
    }

    cleanLines.push(line);
  }

  const steps = [];

  if (Array.isArray(message.alerts)) {
    message.alerts.forEach((al) => {
      const txt = typeof al === "string" ? stripAnsi(al) : stripAnsi(al.text || al.message);
      steps.push({
        action: "warn",
        target: txt,
        detail: al.detail ? stripAnsi(al.detail) : buildStepFallbackDetail("warn", txt, "warn"),
        status: "warn",
      });
    });
  }

  if (message.thoughts) {
    steps.push({
      action: "thought",
      target: message.thoughtTitle || "Размышление и планирование",
      detail: stripAnsi(message.thoughts),
      duration: message.thoughtDuration,
      status: message.thoughtStatus || "done",
      defaultOpen: Boolean(message.isStreaming),
    });
  }

  autoSteps.forEach((s) => steps.push(s));

  if (Array.isArray(message.tools)) {
    message.tools.forEach((t) => {
      const rawName = (t.name || "exec").toLowerCase();
      let action = rawName;
      if (rawName.includes("read")) action = "read";
      else if (rawName.includes("write") || rawName.includes("edit")) action = "edit";
      else if (rawName.includes("bash") || rawName.includes("cmd") || rawName.includes("exec")) action = "bash";
      else if (rawName.includes("test") || rawName.includes("verify")) action = "test";
      else if (rawName.includes("judge") || rawName.includes("audit")) action = "audit";

      let status = t.status || "done";
      if (t.error || status === "failed" || status === "error") status = "error";
      else if (t.warning || status === "warn" || status === "warning") status = "warn";
      else if (status === "running" || status === "pending") status = "running";
      else status = "done";

      const targetStr = stripAnsi(t.target || t.name || "");
      const rawDetail = t.output || t.detail || t.thoughts || t.reasoning;

      steps.push({
        action,
        target: targetStr,
        detail: rawDetail ? stripAnsi(rawDetail) : buildStepFallbackDetail(action, targetStr, status),
        duration: t.duration || null,
        status,
      });
    });
  }

  return { steps, cleanText: cleanLines.join("\n").trim() };
}

