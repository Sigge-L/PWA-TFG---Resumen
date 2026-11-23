// The same offline contract is required of the isolated task-based variant.
process.env.PWA_APP_FOLDER = 'task-based';
require('./batch-sw.test.cjs');
