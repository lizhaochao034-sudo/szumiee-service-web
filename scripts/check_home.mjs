/** 通过真实登录、菜单操作和旧名单刷新验证首页职责隔离。 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const origin = new URL(process.env.PILOT_ORIGIN);
assert.equal(origin.hostname, '127.0.0.1');
assert.equal(origin.protocol, 'http:');
const root = origin.origin + '/servicesys';
const { chromium } = createRequire('D:/dsh-workspace/browser-tools/package.json')('playwright');
const browser = await chromium.launch({ channel: 'msedge', args: ['--disable-background-networking'] });
const input = createInterface({ input: process.stdin });
const menus = [
    { scope: 'ta', group: '助教', title: '我负责的学员', status: 'taRoster', members: 'taMembers' },
    { scope: 'department_head', group: '管理', title: '学生情况', status: 'headRoster', members: 'headMembers' },
];
const rosterPath = (scope) => `/api/v1/me/learning-progress/staff/${scope}/roster`;
const button = (page, name) => page.getByRole('button', { name, exact: true });
const link = (page, name) => page.getByRole('link', { name, exact: true });
const heading = (page, title) => page.locator('h1').filter({ hasText: new RegExp(`^${title}$`) });
// 回归截图可写入独立目录，避免覆盖既有验收证据。
const screenshotDir = resolve(process.env.SCREENSHOT_DIR ?? '.');
mkdirSync(screenshotDir, { recursive: true });
const shot = (page, label) => page.screenshot({ path: join(screenshotDir, `${label}.png`) });

/** 记录双视口的结构、盒尺寸与计算样式，供与原型独立对照。 */
async function measure(page, selectors) {
    return page.evaluate(
        (queries) =>
            Object.fromEntries(
                Object.entries(queries).map(([key, selector]) => {
                    const element = document.querySelector(selector);
                    if (!element) return [key, null];
                    const { x, y, width, height } = element.getBoundingClientRect();
                    const box = Object.fromEntries(
                        Object.entries({ x, y, width, height }).map(([name, value]) => [
                            name,
                            Math.round(value * 100) / 100,
                        ])
                    );
                    const { color, fontSize, backgroundColor, borderColor, gridTemplateColumns } =
                        getComputedStyle(element);
                    return [key, { ...box, color, fontSize, backgroundColor, borderColor, gridTemplateColumns }];
                })
            ),
        selectors
    );
}

/** 在名单已经回读后保存几何、表头与双视口截图，保持原样本权限断言。 */
async function captureRoster(page, scope) {
    const tutor = scope === 'ta';
    const table = tutor ? 'table[aria-label="我负责的学员"]' : 'table[aria-label="阶段课程矩阵"]';
    const label = tutor ? '助教名单' : '管理名单';
    const sizes = { desktop: { width: 1440, height: 900 }, narrow: { width: 393, height: 851 } };
    const selectors = {
        main: 'main',
        heading: tutor ? 'main h1' : '#management-students-title',
        table,
        headerCell: `${table} th`,
    };
    const headers = await page.locator(`${table} thead th`).allTextContents();
    if (tutor) assert.deepEqual(headers, ['姓名', '目前阶段', '在学课程', '当前章节', '最后更新时间', '状态']);
    else assert.equal(headers[0], '姓名');
    const desktop = await measure(page, selectors);
    const near = (actual, expected) => assert.ok(Math.abs(actual - expected) <= 2, `${actual} ≈ ${expected}`);
    near(desktop.heading.y, tutor ? 88 : 70.5);
    near(desktop.heading.height, tutor ? 21 : 25);
    if (tutor) {
        near(desktop.table.y, 165);
        near(desktop.headerCell.height, 36.5);
    } else {
        near(desktop.headerCell.width, 132);
    }
    await shot(page, label);
    await page.setViewportSize(sizes.narrow);
    assert.ok(await page.locator('main').evaluate((node) => node.scrollWidth <= node.clientWidth));
    const narrow = await measure(page, selectors);
    await shot(page, `${label}-窄屏`);
    writeFileSync(
        join(screenshotDir, `${label}几何.json`),
        JSON.stringify({ headers, desktop, narrow }, null, 2),
        'utf8'
    );
    await page.setViewportSize(sizes.desktop);
}

