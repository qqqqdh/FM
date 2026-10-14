const fs = require('fs');
let code = fs.readFileSync('world.js', 'utf8');

const missing = `
    "SA": ['Al Asyah','Al Ansar','Al Eeteemad','Al Bteen','Al Tohami','Al Huora','Al Khaldi','Al Deraa','Al Dahab','Al Selmeyyah','Al Omran','Al Qarah'],
    "CN": ['윈난 촨허','청두 톱샤인 진청','구이저우 오픈 유니버시티','난닝 둥팡 쥐딩','충칭 춘레이','샤먼 루젠 톈청','치안둥난 먀오링','쓰촨 유스 애슬레틱','광저우 록골','충칭 가오신 타이거','샤먼 1026','다롄 커웨이'],
    "AU": ['보니리그 화이트 이글스','캠든 타이거스','캔터베리 뱅크스타운','센트럴코스트 유나이티드','덜위치 힐','던바 로버스','프레이저 파크','글레이즈빌 라이드 매직','그랜빌 레이지','하코아 시드니 시티 이스트','호크스베리 시티','힐스 유나이티드'],
    "QA": ['제너럴 커맨드','프렌즈 유니언','에어포트 SC','카라마 SC','마킨 SC','이집션 커뮤니티','칼리파 시티','카타르 인터내셔널','사이프러스 SC','알 쿠드스','알 다키라','인디언 고아'],
    "AE": ['알 샤하마','애슬레틱 두바이','드래곤 시티','에메랄드 FC','팔콘 FC','G-레즈','아이리시 FC','리버 스포르트','모던 스포르트','노바 스타','리말 알 사흐라','더 서클'],
    "IR": ['오가브 테헤란','케샤바르즈 로바트카림','시모르그 자그로스','샤힌 데흐다리','아비다르 사난다즈','아부모슬렘 사멘','샤흐르다리 아르다빌','나프트 오미디예','나프트 아바단','나프트 아흐바즈','파즈르 카즈빈','다리야 바볼'],
    "TH": ['Chiangrai TSC','Singburi Warriors','Futera United','Udon Banjan United','EUMT','Khon Kaen Mordindang','Burapha United','Samui United','Chumphon United','Phitsanulok Unity','Kanchanaburi City','Prime Bangkok'],
    "MY": ['빈통 FC','쿠알라 페를리스 타이탄스','AZM 로버스','MOF 숭가이 메랍','라우브 FC','콴탄 시티','MBMB 워리어스','두용 파이터스','푸센 호넷','테크 힌 KR','NS 포시스 워리어스','KL 레인저스'],
    "UZ": ['BuxDU','Lochin','Qumqoʻrgʻon-1977','Aral akademiya','Kattaqoʻrgʻon','Qiziriq','Xorazm FA','Buxoro FA','Navoiy FA','OKMK Semurgʻ','Bagʻdod','Sementchi'],
    "IQ": ['Al-Ahrar SC','Al-Anbar SC','Al-Atheer SC','Al-Aziziyah SC','Al-Baiyaa SC','Al-Bathaa SC','Al-Daghara SC','Al-Dair SC','Al-Dhuluiya SC','Al-Dibis SC','Dhi Qar SC','Dijla SC']
`;

code = code.replace(/(\s*)\"JP\":\s*\[\s*([\s\S]*?)\s*\](\s*)\};/, ',\n    "JP": [$2],\n' + missing + '\n  };\n');
fs.writeFileSync('world.js', code);
console.log('done');
