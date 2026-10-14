const fs = require('fs');
let code = fs.readFileSync('world.js', 'utf8');
code = code.replace(/['"]크루 알렉산드라['"]/g, "'체스터 FC'");
code = code.replace(/['"]덤바턴['"]/g, "'카우든비스'");
code = code.replace(/['"]클라이드['"]/g, "'이스트 킬브라이드'");
fs.writeFileSync('world.js', code);
