const fs = require('fs');
let code = fs.readFileSync('engine.js', 'utf8');
code = code.replace(/\\'5-3-2\\': \\\['GK', 'DF', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'FW', 'FW'\\\]\\s*\\};/, \'5-3-2': ['GK', 'DF', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'FW', 'FW'],\n    '4-2-4': ['GK', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'FW', 'FW', 'FW', 'FW'],\n    '3-4-3': ['GK', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'MF', 'FW', 'FW', 'FW'],\n    '4-1-4-1': ['GK', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'MF', 'MF', 'FW']\n  };\);
fs.writeFileSync('engine.js', code, 'utf8');
console.log('Patched engine.js');
