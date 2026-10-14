const fs = require('fs');
let code = fs.readFileSync('world.js', 'utf8');

const be = `
    "BE": ['KRC 메헬렌','보홀트 VV','하데스','베르헴 스포르트','KSK 통에런','루펄 붐','테르미엔','웰렌','베르흐 엔 달','카펠렌','론더질','RC 헨트'],`;

code = code.replace(/(\"NL\":\s*\[[\s\S]*?\]),/, '$1,' + be);
fs.writeFileSync('world.js', code);
console.log('Added BE');
