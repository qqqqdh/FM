const fs = require('fs');
const content = fs.readFileSync('world.js', 'utf8');

// evaluate the file content but we just need fourthTeams
const match = content.match(/const fourthTeams = ([\s\S]*?);\n/);
if(match) {
    const fourthTeams = JSON.parse(match[1]);
    console.log('EN:', fourthTeams.EN.length);
    console.log('ES:', fourthTeams.ES.length);
    console.log('DE:', fourthTeams.DE.length);
    console.log('IT:', fourthTeams.IT.length);
    console.log('FR:', fourthTeams.FR.length);
    console.log('PT:', fourthTeams.PT.length);
    console.log('NL:', fourthTeams.NL.length);
    console.log('TR:', fourthTeams.TR.length);
    console.log('SC:', fourthTeams.SC.length);
    console.log('BR:', fourthTeams.BR.length);
    console.log('KR:', fourthTeams.KR.length);
    console.log('JP:', fourthTeams.JP.length);
} else {
    console.log('Not found');
}
