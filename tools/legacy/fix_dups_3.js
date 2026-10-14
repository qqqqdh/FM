const fs = require('fs');
let code = fs.readFileSync('world.js', 'utf8');

const match = code.match(/const fourthTeams = \{([\s\S]+?)\};\n/);
if (match) {
    let fourthTeamsStr = match[1];
    fourthTeamsStr = fourthTeamsStr.replace(/['"]요크 시티['"]/, "'해리팩스 타운'");
    fourthTeamsStr = fourthTeamsStr.replace(/['"]에어드리어니언스['"]/, "'프레이저버그'");
    fourthTeamsStr = fourthTeamsStr.replace(/['"]브로라 레인저스['"]/, "'포마트인 유나이티드'");
    code = code.replace(match[1], fourthTeamsStr);
    fs.writeFileSync('world.js', code);
    console.log('Fixed fourth teams');
}
