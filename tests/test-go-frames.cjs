'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {once} = require('node:events');
const Core = require('../desktop/core.cjs');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'touchline-frames-'));

async function check(raw, limit) {
  if (raw === undefined) delete process.env.TOUCHLINE_MAX_REQUEST_BYTES;
  else process.env.TOUCHLINE_MAX_REQUEST_BYTES = raw;
  const core = new Core(dir);
  try {
    const args = {search: '구단'};
    const base = Buffer.byteLength(JSON.stringify({id:1, type:'query', name:'catalog', args, revision:0}));
    args.search += 'x'.repeat(limit - base);
    const reply = await core.request('query', 'catalog', args);
    assert.ifError(reply.error);
    assert.ok(reply.data.length > 0 && reply.data[0].club);
    const child = core.child;
    assert.throws(() => core.request('query', 'catalog', {search: args.search + 'x'}), /요청 크기 초과/);
    assert.equal(core.pending.size, 0);
    assert.deepEqual((await core.request('query', 'overview')).data, {empty:true});
    assert.equal(core.child, child, 'failed request restarted the engine');
  } finally {
    if (core.child) {
      const closed = once(core.child, 'close');
      core.close();
      await closed;
    }
  }
}

(async () => {
  await check(undefined, 1 << 20);
  await check('1024', 1024);
  await check('2097152', 2 << 20);
  for (const raw of ['1023', '1e5', '16777217']) {
    process.env.TOUCHLINE_MAX_REQUEST_BYTES = raw;
    const core = new Core(dir);
    assert.throws(() => core.request('query', 'catalog'), /TOUCHLINE_MAX_REQUEST_BYTES/);
    assert.ok(!core.child);
  }
  console.log('PASS request limits, UTF-8 byte count, catalog and session reuse');
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
}).finally(() => fs.rmdirSync(dir));
