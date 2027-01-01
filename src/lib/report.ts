// The detailed audit as one file the visitor keeps: made in the browser, no server and no email address.

import { dayStamp } from './download';

/** What the report needs from a scan. Every AnalysisResult fits. */
export interface ReportScan {
  overallScore: number;
  grade: string;
  verdict: string;
  dimensions: {
    emoji: string;
    label: string;
    score: number;
    feedback: string;
    applicable?: boolean;
    checks?: { label: string; points: number; passed: boolean }[];
  }[];
  annotations: { text: string; suggestion: string }[];
  deductions?: { label: string; points: number }[];
  rewrite: string;
  rewriteScore?: number;
}

const HTML: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (c) => HTML[c]);
const percent = (value: number) => Math.max(0, Math.min(100, Math.round(Number(value) || 0)));

// Light colours, because the file is often printed. No script and nothing loaded from elsewhere.
const STYLE = `
*{box-sizing:border-box}
body{margin:0 auto;max-width:760px;padding:32px 20px 48px;font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#16202e;background:#fff}
h1{font-size:26px;line-height:1.25;margin:0 0 4px}
h2{font-size:19px;margin:36px 0 12px;padding-top:20px;border-top:1px solid #d9e0ea}
p{margin:0 0 10px}
.small{color:#55637a;font-size:14px}
.score{display:flex;align-items:center;gap:20px;margin:24px 0 8px}
.score b{font-size:48px;line-height:1}
.score span{font-size:20px;font-weight:700;border:2px solid #16202e;border-radius:10px;padding:2px 12px}
pre{white-space:pre-wrap;overflow-wrap:anywhere;margin:0;padding:16px;border:1px solid #d9e0ea;border-radius:10px;background:#f6f8fb;font:14px/1.55 ui-monospace,Consolas,Menlo,monospace}
.area{margin:0 0 18px;break-inside:avoid}
.area h3{display:flex;justify-content:space-between;gap:12px;font-size:16px;margin:0 0 6px}
.bar{height:8px;border-radius:4px;background:#e4e9f1;overflow:hidden;margin:0 0 6px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bar i{display:block;height:100%;background:#0b8f5a}
ul{margin:6px 0 0;padding-left:20px}
li{margin:0 0 6px}
.checks{list-style:none;padding:0}
.checks li{margin:0 0 3px}
pre+p{margin-top:12px}
`;

export function reportHtml(prompt: string, scan: ReportScan, when = new Date()): string {
  const date = when.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const areas = scan.dimensions.map((d) => {
    const counted = d.applicable !== false;
    // A check with minus points is a fault: it is named only when the prompt has it.
    const checks = (d.checks ?? [])
      .filter((c) => c.points >= 0 || c.passed)
      .map((c) => `<li>${c.points < 0 ? '✗' : c.passed ? '✓' : '✗ not met:'} ${esc(c.label)} (${esc(c.points)} points)</li>`)
      .join('');
    return `<div class="area"><h3><span>${esc(d.emoji)} ${esc(d.label)}</span><span>${counted ? `${percent(d.score)}/100` : 'not needed'}</span></h3>${
      counted ? `<div class="bar"><i style="width:${percent(d.score)}%"></i></div>` : ''
    }<p class="small">${esc(d.feedback)}</p>${checks && `<ul class="small checks">${checks}</ul>`}</div>`;
  });
  const deductions = (scan.deductions ?? []).map((d) => `<li>${esc(d.label)} (${esc(d.points)} points)</li>`);
  const notes = scan.annotations.map((a) => `<li><strong>${esc(a.text)}</strong><br>${esc(a.suggestion)}</li>`);
  const rewrite = scan.rewrite.trim();
  const hasRewrite = rewrite !== '' && rewrite !== prompt.trim();

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>PromptGrade report: ${percent(scan.overallScore)}/100</title>
<style>${STYLE}</style>
</head>
<body>
<h1>Your prompt audit</h1>
<p class="small">PromptGrade, ${esc(date)}</p>
<div class="score"><b>${percent(scan.overallScore)}/100</b><span>${esc(scan.grade)}</span></div>
<p>${esc(scan.verdict)}</p>
<h2>Your prompt</h2>
<pre>${esc(prompt)}</pre>
<h2>Points per area</h2>
${deductions.length ? `<ul>${deductions.join('')}</ul>` : ''}${areas.join('\n')}
${notes.length ? `<h2>Notes</h2>\n<ul>${notes.join('\n')}</ul>` : ''}
${
  hasRewrite
    ? `<h2>Suggested rewrite${typeof scan.rewriteScore === 'number' ? ` (${percent(scan.rewriteScore)}/100)` : ''}</h2>
<pre>${esc(rewrite)}</pre>
<p class="small">${/\[[^\]]+\]/.test(rewrite) ? 'Put your own details where the brackets are. ' : ''}A higher score means that the text covers more of the checklist. It does not measure the answer of an AI.</p>`
    : ''
}
<p class="small">Scored by a fixed checklist in your browser. No AI model read this prompt, and nothing was sent to a server.
<a href="https://promptgrade.efficientgptprompts.com/">promptgrade.efficientgptprompts.com</a></p>
</body>
</html>
`;
}

export const reportFileName = (scan: ReportScan, when = new Date()) => `PromptGrade-report-${percent(scan.overallScore)}-${dayStamp(when)}.html`;
