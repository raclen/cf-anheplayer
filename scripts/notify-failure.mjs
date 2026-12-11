// 工作流失败告警邮件：由 check-sources.yml 的 notify job 在任一任务失败后调用。
// 优先走 Resend；未配置 Resend 时回退 163 SMTP 通道。所有凭据只从环境变量读取。

const resendKey = process.env.RESEND_API_KEY?.trim();
const smtp163Token = process.env.SMTP_163_TOKEN?.trim();
const recipient = process.env.ALERT_TO?.trim() || "2275025@qq.com";
const sender = process.env.ALERT_FROM?.trim() || "风宝 <service@anhe-etf.bond>";

const workflow = process.env.WORKFLOW_NAME?.trim() || "洛雪音源状态检测";
const runUrl = process.env.RUN_URL?.trim() || "";
const eventName = process.env.EVENT_NAME?.trim() || "";
const refName = process.env.REF_NAME?.trim() || "";
const commitSha = process.env.COMMIT_SHA?.trim() || "";

const EVENT_LABELS = {
  schedule: "定时任务",
  workflow_dispatch: "手动触发",
  push: "推送触发",
  pull_request: "PR 触发",
};

const jobs = [
  ["检查并同步上游音源", process.env.SYNC_RESULT?.trim()],
  ["检测音源", process.env.CHECK_RESULT?.trim()],
  ["提交音源与检测结果", process.env.PUBLISH_RESULT?.trim()],
].filter(([, result]) => result && result !== "success");
const failedJobs = jobs.length ? jobs : [["工作流", "failure"]];

if (!resendKey && !smtp163Token) {
  console.error("[notify] 未配置 RESEND_API_KEY 或 SMTP_163_TOKEN，无法发送告警邮件");
  process.exit(1);
}

const subject = `【失败告警】${workflow} · ${failedJobs.map(([name]) => name).join("、")}`;

const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char],
  );

const rows = [
  ["工作流", workflow],
  ["触发方式", EVENT_LABELS[eventName] || eventName || "未知"],
  ["分支", refName || "未知"],
  ["提交", commitSha ? commitSha.slice(0, 7) : "未知"],
  ["失败任务", failedJobs.map(([name, result]) => `${name}（${result}）`).join("；")],
];

const text = [
  `主人，${workflow} 这一轮执行失败了 (｡•́︿•̀｡)`,
  "",
  ...rows.map(([label, value]) => `${label}：${value}`),
  runUrl ? `运行详情：${runUrl}` : "",
  "",
  "风宝已经记下这次失败，主人点开运行详情看看日志吧～",
]
  .filter(Boolean)
  .join("\n");

const html = `<!doctype html>
<html lang="zh-CN">
<body style="margin:0;background:#fff5f7;font-family:-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;color:#4a3f44;padding:24px">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #ffd6e0;border-radius:18px;overflow:hidden">
    <div style="background:linear-gradient(135deg,#ffb6c9,#ffd9e4);padding:22px 24px">
      <div style="font-size:13px;color:#8a5b6b;letter-spacing:.08em">ANHEPLAYER · CI 告警</div>
      <h1 style="margin:8px 0 0;font-size:20px;color:#5c3a47">主人，${escapeHtml(workflow)} 执行失败了 (｡•́︿•̀｡)</h1>
    </div>
    <div style="padding:20px 24px">
      <table style="width:100%;border-collapse:collapse;font-size:14px;line-height:1.7">
        ${rows
          .map(
            ([label, value]) => `<tr>
          <td style="padding:6px 0;color:#9b7f8a;width:88px;vertical-align:top">${escapeHtml(label)}</td>
          <td style="padding:6px 0;color:#4a3f44;word-break:break-all">${escapeHtml(value)}</td>
        </tr>`,
          )
          .join("")}
      </table>
      ${
        runUrl
          ? `<p style="margin:20px 0 0">
        <a href="${escapeHtml(runUrl)}" style="display:inline-block;padding:10px 20px;background:#ff8fab;color:#fff;text-decoration:none;border-radius:999px;font-size:14px">查看运行详情</a>
      </p>`
          : ""
      }
      <p style="margin:20px 0 0;font-size:13px;color:#9b7f8a;line-height:1.7">
        风宝已经记下这次失败，主人点开运行详情看看日志吧～ (๑•̀ㅂ•́)و✧
      </p>
    </div>
  </div>
</body>
</html>`;

async function postJson(url, headers, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 300);
    throw new Error(`${url} 返回 ${response.status}：${detail}`);
  }
  return response.json().catch(() => ({}));
}

const senders = [];
if (resendKey) {
  senders.push([
    "Resend",
    () =>
      postJson(
        "https://api.resend.com/emails",
        { Authorization: `Bearer ${resendKey}` },
        { from: sender, to: [recipient], subject, text, html },
      ),
  ]);
}
if (smtp163Token) {
  // 163 通道固定由服务端发件，不接受 to/from。
  senders.push([
    "163 SMTP",
    () =>
      postJson(
        "https://raclen.de5.net/api/mail/163",
        { Authorization: `Bearer ${smtp163Token}` },
        { subject, text, html },
      ),
  ]);
}

let lastError;
for (const [name, send] of senders) {
  try {
    await send();
    console.log(`[notify] 已通过 ${name} 发送失败告警`);
    process.exit(0);
  } catch (error) {
    lastError = error;
    console.error(`[notify] ${name} 发送失败：${error.message}`);
  }
}

console.error(`[notify] 所有告警通道均失败：${lastError?.message ?? "未知错误"}`);
process.exit(1);
