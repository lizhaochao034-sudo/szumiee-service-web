"""在一次性 PostgreSQL 中准备首页样本并协调浏览器验证。"""

from contextlib import ExitStack
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile

ROOT = Path.cwd()
sys.path.insert(0, str(ROOT))
from check_pilot import API, NODE, PG, TOOLS, WEB, PasswordHasher, launch, local_port, psycopg


NAMES = {
    'sample-a': '林知夏',
    'sample-b': '陈星宇',
    'sample-tutor': '周雨晴',
    'sample-dual': '许明远',
}


def seedHome(connection, password, members):
    """加载原试点表和课程，替换选课、账号及进度数据。"""
    connection.execute((ROOT / 'sample.sql').read_text(encoding='utf-8'))
    # 临时数据库含多个账号外键表，重置合成账号时一并清理其关联样本。
    connection.execute('TRUNCATE TABLE zg.account, zg.enrollment, zg.current_tutors, '
                       'zg.task_progress, zg.chapter_revision CASCADE')
    password_hash = PasswordHasher().hash(password)
    with connection.cursor() as cursor:
        cursor.executemany(
            'insert into zg.account (account_id, name, username, password_hash, roles) '
            'values (%s, %s, %s, %s, %s)',
            [(actor, name, actor, password_hash, ['student']) for actor, name in NAMES.items()],
        )
        cursor.executemany(
            "insert into zg.enrollment (account_id, course_id) values (%s, 'course-a')",
            [(actor,) for actor in members],
        )
        cursor.executemany(
            'insert into zg.pilot_management_member (account_id) values (%s)',
            [(actor,) for actor in members],
        )
    connection.execute(
        "insert into zg.task_progress values ('sample-a', 'course-a', 'intro', 'build', true, now())"
    )


def seedVisualHome(connection):
    """扩充一次性库的学生样本，只复现四门课和十四章的页面密度。"""
    courses = [
        ('visual-circuit', '电路设计与焊接'),
        ('visual-mcu', '单片机基础'),
        ('visual-board', '嵌入式入门'),
    ]
    chapters = [(f'visual-{number:02d}', f'第 {number} 章 练习样例', number) for number in range(4, 15)]
    with connection.cursor() as cursor:
        cursor.executemany('insert into zg.course values (%s, %s, %s, null)',
                           [(course_id, title, '初阶') for course_id, title in courses])
        cursor.executemany("insert into zg.enrollment (account_id, course_id) values ('sample-a', %s)",
                           [(course_id,) for course_id, _ in courses])
        cursor.executemany("insert into zg.chapter values ('course-a', %s, %s, %s, null)", chapters)
        cursor.executemany("insert into zg.task values ('course-a', %s, 'exercise', '合成任务', '', 'required', 1)",
                           [(chapter_id,) for chapter_id, _, _ in chapters])


def applyCase(connection, case):
    """提交样本的当前职责与分配，保留兼任账号已有会话。"""
    actor = case['actor']
    if actor is None:
        return

    roles = case['menu_scopes']
    connection.execute('update zg.account set roles = %s where account_id = %s', (roles, actor))
    connection.execute('delete from zg.current_tutors where tutor_account_id = %s', (actor,))
    with connection.cursor() as cursor:
        cursor.executemany(
            "insert into zg.current_tutors values (%s, 'course-a', %s)",
            [(member, actor) for member in case['assigned']],
        )


