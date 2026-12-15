const fs=require('node:fs'),path=require('node:path');
const dir=path.resolve(__dirname,'../dist/parity');
const rows=[
['0.4.2 · 이적시장','42','42','두 버전 모두 나이순으로 정렬했다. Go에서는 18세 이하 필터, 페이지 간 정렬, 백업 후 중지와 복원을 추가 검사했다. 대기 제안은 주간 협상으로 처리한다.'],
['0.4.3 · 스쿼드 검색','43','43search','같은 선수를 이름으로 찾았다. Go에서 시즌 기록 보기, 두 선수 비교, 판매 명단 등록 후 1주 진행, 임대 명단 변경을 확인했다.'],
['0.4.4 · 전술 보드','44','44','티키타카 전술을 저장하고 불러왔다. Go에서는 다른 프리셋을 거친 후 저장한 팀 전술과 값이 일치했다.'],
['경기 준비','44preview','44preview','아스널 개막전에서 상대와 전술을 확인하고 킥오프했다.'],
['경기 관전','44live','44live','구버전은 킥오프 직후, Go는 15분이다. Go에서 압박 개인 지시를 적용하고 경기 종료 리포트를 확인했다.'],
['0.4.5 · 참가 조건','45','45short','개막 원본의 출전 가능 유스는 5명이어서 양쪽 모두 참가할 수 없었다.'],
['유스리그 개막','45-joined','45','테스트 복사본에 AI 유스 6명을 옮겨 양쪽 모두 11명으로 참가했다.'],
['유스리그 결산','45full','45full','40주 후 두 버전 모두 14라운드에 도달했다. Go는 팀별 14경기, 전체 56경기와 선발 선수 1,260분을 확인했다. 구버전은 화면에서 등록 후 자동 진행 함수를 호출했다.'],
['0.4.6 · 구단 운영','46','46','개막 자금 242억, 정기 수입 19.69억, 홈 입장료 8억, 선수 주급 11.94억이 같다. 구버전의 스태프 주급 0.30억은 Go 선수 급여에서 제외된다. 전망은 현재 조건과 남은 홈경기 기준이다.'],
['0.4.7 · 리그 센터','47','47','잉글랜드 1부 개막 순위와 일정을 확인했다. Go에서는 한 주 진행 후 리그 결과와 구단 누적 기록도 확인했다.'],
['컵 대회','47cup','47cup','로테이션을 켜고 Go에서는 수비 후 역습을 추가로 설정했다. 대회별 조 순위와 주차별 대진을 볼 수 있다.']
];
const picture=(file,title)=>'<figure><figcaption>'+title+'</figcaption><img alt="'+title+'" src="data:image/png;base64,'+fs.readFileSync(path.join(dir,file+'.png')).toString('base64')+'"></figure>';
const html='<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TOUCHLINE 플레이 비교</title><style>body{background:#101518;color:#ecf4f4;font:16px/1.65 system-ui;max-width:1800px;margin:4vw}h1,h2{color:#c4f56b}p{max-width:86ch;color:#c3cdce}section{border-top:1px solid #334238;margin:36px 0}div{display:grid;grid-template-columns:1fr 1fr;gap:12px}figure{margin:0}img{width:100%;cursor:zoom-in}figcaption{padding:8px 0}div:has(.big){display:block}.big img{cursor:zoom-out}@media(max-width:850px){div{display:block}}</style><h1>TOUCHLINE · 아스널 2026</h1><p>0.3.25에서 만든 개막 세이브를 Go로 가져왔다. 각 단계의 기능을 최종 0.4.7에서 다시 촬영했다. 화면을 누르면 크게 볼 수 있다. 두 엔진의 난수와 경기 결과가 일치하는지 검사한 자료는 아니다.</p>'+rows.map(([name,a,b,note])=>'<section><h2>'+name+'</h2><p>'+note+'</p><div>'+picture('legacy-'+a,'0.3.25')+picture('go-'+b,'Go 0.4.7')+'</div></section>').join('')+'<script>document.onclick=e=>{if(e.target.tagName==="IMG")e.target.parentNode.classList.toggle("big")}</script></html>';
fs.writeFileSync(path.join(dir,'play-0.4.7.html'),html);
