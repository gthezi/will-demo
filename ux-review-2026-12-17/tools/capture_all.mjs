import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';

const ROOT = 'c:/Users/WXJ/Desktop/WXJ/个人项目/Will';
const WT_ROOT = path.join(ROOT, 'will-worktrees');
const OUT_ROOT = path.join(ROOT, 'will-ux-review', 'screenshots');
const METRICS_FILE = path.join(ROOT, 'will-ux-review', 'capture-metrics.json');

fs.mkdirSync(OUT_ROOT, { recursive: true });

const BROWSER_CANDIDATES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
];
const executablePath = BROWSER_CANDIDATES.find((p) => fs.existsSync(p));
if (!executablePath) {
  throw new Error('No Edge or Chrome executable found.');
}

const VERSIONS = [
  { id: 'p1-win', dir: 'wt-p1-win', port: 5171, hasAIWorkspace: false, hasProjectDetail: false },
  { id: 'w1', dir: 'wt-w1', port: 5172, hasAIWorkspace: false, hasProjectDetail: true },
  { id: 'w2', dir: 'wt-w2', port: 5173, hasAIWorkspace: true, hasProjectDetail: true },
  { id: 'v1', dir: 'wt-v1', port: 5174, hasAIWorkspace: true, hasProjectDetail: true },
  { id: 'v2', dir: 'wt-v2', port: 5175, hasAIWorkspace: true, hasProjectDetail: true },
  { id: 'p1-colors', dir: 'wt-p1-colors', port: 5176, hasAIWorkspace: false, hasProjectDetail: false },
];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

function startStaticServer(baseDir, port) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let filePath = path.join(baseDir, urlPath === '/' ? 'index.html' : urlPath);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }
      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

async function waitForUrl(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

function startVite(appDir, port) {
  const child = spawn(
    'cmd.exe',
    ['/c', 'npx', 'vite', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: appDir, stdio: 'pipe', windowsHide: true }
  );
  return child;
}

function killTree(pid) {
  try {
    spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  } catch {}
}

async function collectDomMetrics(page) {
  return await page.evaluate(() => {
    const bodyStyle = getComputedStyle(document.body);
    const rootStyle = getComputedStyle(document.documentElement);
    const h1 = document.querySelector('h1');
    const h1Style = h1 ? getComputedStyle(h1) : null;
    const header = document.querySelector('.will-header');
    const headerButtons = header ? header.querySelectorAll('button').length : 0;
    const navButtons = document.querySelectorAll('.will-nav-button').length;
    const horizontalOverflow = document.documentElement.scrollWidth > window.innerWidth + 2;
    const cards = document.querySelectorAll('.ant-card, [class*="card"], [class*="panel"]').length;
    const fontSizes = new Set();
    document.querySelectorAll('h1,h2,h3,h4,p,span,button,a,td,li').forEach((el) => {
      const s = getComputedStyle(el).fontSize;
      if (s) fontSizes.add(s);
    });
    return {
      title: document.title,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      horizontalOverflow,
      bodyBg: bodyStyle.backgroundColor,
      bodyColor: bodyStyle.color,
      bodyFont: bodyStyle.fontFamily,
      bodyFontSize: bodyStyle.fontSize,
      h1Text: h1?.textContent?.trim() || '',
      h1FontSize: h1Style?.fontSize || '',
      headerButtons,
      navButtons,
      cardLikeCount: cards,
      distinctFontSizesCount: fontSizes.size,
      distinctFontSizes: Array.from(fontSizes).sort(),
      themeAttr: document.documentElement.getAttribute('data-theme') || rootStyle.colorScheme,
    };
  });
}

async function ensureLightTheme(page) {
  for (let i = 0; i < 4; i++) {
    const label = await page.locator('.will-theme-button').getAttribute('aria-label').catch(() => '');
    if (label && (label.includes('日间') || label.includes('浅色'))) break;
    await page.locator('.will-theme-button').click().catch(() => {});
    await page.waitForTimeout(250);
  }
}

async function ensureDarkTheme(page) {
  for (let i = 0; i < 4; i++) {
    const label = await page.locator('.will-theme-button').getAttribute('aria-label').catch(() => '');
    if (label && (label.includes('夜间') || label.includes('深色'))) break;
    await page.locator('.will-theme-button').click().catch(() => {});
    await page.waitForTimeout(250);
  }
}

async function clickNav(page, labels) {
  for (const label of labels) {
    const btn = page.locator(`button.will-nav-button[aria-label="${label}"]`);
    if ((await btn.count()) > 0) {
      await btn.first().click();
      await page.waitForTimeout(450);
      return true;
    }
  }
  return false;
}

const AI_TEST_NOTICE =
  '同学们好，生态学课程论文下周五 23:59 前在学习通提交终稿；另外本周四 14:30 在生物楼 204 进行小组讨论，请提前准备好文献综述大纲。';

async function captureLegacy(browser, metrics) {
  const legacyDir = path.join(OUT_ROOT, 'legacy');
  fs.mkdirSync(legacyDir, { recursive: true });

  // 1. main root & prototype
  const mainSrv = await startStaticServer(path.join(WT_ROOT, 'wt-main'), 5170);
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto('http://127.0.0.1:5170/', { waitUntil: 'networkidle' });
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(legacyDir, 'main-root-1440.png') });
    metrics.legacy = { mainRoot: await collectDomMetrics(page) };

    await page.goto('http://127.0.0.1:5170/prototype/', { waitUntil: 'networkidle' });
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(legacyDir, 'main-prototype-1440.png') });
    metrics.legacy.mainPrototype = await collectDomMetrics(page);
    await ctx.close();
  } finally {
    mainSrv.close();
  }

  // 2. V0.1 HTML prototype
  const v01Path = path.join(WT_ROOT, 'wt-p1-win', 'Will_PC_交互原型_V0_1.html');
  if (fs.existsSync(v01Path)) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto('file:///' + v01Path.replace(/\\/g, '/'), { waitUntil: 'networkidle' });
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(legacyDir, 'v0-1-prototype-1440.png') });
    metrics.legacy.v01 = await collectDomMetrics(page);
    await ctx.close();
  }
}

