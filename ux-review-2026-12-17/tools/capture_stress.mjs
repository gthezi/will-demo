import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'c:/Users/WXJ/Desktop/WXJ/个人项目/Will';
const WT_ROOT = path.join(ROOT, 'will-worktrees');
const OUT_DIR = path.join(ROOT, 'will-ux-review', 'screenshots', 'stress-v2');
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
  try {
    spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  } catch {}
}

async function waitForUrl(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error('Timeout waiting for ' + url);
}

async function addItemViaUI(page, { kind = '待办', title, date, time }) {
  await page.locator('button.will-quick-add').first().click();
  await page.waitForTimeout(250);
  await page.locator('.ant-dropdown-menu-item:has-text("手动添加")').first().click();
  await page.waitForTimeout(350);

  if (kind === '日程') {
    await page.locator('.ant-modal .ant-segmented-item:has-text("日程")').click();
    await page.waitForTimeout(150);
  }
  await page.locator('.ant-modal input[id$="_title"], .ant-modal input.ant-input:visible').first().fill(title);

  if (date) {
    const dateInput = page.locator('.ant-modal .ant-picker').first();
    await dateInput.click();
    await page.waitForTimeout(250);
    const cell = page.locator(`.ant-picker-dropdown:visible td.ant-picker-cell[title="${date}"]`).first();
    if ((await cell.count()) > 0) {
      await cell.click();
      await page.waitForTimeout(200);
    }
  }
  if (time) {
    const [hh, mm] = time.split(':');
    const timePicker = page.locator('.ant-modal .ant-picker').nth(1);
    if ((await timePicker.count()) > 0 && (await timePicker.isVisible())) {
      await timePicker.click();
      await page.waitForTimeout(250);
      const cols = page.locator('.ant-picker-dropdown:visible .ant-picker-time-panel-column');
      if ((await cols.count()) >= 2) {
        await cols.nth(0).locator(`.ant-picker-time-panel-cell-inner:text-is("${hh}")`).first().click().catch(() => {});
        await cols.nth(1).locator(`.ant-picker-time-panel-cell-inner:text-is("${mm}")`).first().click().catch(() => {});
        await page.locator('.ant-picker-dropdown:visible .ant-picker-ok button').first().click().catch(() => {});
        await page.waitForTimeout(200);
      }
    }
  }
  await page.locator('.ant-modal button:has-text("添加安排")').click();
  await page.waitForTimeout(450);
}

