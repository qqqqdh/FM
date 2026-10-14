const fs = require('fs');
let code = fs.readFileSync('world.js', 'utf8');
code = code.replace(/],,\s*"JP"/g, '],\n    "JP"');
fs.writeFileSync('world.js', code);
