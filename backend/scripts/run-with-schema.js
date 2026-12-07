const { ensureBillingSchemaEnv } = require('./schema-env');

ensureBillingSchemaEnv();
require('../dist/main.js');
