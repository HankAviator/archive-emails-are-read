const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync('src/Archive.js', 'utf8');

test('the browser installer and README show the same version', () => {
  const version = source.match(/^\/\/ Version (\d+\.\d+\.\d+)\r?\n/);
  assert.ok(version, 'Expected a version on the first line of Archive.js');
  assert.ok(fs.readFileSync('README.md', 'utf8').includes(`**Version ${version[1]}**`));
});

function fixture() {
  const state = new Map();
  const writes = [];
  const triggers = new Set();
  const users = {
    getProfile: () => ({ historyId: '100' }),
    History: { list: () => ({ historyId: '100' }) },
    Messages: {
      modify: (change, me, id) => writes.push([id, ...change.removeLabelIds]),
      batchModify: change => writes.push([...change.ids, ...change.removeLabelIds])
    }
  };
  const context = {
    Gmail: { Users: users },
    PropertiesService: { getUserProperties: () => ({
      getProperty: key => state.get(key), setProperty: (key, value) => state.set(key, value)
    }) },
    LockService: { getUserLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ScriptApp: {
      getProjectTriggers: () => [...triggers],
      newTrigger: name => ({ timeBased() { return this }, everyMinutes() { return this },
        create: () => triggers.add({ getHandlerFunction: () => name }) }),
      deleteTrigger: trigger => triggers.delete(trigger)
    }
  };
  vm.runInNewContext(source, context);
  context.install();
  return { ...context, state, writes, users, triggers };
}

const removal = (id, label = 'INBOX') => ({ message: { id }, labelIds: [label] });

test('install preserves progress and idle checks need only history', () => {
  const f = fixture();
  f.state.set('historyId', '101');
  f.install();
  assert.equal(f.triggers.size, 1);
  f.users.History.list = (_, options) => {
    assert.equal(options.startHistoryId, '101');
    return { historyId: '102', history: [{ labelsRemoved: [removal('a', 'UNREAD')] }] };
  };
  f.markArchivedRead();
  assert.equal(f.state.get('historyId'), '102');
  assert.deepEqual(f.writes, []);
});

test('intersects both paginated results, skips old mail and retries failed writes', () => {
  const f = fixture();
  f.users.History.list = (_, { pageToken }) => ({
    historyId: '200', nextPageToken: pageToken ? undefined : 'more',
    history: [{ labelsRemoved: [removal(pageToken ? 'a' : 'undo'), removal('b')] }]
  });
  f.users.Messages.list = (_, { q, pageToken }) => {
    assert.equal(q, 'is:unread -in:inbox -in:snoozed -in:drafts');
    return pageToken ? { messages: [{ id: 'a' }] }
      : { messages: [{ id: 'old' }, { id: 'b' }], nextPageToken: 'more' };
  };
  const modify = f.users.Messages.modify;
  f.users.Messages.modify = () => { throw Error('quota') };
  assert.throws(f.markArchivedRead, /quota/);
  assert.equal(f.state.get('historyId'), '100');
  f.users.Messages.modify = modify;
  f.markArchivedRead();
  assert.deepEqual(f.writes, [['b', 'UNREAD'], ['a', 'UNREAD']]);
  assert.equal(f.state.get('historyId'), '200');
});

test('bulk archives split at the API limit and use one modify for the remainder', () => {
  const f = fixture();
  const messages = Array.from({ length: 1001 }, (_, i) => ({ id: String(i) }));
  f.users.History.list = () => ({
    historyId: '300', history: [{ labelsRemoved: messages.map(m => removal(m.id)) }]
  });
  f.users.Messages.list = (_, { pageToken = '0' }) => ({
    messages: messages.slice(+pageToken, +pageToken + 500),
    nextPageToken: +pageToken < 1000 ? String(+pageToken + 500) : undefined
  });
  f.markArchivedRead();
  assert.equal(f.writes[0].length, 1001);
  assert.deepEqual(f.writes[1], ['1000', 'UNREAD']);
});
