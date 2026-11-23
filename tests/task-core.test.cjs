// Run the same invariant scenarios against the task-based domain module.
process.env.PWA_CORE_MODULE = '../task-based/core.js';
require('./batch-core.test.cjs');
