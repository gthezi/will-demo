import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'c:/Users/WXJ/Desktop/WXJ/个人项目/Will';
const OUT_DIR = path.join(ROOT, 'will-ux-review', 'screenshots', 'scenarios-v2');
fs.mkdirSync(OUT_DIR, { recursive: true });
const executablePath = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

function startVite(appDir, port) {
  return spawn('cmd.exe', ['/c', 'npx', 'vite', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: appDir,
    stdio: 'pipe',
    windowsHide: true,
  });
}
function killTree(pid) {
  try { spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch {}
}
async function waitForUrl(url, timeoutMs = 20000) {
  const s = Date.now();
  while (Date.now() - s < timeoutMs) {
    try { if ((await fetch(url)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error('Timeout ' + url);
}

async function main() {
  const proc = startVite(path.join(ROOT, 'will-worktrees', 'wt-v2', 'will-app'), 5179);
  const url = 'http://127.0.0.1:5179/';
  try {
    await waitForUrl(url);
    const browser = await chromium.launch({ executablePath, headless: true, args: ['--disable-gpu'] });
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);

    // Load demo
    await page.locator('button[aria-label="载入示例数据"]').first().click();
    await page.waitForTimeout(300);
    const okBtn = page.locator('.ant-modal-confirm-btns .ant-btn-primary, .ant-modal-footer .ant-btn-primary');
    if ((await okBtn.count()) > 0 && (await okBtn.first().isVisible())) {
      await okBtn.first().click();
      await page.waitForTimeout(450);
    }

    // 1. Project Detail -> Tasks list & Board
    await page.locator('button.will-nav-button[aria-label="项目"]').click();
    await page.waitForTimeout(400);
    await page.locator('button:has-text("打开项目")').first().click();
    await page.waitForTimeout(450);
    await page.locator('[role="tab"]:has-text("任务")').first().click();
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(OUT_DIR, 'v2-project-tasks-list.png') });

    const boardToggle = page.locator('.ant-segmented-item:has-text("看板"), button:has-text("看板")').first();
    if ((await boardToggle.count()) > 0 && (await boardToggle.isVisible())) {
      await boardToggle.click();
      await page.waitForTimeout(450);
      await page.screenshot({ path: path.join(OUT_DIR, 'v2-project-tasks-board.png') });
    }

    // 2. Scenario C: AI Workspace -> parse -> delete junk -> select project -> confirm
    await page.locator('button.will-nav-button[aria-label="AI 工作区"]').click();
    await page.waitForTimeout(400);
    await page.locator('main textarea').first().fill('生态学课程论文下周五 23:59 前在学习通提交终稿；本周四 14:30 在生物楼 204 进行小组讨论，并提前整理文献综述大纲（无截止日期）。');
    await page.locator('main button:has-text("发送")').click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(OUT_DIR, 'v2-ai-parsed-drafts.png') });

    // Select batch project and confirm
    const projSel = page.locator('.ant-select:has-text("确认前选择目标项目")').first();
    if ((await projSel.count()) > 0) {
      await projSel.click();
      await page.waitForTimeout(250);
      await page.locator('.ant-select-item-option:has-text("课程与学习")').first().click();
      await page.waitForTimeout(250);
    }
    const confirmBtn = page.locator('button:has-text("确认添加")').first();
    if ((await confirmBtn.count()) > 0 && (await confirmBtn.isEnabled())) {
      await confirmBtn.click();
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(OUT_DIR, 'v2-ai-confirmed.png') });
    }

    // 3. Verify on Home & Calendar
    await page.locator('button.will-nav-button[aria-label="今天"]').click();
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(OUT_DIR, 'v2-home-after-ai-confirm.png') });

    await browser.close();
    console.log('Scenario captures done!');
  } finally {
    killTree(proc.pid);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