def run():
    """使用当前入口和现成的 /servicesys 生产构建执行六个样本。"""
    fixture = json.loads((ROOT.parent / '项目记录/首页职责隔离样本.json').read_text(encoding='utf-8'))
    selected_cases = {value.strip() for value in os.environ.get('HOME_CASES', '').split(',') if value.strip()}
    if 'signed-out' in selected_cases:
        selected_cases.add('after-ta')
    if 'after-ta' in selected_cases:
        selected_cases.add('dual')
    cases = [case for case in fixture['cases'] if not selected_cases or case['case'] in selected_cases]
    if selected_cases and len(cases) != len(selected_cases):
        raise ValueError('HOME_CASES 包含未知样本')
    visual = os.environ.get('HOME_VISUAL') == '1'
    if visual and selected_cases != {'student'}:
        raise ValueError('HOME_VISUAL=1 仅可与 HOME_CASES=student 一起运行')
    for name in ('.env', '.env.local', '.env.production', '.env.production.local'):
        if (WEB / name).exists():
            raise RuntimeError(f'Next 会自动读取 {name}，请使用没有该文件的任务树')

    if not (WEB / '.next/BUILD_ID').is_file():
        raise RuntimeError('缺少 /servicesys 的 Next 生产构建')

    env_keys = ('SystemRoot', 'PATH', 'TEMP', 'TMP', 'PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA')
    env = {key: os.environ[key] for key in env_keys if key in os.environ}
    with ExitStack() as stack:
        folder = Path(stack.enter_context(tempfile.TemporaryDirectory(dir=TOOLS, prefix='home-')))
        cluster = folder / 'data'
        pg_port, api_port, web_port = local_port(), local_port(), local_port()
        secret, password = secrets.token_hex(24), secrets.token_hex(18)
        bootstrap = folder / 'bootstrap'
        bootstrap.write_text(secret, encoding='ascii')
        subprocess.run(
            [PG / 'initdb.exe', '-D', cluster, '-U', 'pilot', '-A', 'scram-sha-256',
             '--pwfile', bootstrap, '-E', 'UTF8', '--locale=C'],
            check=True, env=env, stdout=subprocess.DEVNULL,
        )
        bootstrap.unlink()
        control = [PG / 'pg_ctl.exe', '-D', cluster, '-w']
        subprocess.run(
            [*control, 'start', '-l', folder / 'pg.log', '-o', f'-h 127.0.0.1 -p {pg_port}'],
            check=True, env=env,
        )
        stack.callback(subprocess.run, [*control, 'stop', '-m', 'fast'], check=True, env=env)
        params = dict(host='127.0.0.1', port=pg_port, dbname='postgres', user='pilot', password=secret)
        with psycopg.connect(**params) as connection:
            seedHome(connection, password, fixture['members'])
            if visual:
                seedVisualHome(connection)

        origin = f'http://127.0.0.1:{web_port}'
        api_env = dict(env, PYTHONUTF8='1', PYTHONPATH=str(API), PYTHONDONTWRITEBYTECODE='1',
                       COOKIE_PATH='/servicesys/api', AUTH_ORIGINS=origin, AUTH_MODE='account',
                       BUSINESS_SCHEMA='zg', COOKIE_SECURE='false', JWT_SECRET=secrets.token_hex(32),
                       DATABASE_URL=f'postgresql+psycopg://pilot:{secret}@127.0.0.1:{pg_port}/postgres')
        launch(stack, [TOOLS / 'venv/Scripts/python.exe', '-m', 'uvicorn', '--app-dir', str(ROOT),
                       '--factory', 'check_storage:home_app',
                       '--host', '127.0.0.1', '--port', str(api_port), '--no-access-log'],
               folder, api_env, api_port)
        web_env = dict(env, SERVICE_API_URL=f'http://127.0.0.1:{api_port}', NEXT_BASE_PATH='/servicesys',
                       NEXT_TELEMETRY_DISABLED='1')
        launch(stack, [NODE, 'node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', str(web_port)],
               WEB, web_env, web_port)

        browser_env = dict(env, PILOT_ORIGIN=origin, SAMPLE_PASSWORD=password)
        if os.environ.get('SCREENSHOT_DIR'):
            browser_env['SCREENSHOT_DIR'] = os.environ['SCREENSHOT_DIR']
        with subprocess.Popen(
            [NODE, Path(__file__).with_suffix('.mjs').resolve()],
            cwd=ROOT, env=browser_env,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding='utf-8',
        ) as browser:
            try:
                for case in cases:
                    with psycopg.connect(**params) as connection:
                        applyCase(connection, case)

                    browser.stdin.write(json.dumps(dict(case, names=NAMES, visual=visual)) + '\n')
                    browser.stdin.flush()
                    if browser.stdout.readline().strip() != case['case']:
                        raise RuntimeError(f"首页样本 {case['case']} 未通过，详见浏览器报错")
                    print(f"首页样本 {case['case']} 通过", flush=True)

                browser.stdin.close()
                if browser.wait(timeout=15) != 0:
                    raise RuntimeError('浏览器检查失败')
            finally:
                if browser.poll() is None:
                    browser.kill()


if __name__ == '__main__':
    run()
