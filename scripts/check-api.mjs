/** 离线重新生成 SDK，比较文件集合和内容，避免改写待核对的代码。 */
import { createClient } from '@hey-api/openapi-ts';
import { deepStrictEqual, strictEqual } from 'node:assert';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const snapshot = './api/learning.openapi.json';
const generated = './src/api/generated';
const read = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const files = (root) =>
    readdirSync(root, { recursive: true })
        .filter((path) => path.endsWith('.ts'))
        .sort();

if (process.argv[2]) {
    deepStrictEqual(JSON.parse(read(snapshot)), JSON.parse(read(process.argv[2])), '前后端 OpenAPI 不一致');
}

const output = mkdtempSync(join(tmpdir(), 'learning-sdk-'));

try {
    await createClient({ input: snapshot, output });
    deepStrictEqual(files(output), files(generated), '生成文件集合不一致');
    for (const file of files(output)) {
        strictEqual(read(join(generated, file)), read(join(output, file)), `SDK 需要重新生成：${file}`);
    }
    console.log(`SDK 与本地契约一致，共 ${files(output).length} 个文件`);
} finally {
    rmSync(output, { recursive: true, force: true });
}
