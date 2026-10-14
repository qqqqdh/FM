const fs = require('fs');
let code = fs.readFileSync('world.js', 'utf8');
code = code.replace(/['"]체스터 FC['"]/g, "'요크 시티'");
code = code.replace(/['"]카우든비스['"]/g, "'에어드리어니언스'");
code = code.replace(/['"]이스트 킬브라이드['"]/g, "'브로라 레인저스'");
fs.writeFileSync('world.js', code);
