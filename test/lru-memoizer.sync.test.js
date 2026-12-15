var memoizer = require('./..');
var assert = require('chai').assert;

describe('lru-memoizer sync', function () {
  var loadTimes = 0, memoized;

  beforeEach(function () {
    loadTimes = 0;

    memoized = memoizer.sync({
      load: function (a, b) {
        loadTimes++;
        if (a === 0) {
          throw new Error('a cant be 0');
        }
        return a + b;
      },
      hash: function (a, b) {
        return a + '-' + b;
      },
      max: 10
    });
  });

  it('should cache the result of an async function', function () {
    var result = memoized(1, 2);
    assert.equal(result, 3);
    assert.equal(loadTimes, 1);

    var result2 = memoized(1,2);
    assert.equal(result2, 3);
    assert.equal(loadTimes, 1);
  });

  it('shuld use the hash function for keys', function () {
    memoized(1, 2);
    memoized(2, 3);
    assert.includeMembers(memoized.keys(), ['1-2', '2-3']);
  });

  it('should not cache errored funcs', function () {
    try {
      memoized(0, 2);
    } catch(err) {}
    assert.notInclude(memoized.keys(), ['0-2']);
  });

  it('should evict rejected promises from the cache', async function () {
    var calls = 0;
    var asyncMemoized = memoizer.sync({
      load: async function (a) {
        calls++;
        if (calls === 1) {
          throw new Error('transient failure');
        }
        return a * 2;
      },
      hash: function (a) {
        return String(a);
      },
      max: 10
    });

    var failed = false;
    try {
      await asyncMemoized(5);
    } catch (err) {
      failed = err.message === 'transient failure';
    }
    assert.isTrue(failed);
    assert.notInclude(asyncMemoized.keys(), '5');

    var result = await asyncMemoized(5);
    assert.equal(result, 10);
    assert.equal(calls, 2);
  });

  it('should not evict a newer cache entry when an older promise rejects', async function () {
    var rejectFirst;
    var calls = 0;
    var asyncMemoized = memoizer.sync({
      load: function (a) {
        calls++;
        if (calls === 1) {
          return new Promise(function (_, reject) {
            rejectFirst = reject;
          });
        }
        return Promise.resolve(a * 3);
      },
      hash: function (a) {
        return String(a);
      },
      max: 10
    });

    var first = asyncMemoized(7);
    asyncMemoized.del(7);
    var second = asyncMemoized(7);
    assert.equal(await second, 21);

    rejectFirst(new Error('stale failure'));
    try {
      await first;
    } catch (err) {}

    // Give rejection cleanup handler a tick to run
    await Promise.resolve();
    assert.include(asyncMemoized.keys(), '7');
    assert.equal(await asyncMemoized(7), 21);
    assert.equal(calls, 2);
  });
});