async function captureVersion(browser, ver, metrics) {
  const verDir = path.join(OUT_ROOT, ver.id);
  fs.mkdirSync(verDir, { recursive: true });
  const appDir = path.join(WT_ROOT, ver.dir, 'will-app');
  const url = `http://127.0.0.1:${ver.port}/`;
  console.log(`\n=== [${ver.id}] Starting Vite on ${url} ===`);
  const proc = startVite(appDir, ver.port);
  const errors = [];
  const versionMetrics = { id: ver.id, port: ver.port, errors, interactions: {} };

  try {
    await waitForUrl(url);
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'zh-CN',
    });
    const page = await ctx.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

    // 1. Fresh / initial state
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
    await ensureLightTheme(page);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(verDir, '01-initial-light-1440.png') });
    versionMetrics.initial = await collectDomMetrics(page);

    // 2. Load demo data if button exists and not already loaded (or click 示例 to ensure consistent demo data)
    const demoBtn = page.locator('button[aria-label="载入示例数据"]');
    if ((await demoBtn.count()) > 0) {
      await demoBtn.first().click();
      await page.waitForTimeout(500);
      // Confirm modal if AntD Modal pops up
      const confirmBtn = page.locator('.ant-modal-confirm-btns .ant-btn-primary, .ant-modal-footer .ant-btn-primary');
      if ((await confirmBtn.count()) > 0 && (await confirmBtn.first().isVisible())) {
        await confirmBtn.first().click();
        await page.waitForTimeout(600);
      }
    }

    // 3. Home Light 1440
    await clickNav(page, ['首页', '今天']);
    await ensureLightTheme(page);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(verDir, '02-home-light-1440.png') });
    await page.screenshot({ path: path.join(verDir, '02-home-light-1440-full.png'), fullPage: true });
    versionMetrics.homeLight1440 = await collectDomMetrics(page);

    // 4. Home Dark 1440
    await ensureDarkTheme(page);
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(verDir, '04-home-dark-1440.png') });
    versionMetrics.homeDark1440 = await collectDomMetrics(page);

    // Switch back to light for remaining views
    await ensureLightTheme(page);
    await page.waitForTimeout(350);

    // 5. Home Light 1366x768 & 1024x700 narrow check
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(verDir, '03-home-light-1366.png') });
    versionMetrics.homeLight1366 = await collectDomMetrics(page);

    await page.setViewportSize({ width: 1024, height: 700 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(verDir, '03b-home-light-1024.png') });
    versionMetrics.homeLight1024 = await collectDomMetrics(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(350);

    // 6. Calendar
    if (await clickNav(page, ['日历'])) {
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(verDir, '05-calendar-light-1440.png') });
      versionMetrics.calendar1440 = await collectDomMetrics(page);
    }

    // 7. Projects & Project Detail
    if (await clickNav(page, ['项目'])) {
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(verDir, '06-projects-light-1440.png') });
      versionMetrics.projects1440 = await collectDomMetrics(page);

      if (ver.hasProjectDetail) {
        // Click first project card or "查看项目"/"进入项目" button
        const detailBtn = page.locator('button:has-text("进入项目"), button:has-text("查看详情"), button:has-text("打开项目"), .project-card, .will-project-card').first();
        if ((await detailBtn.count()) > 0 && (await detailBtn.isVisible())) {
          await detailBtn.click().catch(() => {});
          await page.waitForTimeout(600);
          await page.screenshot({ path: path.join(verDir, '07-project-detail-1440.png') });
          versionMetrics.interactions.projectDetailOpened = true;
        }
      }
    }

    // 8. AI Workspace (W2/V1/V2)
    if (ver.hasAIWorkspace && (await clickNav(page, ['AI 工作区', 'AI 助手', 'AI']))) {
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(verDir, '09-ai-workspace-initial-1440.png') });
      const textarea = page.locator('main textarea').first();
      if ((await textarea.count()) > 0 && (await textarea.isVisible())) {
        await textarea.fill(AI_TEST_NOTICE);
        await page.waitForTimeout(200);
        const submitBtn = page.locator('main button[type="submit"], main button:has-text("解析"), main button:has-text("生成"), main button:has-text("发送")').first();
        if ((await submitBtn.count()) > 0) {
          await submitBtn.click().catch(() => {});
          await page.waitForTimeout(800);
          await page.screenshot({ path: path.join(verDir, '09b-ai-workspace-drafts-1440.png') });
          versionMetrics.interactions.aiWorkspaceDraftGenerated = true;
        }
      }
    }

    // 9. Settings
    if (await clickNav(page, ['设置'])) {
      await page.waitForTimeout(450);
      await page.screenshot({ path: path.join(verDir, '11-settings-1440.png') });
    }

    // 10. Back to Home -> Test Quick Add Manual Modal (Scenario B)
    await clickNav(page, ['首页', '今天']);
    await page.waitForTimeout(350);
    const quickAddBtn = page.locator('button.will-quick-add').first();
    if ((await quickAddBtn.count()) > 0) {
      await quickAddBtn.click();
      await page.waitForTimeout(350);
      const manualItem = page.locator('.ant-dropdown-menu-item:has-text("手动添加")').first();
      if ((await manualItem.count()) > 0 && (await manualItem.isVisible())) {
        await manualItem.click();
        await page.waitForTimeout(500);
        await page.screenshot({ path: path.join(verDir, '10-quick-add-manual-1440.png') });
        versionMetrics.interactions.manualAddOpened = true;
        // Close modal/drawer
        await page.keyboard.press('Escape');
        await page.waitForTimeout(350);
      }
    }

    // 11. AI Drawer (Scenario C)
    const aiBtn = page.locator('button.will-assistant-button').first();
    if ((await aiBtn.count()) > 0) {
      await aiBtn.click();
      await page.waitForTimeout(500);
      const drawerTextarea = page.locator('.ant-drawer textarea').first();
      if ((await drawerTextarea.count()) > 0 && (await drawerTextarea.isVisible())) {
        await drawerTextarea.fill(AI_TEST_NOTICE);
        await page.waitForTimeout(200);
        const genBtn = page.locator('.ant-drawer button:has-text("解析"), .ant-drawer button:has-text("生成"), .ant-drawer button:has-text("发送"), .ant-drawer button[type="submit"]').first();
        if ((await genBtn.count()) > 0) {
          await genBtn.click().catch(() => {});
          await page.waitForTimeout(800);
        }
      }
      await page.screenshot({ path: path.join(verDir, '08-ai-drawer-drafts-1440.png') });
      versionMetrics.interactions.aiDrawerTested = true;
    }

    await ctx.close();
    console.log(`=== [${ver.id}] Done (errors: ${errors.length}) ===`);
  } catch (err) {
    console.error(`=== [${ver.id}] FAILED: ${err.message} ===`);
    versionMetrics.fatalError = err.message;
  } finally {
    killTree(proc.pid);
  }
  metrics.versions[ver.id] = versionMetrics;
}

async function main() {
  const metrics = { capturedAt: new Date().toISOString(), versions: {} };
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--disable-gpu', '--no-sandbox'],
  });
  try {
    await captureLegacy(browser, metrics);
    for (const ver of VERSIONS) {
      await captureVersion(browser, ver, metrics);
    }
  } finally {
    await browser.close();
  }
  fs.writeFileSync(METRICS_FILE, JSON.stringify(metrics, null, 2), 'utf-8');
  console.log('\nAll captures complete. Metrics saved to:', METRICS_FILE);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
