import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HistorySidebar from '@/components/HistorySidebar';
import ReportDownload from '@/components/ReportDownload';
import { HISTORY_KEY, HISTORY_LIMIT, addToHistory, exportHistory, importHistory, loadHistory } from '@/lib/history';
import { analyzePrompt } from '@/lib/promptAnalyzer';
import { reportFileName, reportHtml, type ReportScan } from '@/lib/report';

const PROMPT = 'Write a 300-word product description for a steel water bottle. Use short sentences and end with one call to action.';
const file = (scans: unknown) => JSON.stringify({ app: 'PromptGrade', version: 1, scans });

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the report file', () => {
  it('holds the score, every area, the prompt and the rewrite', () => {
    const scan: ReportScan = analyzePrompt(PROMPT);
    const page = new DOMParser().parseFromString(reportHtml(PROMPT, scan, new Date(2027, 0, 31)), 'text/html');
    const text = page.body.textContent!;
    expect(text).toContain(`${scan.overallScore}/100`);
    expect(text).toContain('31 January 2027');
    for (const d of scan.dimensions) expect(text).toContain(d.label);
    for (const a of scan.annotations) expect(text).toContain(a.suggestion);
    expect(page.querySelector('pre')!.textContent).toBe(PROMPT);
    if (scan.rewrite.trim() !== PROMPT) expect(page.querySelectorAll('pre')[1].textContent).toBe(scan.rewrite.trim());
    expect(reportFileName(scan, new Date(2027, 0, 31))).toBe(`PromptGrade-report-${scan.overallScore}-2027-01-31.html`);
  });

  it('never turns text of the prompt into markup, and loads nothing', () => {
    const evil = '</pre><script>alert(1)</script><img src="https://evil.example/x" onerror=alert(1)>';
    const scan: ReportScan = { ...analyzePrompt(evil), verdict: evil, rewrite: `${evil} [X]`, annotations: [{ text: evil, suggestion: evil }] };
    const page = new DOMParser().parseFromString(reportHtml(evil, scan), 'text/html');
    expect(page.querySelectorAll('script, img, iframe, link, form')).toHaveLength(0);
    expect(page.querySelector('pre')!.textContent).toBe(evil);
    expect([...page.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['https://promptgrade.efficientgptprompts.com/']);
  });

  it('says "not needed" for an area that does not count, and leaves out a rewrite that changes nothing', () => {
    const scan: ReportScan = {
      overallScore: 90, grade: 'A', verdict: 'Good.', annotations: [], rewrite: 'Hi', rewriteScore: 90,
      dimensions: [{ emoji: '', label: 'Structure', score: 90, feedback: 'Short prompt.', applicable: false }],
    };
    const text = new DOMParser().parseFromString(reportHtml('Hi', scan), 'text/html').body.textContent!;
    expect(text).toContain('not needed');
    expect(text).not.toContain('Suggested rewrite');
  });

  it('names a fault only when the prompt has it', () => {
    const scan: ReportScan = {
      overallScore: 50, grade: 'D', verdict: '', annotations: [], rewrite: '',
      dimensions: [{ emoji: '', label: 'Length', score: 50, feedback: '', checks: [
        { label: 'too short', points: -25, passed: true }, { label: 'too long', points: -20, passed: false }, { label: 'has a goal', points: 10, passed: false },
      ] }],
    };
    const text = new DOMParser().parseFromString(reportHtml('Hi', scan), 'text/html').body.textContent!;
    expect(text).toContain('✗ too short (-25 points)');
    expect(text).not.toContain('too long');
    expect(text).toContain('✗ not met: has a goal (10 points)');
  });

  it('is saved with one click, without any request', async () => {
    const save = vi.fn((_: Blob) => 'blob:report');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: save, revokeObjectURL: () => {} }));
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
    const ask = vi.spyOn(globalThis, 'fetch');
    render(<ReportDownload prompt={PROMPT} result={analyzePrompt(PROMPT)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Get Audit Report' }));
    expect(names[0]).toMatch(/^PromptGrade-report-\d+-\d{4}-\d\d-\d\d\.html$/);
    expect(save.mock.calls[0][0].type).toContain('text/html');
    expect(ask).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('the history file', () => {
  it('brings the scans to another browser, scored there again', () => {
    addToHistory(PROMPT, analyzePrompt(PROMPT));
    const saved = exportHistory();
    const before = loadHistory();
    localStorage.clear();
    expect(importHistory(saved)).toEqual({ added: 1, total: 1 });
    expect(loadHistory()[0]).toMatchObject({ prompt: PROMPT, timestamp: before[0].timestamp, result: { overallScore: before[0].result.overallScore } });
    expect(importHistory(saved)).toEqual({ added: 0, total: 1 });
  });

  it('keeps the newest 50, newest first, each with its own id', () => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify([{ id: 'mine', prompt: 'mine', timestamp: 1000, result: analyzePrompt('mine') }]));
    const scans = Array.from({ length: 60 }, (_, i) => ({ prompt: `prompt ${i}`, timestamp: 980 + i }));
    expect(importHistory(file(scans))).toEqual({ added: 49, total: HISTORY_LIMIT });
    const list = loadHistory();
    expect(list[0].prompt).toBe('prompt 59');
    expect(list.some((x) => x.id === 'mine')).toBe(true);
    expect(new Set(list.map((x) => x.id)).size).toBe(HISTORY_LIMIT);
  });

  it('takes only what it can use and never the scores in the file', () => {
    const scans = [null, 5, {}, { prompt: 7 }, { prompt: '  ' }, { prompt: 'x'.repeat(100_001) }, { prompt: 'Explain rain', timestamp: 'soon', result: { overallScore: 999 } }];
    expect(importHistory(file(scans)).added).toBe(1);
    const [item] = loadHistory();
    expect(item.result.overallScore).toBe(analyzePrompt('Explain rain').overallScore);
    expect(item.timestamp).toBeGreaterThan(Date.now() - 60_000);
  });

  it('refuses other files and leaves the saved scans as they are', () => {
    addToHistory(PROMPT, analyzePrompt(PROMPT));
    const raw = localStorage.getItem(HISTORY_KEY);
    for (const bad of ['', 'hello', '{}', 'null', '{"scans":5}']) expect(() => importHistory(bad)).toThrow('not a PromptGrade history file');
    expect(localStorage.getItem(HISTORY_KEY)).toBe(raw);
  });

  it('is loaded from the history drawer, which also survives damaged storage', async () => {
    localStorage.setItem(HISTORY_KEY, '{"not":"a list"}');
    const { container } = render(<HistorySidebar isOpen onClose={() => {}} onSelectHistory={() => {}} triggerRefresh={0} />);
    expect(screen.getByText('No Scans Recorded')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save history to a file' })).toBeNull();
    const text = file([{ prompt: 'Explain rain', timestamp: 1000 }]);
    fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [{ size: text.length, text: async () => text }] } });
    await waitFor(() => expect(screen.getByText('1 total')).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Save history to a file' })).toBeTruthy();
  });
});

describe('the app', () => {
  it('has no trace of the former server in its code', () => {
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
    for (const f of [...files('src').filter((x) => !x.includes('test')), 'package.json', 'package-lock.json']) expect(readFileSync(f, 'utf8'), f).not.toMatch(/supabase/i);
    expect(existsSync('supabase')).toBe(false);
  });

  it('forgets the address that the former email form kept, and sends no address to the checkout', async () => {
    localStorage.setItem('promptgrade_blueprint_email', 'ann@example.com');
    vi.resetModules();
    await import('@/lib/premium');
    expect(localStorage.getItem('promptgrade_blueprint_email')).toBeNull();
    expect(readFileSync('src/lib/premium.ts', 'utf8')).not.toContain('prefilled_email');
  });
});