async function clickForResponse(page, control, method, path) {
    const [response] = await Promise.all([
        page.waitForResponse((reply) => reply.url() === root + path && reply.request().method() === method),
        control.click(),
    ]);
    return response;
}

async function login(page, actor) {
    await page.goto(root + '/login');
    await page.waitForLoadState('networkidle');
    await page.locator('#username').fill(actor);
    await page.locator('#password').fill(process.env.SAMPLE_PASSWORD);
    const response = await clickForResponse(page, button(page, '登录'), 'POST', '/api/auth/login');
    const requestBody = response.request().postData();
    let requestFields = '非 JSON';
    try {
        requestFields = Object.keys(JSON.parse(requestBody ?? ''))
            .sort()
            .join(',');
    } catch {}
    assert.equal(
        response.status(),
        200,
        `登录请求字段=${requestFields}，HTTP ${response.status()}：${await response.text()}`
    );
    assert.equal((await response.json()).id, actor);
}

async function checkRosterResponse(response, sample, menu) {
    assert.equal(response.status(), sample.expected[menu.status], menu.scope);
    if (response.status() === 200) {
        const { items } = await response.json();
        const expected = sample.expected[menu.members].map((id) => ({ id, name: sample.names[id] }));
        assert.deepEqual(
            [...items].sort((a, b) => a.id.localeCompare(b.id)),
            expected.sort((a, b) => a.id.localeCompare(b.id))
        );
    }
}

async function openRoster(page, sample, menu) {
    const tutor = menu.scope === 'ta';
    const path = tutor ? '/ta/students' : '/mgmt/students';
    const endpoint = `/api/v1${path}${tutor ? '' : '/matrix'}`;
    const [response] = await Promise.all([
        page.waitForResponse((reply) => reply.url().split('?')[0] === root + endpoint),
        link(page, menu.title).click(),
    ]);
    await page.waitForURL(root + path);
    assert.equal(response.status(), 200);
    const data = await response.json();
    const members = sample.expected[menu.members];
    const ids = tutor ? data.items.map((item) => item.id) : data.students.map((item) => item.studentId);
    assert.deepEqual(ids.sort(), [...members].sort());
    await page.getByRole('heading', { name: menu.title, exact: true }).waitFor();
    assert.equal(await link(page, menu.title).getAttribute('aria-current'), 'page');
    for (const name of members.length ? members.map((id) => sample.names[id]) : ['暂无学员']) {
        await page.getByText(name, { exact: true }).waitFor();
    }
    for (const [id, name] of Object.entries(sample.names)) {
        if (id !== sample.actor && !members.includes(id)) {
            assert.equal(await page.getByText(name, { exact: true }).count(), 0, name);
        }
    }
}

async function checkNavigation(page, groups) {
    const entries = await page.locator('#sidebar nav > :is(a, button, h2)').allTextContents();
    assert.deepEqual(entries, [
        '首页',
        '消息',
        '论坛',
        '待办',
        '我的',
        '我的规划',
        '学习进度',
        '我的等级',
        '我的成就',
        ...(groups.includes('助教') ? ['助教', '需要关注', '我负责的学员', '大作业审核', '大作业汇报'] : []),
        ...(groups.includes('管理') ? ['管理', '学生情况', '汇报发布', '等级认定'] : []),
        '新建对话',
        '历史聊天记录',
    ]);
}