async function main() {
  const proc = startVite(path.join(WT_ROOT, 'wt-v2', 'will-app'), 5178);
  const url = 'http://127.0.0.1:5178/';
  const log = [];

  try {
    await waitForUrl(url);
    const browser = await chromium.launch({ executablePath, headless: true, args: ['--disable-gpu'] });
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
    const page = await ctx.newPage();

    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);

    // Load demo data
    await page.locator('button[aria-label="载入示例数据"]').first().click();
    await page.waitForTimeout(400);
    const confirmDemo = page.locator('.ant-modal-confirm-btns .ant-btn-primary, .ant-modal-footer .ant-btn-primary');
    if ((await confirmDemo.count()) > 0 && (await confirmDemo.first().isVisible())) {
      await confirmDemo.first().click();
      await page.waitForTimeout(500);
    }

    // Ensure light theme
    for (let i = 0; i < 4; i++) {
      const label = await page.locator('.will-theme-button').getAttribute('aria-label').catch(() => '');
      if (label && label.includes('日间')) break;
      await page.locator('.will-theme-button').click();
      await page.waitForTimeout(200);
    }

    // Add realistic stress items through UI
    const today = new Date();
    const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const yest = new Date(today.getTime() - 86400000);
    const todayStr = fmt(today);
    const yestStr = fmt(yest);

    await addItemViaUI(page, {
      kind: '待办',
      title: '【逾期测试】提交分子生物学实验原始测序数据与质控报告',
      date: yestStr,
      time: '18:00',
    });
    await addItemViaUI(page, {
      kind: '待办',
      title: '生态学课程论文终稿提交（含实验数据附录、物种分布图与中英文摘要校对，学习通截止前上传 PDF）',
      date: todayStr,
      time: '23:59',
    });
    await addItemViaUI(page, {
      kind: '日程',
      title: '课题组周例会：单细胞转录组数据分析进展汇报',
      date: todayStr,
      time: '10:00',
    });
    await addItemViaUI(page, {
      kind: '日程',
      title: '生物楼 204 小组论文互评与排版统一',
      date: todayStr,
      time: '14:30',
    });
    await addItemViaUI(page, {
      kind: '日程',
      title: '学院研究生学术沙龙（东校园生科大楼讲学厅）',
      date: todayStr,
      time: '19:00',
    });
    await addItemViaUI(page, {
      kind: '待办',
      title: '阅读近三年分子生态学综述文献并整理读书笔记（无截止日期）',
    });
    log.push('Added 6 stress items via UI (overdue, long title, dense today, undated)');

    // 1. Stress Home
    await page.screenshot({ path: path.join(OUT_DIR, 'stress-01-home-1440.png') });
    await page.screenshot({ path: path.join(OUT_DIR, 'stress-01-home-full.png'), fullPage: true });

    // 2. Stress Calendar (dense day)
    await page.locator('button.will-nav-button[aria-label="日历"]').click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT_DIR, 'stress-02-calendar-dense-1440.png') });

    // 3. Project Detail -> Tasks tab & Board view (Scenario D)
    await page.locator('button.will-nav-button[aria-label="项目"]').click();
    await page.waitForTimeout(450);
    await page.locator('button:has-text("打开项目"), .will-project-card').first().click();
    await page.waitForTimeout(500);
    const tasksTab = page.locator('[role="tab"]:has-text("任务"), button:has-text("任务 (")').first();
    if ((await tasksTab.count()) > 0) {
      await tasksTab.click();
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(OUT_DIR, 'stress-03-project-tasks-list.png') });
      const boardBtn = page.locator('button:has-text("看板"), .ant-segmented-item:has-text("看板")').first();
      if ((await boardBtn.count()) > 0 && (await boardBtn.isVisible())) {
        await boardBtn.click();
        await page.waitForTimeout(500);
        await page.screenshot({ path: path.join(OUT_DIR, 'stress-04-project-tasks-board.png') });
        log.push('Opened Project Detail Tasks Board view');
      }
    }

    // 4. Scenario C: AI Workspace full flow (parse -> delete junk -> select project -> confirm)
    await page.locator('button.will-nav-button[aria-label="AI 工作区"]').click();
    await page.waitForTimeout(450);
    const textarea = page.locator('main textarea').first();
    await textarea.fill('同学们好，生态学课程论文下周五 23:59 前在学习通提交终稿；另外本周四 14:30 在生物楼 204 进行小组讨论。');
    await page.locator('main button:has-text("发送")').click();
    await page.waitForTimeout(800);
    // Delete first junk draft "同学们好"
    const deleteBtns = page.locator('button[aria-label*="删除"], .anticon-delete');
    if ((await deleteBtns.count()) > 0) {
      await deleteBtns.first().click();
      await page.waitForTimeout(350);
      log.push('Deleted junk draft "同学们好"');
    }
    await page.screenshot({ path: path.join(OUT_DIR, 'stress-05-ai-after-delete.png') });

    // Select batch target project
    const projSelect = page.locator('.ant-select:has-text("确认前选择目标项目")').first();
    if ((await projSelect.count()) > 0) {
      await projSelect.click();
      await page.waitForTimeout(250);
      await page.locator('.ant-select-item-option:has-text("课程与学习")').first().click();
      await page.waitForTimeout(300);
    }
    const confirmAdd = page.locator('button:has-text("确认添加")').first();
    if ((await confirmAdd.count()) > 0) {
      await confirmAdd.click();
      await page.waitForTimeout(600);
      log.push('Confirmed remaining AI drafts into 课程与学习');
    }
    await page.screenshot({ path: path.join(OUT_DIR, 'stress-06-ai-confirmed.png') });

    await browser.close();
    console.log('Stress test log:', log.join(' | '));
  } finally {
    killTree(proc.pid);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
