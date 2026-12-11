/**
 * Isolated Web Worker for executing JavaScript Coding Lab solutions in-browser.
 * Runs with no DOM, no window, no cookies, and no network access.
 */

function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;

  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }

  if (typeof a === 'object') {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    for (const k of keysA) {
      if (!Object.prototype.hasOwnProperty.call(b, k) || !deepEqual(a[k], b[k])) {
        return false;
      }
    }
    return true;
  }

  return false;
}

self.onmessage = (event) => {
  const { code, functionName, tests } = event.data || {};
  const logs = [];

  const sandboxConsole = {
    log: (...args) => {
      if (logs.length < 25) {
        logs.push(args.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).join(' '));
      }
    },
  };

  let fn;
  try {
    const factory = new Function(
      'console',
      `"use strict";\n${code}\nreturn (typeof ${functionName} === 'function') ? ${functionName} : null;`
    );
    fn = factory(sandboxConsole);
  } catch (err) {
    self.postMessage({ ok: false, error: `Syntax / Compile Error: ${err.message}` });
    return;
  }

  if (typeof fn !== 'function') {
    self.postMessage({
      ok: false,
      error: `Function "${functionName}" was not found. Keep the starter function name unchanged.`,
    });
    return;
  }

  const results = [];
  for (let i = 0; i < tests.length; i += 1) {
    const testCase = tests[i];
    const clonedArgs = JSON.parse(JSON.stringify(testCase.args));
    const start = performance.now();
    try {
      const actual = fn(...clonedArgs);
      const durationMs = Math.round((performance.now() - start) * 100) / 100;
      const passed = deepEqual(actual, testCase.expected);
      results.push({
        index: i + 1,
        label: testCase.hidden ? `Hidden Test #${i + 1}` : testCase.label,
        hidden: Boolean(testCase.hidden),
        passed,
        expected: testCase.hidden ? (passed ? 'Matched' : 'Hidden') : JSON.stringify(testCase.expected),
        actual: testCase.hidden ? (passed ? 'Matched' : 'Mismatch') : JSON.stringify(actual),
        durationMs,
      });
    } catch (err) {
      results.push({
        index: i + 1,
        label: testCase.hidden ? `Hidden Test #${i + 1}` : testCase.label,
        hidden: Boolean(testCase.hidden),
        passed: false,
        expected: testCase.hidden ? 'Hidden' : JSON.stringify(testCase.expected),
        actual: `Runtime Error: ${err.message}`,
        durationMs: 0,
      });
    }
  }

  self.postMessage({ ok: true, results, logs });
};