async function checkHome(page, sample) {
    const { expected } = sample;
    await page.waitForURL(root + expected.home);
    const me = await page.request.get(root + '/api/auth/me');
    assert.equal(me.status(), expected.self ? 200 : 401);
    if (expected.self) {
        const identity = await me.json();
        assert.equal(identity.id, sample.actor);
        assert.equal(identity.name, sample.names[sample.actor]);
        assert.deepEqual([...identity.menu_scopes].sort(), [...sample.menu_scopes].sort());
        await heading(page, '首页').waitFor();
        await link(page, '学习进度').waitFor();
        await checkNavigation(page, expected.groups);
        await button(page, '更新我的进度').or(link(page, '更新我的进度')).waitFor();
    } else {
        await button(page, '登录').waitFor();
        assert.equal(await link(page, '学习进度').count(), 0);
        assert.equal(await button(page, '更新我的进度').or(link(page, '更新我的进度')).count(), 0);
    }

    for (const menu of menus) {
        const title = page.locator(`[data-scope="${menu.scope}"]`);
        if (expected.groups.includes(menu.group)) {
            await title.waitFor();
            await link(page, menu.title).waitFor();
        } else {
            assert.equal(await title.count(), 0);
            assert.equal(await link(page, menu.title).count(), 0);
        }
        await checkRosterResponse(await page.request.get(root + rosterPath(menu.scope)), sample, menu);
    }
    const groups = await page
        .locator('[data-scope="ta"], [data-scope="department_head"]')
        .evaluateAll((titles) => titles.map((title) => title.dataset.scope));
    assert.deepEqual(
        groups,
        menus.filter((menu) => expected.groups.includes(menu.group)).map((menu) => menu.scope)
    );
}

const pageErrors = [];
let page;
try {
    for await (const line of input) {
        const sample = JSON.parse(line);
        const [ta, head] = menus;
        if (sample.case === 'after-ta') {
            const response = await clickForResponse(page, button(page, '刷新名单'), 'GET', '/api/v1/ta/students');
            assert.equal(response.status(), 403);
            await page.waitForURL(root + '/today');
            await page.locator('[data-scope="ta"]').waitFor({ state: 'detached' });
            await page.locator('[data-scope="department_head"]').waitFor();
            assert.equal(await page.getByText(sample.names['sample-b'], { exact: true }).count(), 0);
            await checkNavigation(page, sample.expected.groups);
            await shot(page, '撤职回读');
        }
        if (sample.case === 'signed-out') {
            const response = await clickForResponse(page, button(page, '退出登录'), 'POST', '/api/auth/logout');
            assert.ok(response.ok());
        } else if (sample.case !== 'after-ta') {
            await page?.context().close();
            const context = await browser.newContext({
                viewport: { width: 1440, height: 900 },
                serviceWorkers: 'block',
            });
            await context.route('**/*', (route) =>
                new URL(route.request().url()).origin === origin.origin ? route.continue() : route.abort()
            );
            page = await context.newPage();
            page.on('pageerror', (error) => pageErrors.push(error.message));
            page.setDefaultTimeout(8000);
            await login(page, sample.actor);
        }

        await checkHome(page, sample);
        const captures = {};
        let expectedProgress = '50';
        if (sample.actor) {
            const exit = await button(page, '退出登录').boundingBox();
            assert.ok(exit.y + exit.height <= page.viewportSize().height);
            const progress = await page.request.get(root + '/api/v1/me/learning-progress');
            assert.equal(progress.status(), 200);
            const { levels } = await progress.json();
            const courses = levels.flatMap((level) => level.courses);
            if (sample.case === 'student') {
                assert.equal(courses.length, sample.visual ? 4 : 1);
                const [course] = courses;
                assert.equal(course.name, 'C 语言程序设计');
                assert.equal(course.chapters.length, sample.visual ? 14 : 3);
                if (sample.visual)
                    expectedProgress = String(levels.find((level) => level.courses.includes(course)).progressPercent);
                assert.ok(course.progressPercent > 0 && course.progressPercent < 100);
                assert.ok(course.chapters[0].completedRequiredTasks > 0);
                assert.equal(course.chapters[1].completedRequiredTasks, 0);
                assert.equal(course.chapters[1].completed, false);
                await page.getByText(course.name, { exact: true }).first().waitFor();
            } else {
                assert.deepEqual(courses, []);
                await page
                    .getByText(/暂未分配课程|暂无课程|暂无.*学习|暂无.*选课/)
                    .first()
                    .waitFor();
            }
        }
        await shot(page, sample.case);
        if (sample.case === 'student') {
            const bar = page.getByRole('progressbar', { name: '初阶进度' });
            assert.equal(await bar.getAttribute('value'), expectedProgress);
            const hero = await heading(page, '首页')
                .locator('..')
                .locator('xpath=following-sibling::section[1]')
                .boundingBox();
            assert.ok(Math.abs(hero.y - 112) < 2 && Math.abs(hero.height - 132) < 2);
            const homeSelectors = { main: 'main', heading: 'main h1', hero: 'main [class*="hero"]' };
            if (sample.visual) captures.homeDesktop = await measure(page, homeSelectors);
            await button(page, '◐ 深色').click();
            await button(page, '◐ 浅色').click();
            await button(page, '⇔ 标准').click();
            await button(page, '⇔ 宽屏').click();
            await page.setViewportSize({ width: 393, height: 851 });
            assert.ok(await page.locator('main').evaluate((node) => node.scrollWidth <= node.clientWidth));
            if (sample.visual) captures.homeNarrow = await measure(page, homeSelectors);
            await shot(page, '窄屏');
        }
        if (sample.actor) {
            await page.setViewportSize({ width: 393, height: 851 });
            await button(page, '菜单').click();
            await link(page, '学习进度').waitFor();
            await checkNavigation(page, sample.expected.groups);
            await button(page, '关闭').click();
            await page.setViewportSize({ width: 1440, height: 900 });
        }
        if (sample.actor) {
            await button(page, '更新我的进度').or(link(page, '更新我的进度')).click();
            await page.waitForURL((url) => url.pathname === '/servicesys/learning');
            if (sample.case === 'student') {
                const chapter = page.getByRole('checkbox', { name: /整章 第二章/ });
                assert.equal(await chapter.isChecked(), false);
                assert.equal(await link(page, '学习进度').getAttribute('aria-current'), 'page');
                assert.equal(await page.locator('main').count(), 1);
                await button(page, '◐ 深色').click();
                await page.locator('main [data-dark="true"]').waitFor();
                await button(page, '◐ 浅色').click();
                await page.locator('main [data-dark="false"]').waitFor();
                await shot(page, '学习进度-桌面');
                const grid = 'main [aria-label="本人学习进度"] [class*="columns"]';
                const learningSelectors = {
                    main: 'main',
                    heading: 'main h1',
                    columns: grid,
                    courseHeader: `${grid} > section:last-child > h2`,
                    firstChapter: `${grid} [class*="row"]`,
                };
                const layout = await measure(page, learningSelectors);
                writeFileSync(join(screenshotDir, '学习页几何.json'), JSON.stringify(layout, null, 2), 'utf8');
                assert.equal(layout.heading.height, 25);
                assert.equal(layout.heading.y, 70.5);
                assert.equal(layout.columns.x, 300);
                assert.equal(layout.columns.y, 112);
                assert.equal(layout.columns.width, 1068);
                await page.setViewportSize({ width: 393, height: 851 });
                assert.ok(await page.locator('main').evaluate((node) => node.scrollWidth <= node.clientWidth));
                if (sample.visual) {
                    assert.equal(await page.getByRole('checkbox', { name: /^整章 / }).count(), 14);
                    captures.learningDesktop = layout;
                    captures.learningNarrow = await measure(page, learningSelectors);
                    writeFileSync(join(screenshotDir, '可比样本几何.json'), JSON.stringify(captures, null, 2), 'utf8');
                }
                await shot(page, '学习进度-窄屏');
                await page.setViewportSize({ width: 1440, height: 900 });
                assert.ok(await chapter.isDisabled(), '申请锁定来源缺失时应阻止修改必做任务');
            }
            await link(page, '首页').click();
            await heading(page, '首页').waitFor();
            if (sample.case === 'student') {
                assert.equal(await page.getByRole('progressbar').getAttribute('value'), expectedProgress);
            }
        }
        for (const menu of [head, ta]) {
            if (sample.expected[menu.status] !== 200) continue;
            await openRoster(page, sample, menu);
            if (sample.case === 'dual') await captureRoster(page, menu.scope);
            if (sample.case === 'ta-empty') await shot(page, '待分配名单');
            if (!(sample.case === 'dual' && menu === ta)) {
                await link(page, '首页').click();
                await heading(page, '首页').waitFor();
            }
        }
        assert.deepEqual(pageErrors, []);
        process.stdout.write(sample.case + '\n');
    }
} finally {
    input.close();
    await browser.close();
}
