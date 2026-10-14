# 4부 구단 명단

23개국의 게임 내 4부는 각 12개 팀으로 고정되어 있다. 구단 이름은 실제 하위 리그·지역 리그·아마추어 대회 참가 구단에서 골랐다. 따라서 **게임의 12팀 편성 자체가 특정 시즌의 공식 4부 참가 명단과 일치한다는 뜻은 아니다.** 특히 호주·카타르·말레이시아처럼 게임과 실제 리그 체계가 다른 국가는 실재하는 지역/아마추어 구단을 사용했다. 선수와 경기장은 게임용 가상 데이터다.

기존 저장의 `국가 리그명 01` 같은 이름은 저장을 불러올 때 같은 원래 구단 ID의 새 이름으로 바꾼다. 선수·성적·승강 위치는 유지한다.

## 명단 대조 자료

- 대한민국: [KFA 2026 K4리그](https://www.kfa.or.kr/competition/k4_2026.php)
- 일본: [JFL 2026 참가 팀](https://www.jfl.or.jp/jfl-pc/view/s.php?a=2503)
- 사우디아라비아: [SAFF Third Division 구단](https://www.saff.com.sa/en/teams.php?id=4&season=24)
- 카타르: [QFA 아마추어 리그](https://www.qfa.qa/en/competition/subsidiary/qatar-amateur-league)
- 포르투갈: [FPF Campeonato de Portugal 결과](https://resultados.fpf.pt/Competition/Details?competitionId=25348&seasonId=105)
- 스페인: [RFEF Segunda Federación 참가 구성](https://rfef.es/es/noticias/configurada-la-composicion-de-grupos-en-segunda-federacion)
- 잉글랜드: [EFL League Two 구단 목록](https://en.wikipedia.org/wiki/List_of_EFL_League_Two_clubs)
- 독일: [Regionalliga 구단 명부](https://regionalliga.de/vereine)
- 이탈리아: [LND Serie D 공식 공지](https://seried.lnd.it/it/comunicati-ufficiali/comunicati-ufficiali-seried/stagione-sportiva-2025-26/15289-cu-45-comunicazioni-alle-societa-recuperi-variazioni-gare-del-16-11-2025-classifica-emittenti-autorizzate/file)
- 프랑스: [FFF National 2 안내](https://www.fff.fr/article/15128-en-piste-.html)
- 네덜란드: [KNVB Derde Divisie 일정](https://www.knvb.nl/downloads/bestand/29521/competitieprogramma-derde-divisie-a-2025-2026)
- 스코틀랜드: [SPFL League Two 일정](https://spfl.co.uk/news/spfl-fixtures-for-202526)
- 브라질: [CBF Série D 안내](https://www.cbf.com.br/futebol-brasileiro/noticias/competicoes-campeonato-brasileiro-serie-d/a/com-investimento-milionario-serie-d-comeca-neste-sabado)
- 튀르키예: [TFF 3. Lig 문서](https://www.tff.org/Resources/TFF/Auto/5e280a9bf7824137bf8b62d68ec6bc71.pdf)
- 호주: [Football NSW 구단 명부](https://footballnsw.com.au/clubs-directory/)
- 중국: [2025 Chinese Champions League 참가·결과](https://en.wikipedia.org/wiki/2025_Chinese_Champions_League)
- 말레이시아: [2025–26 A2 Amateur League 참가·결과](https://en.wikipedia.org/wiki/2025%E2%80%9326_Malaysia_A2_Amateur_League)
- 아랍에미리트: [UAE Third Division 참가 구단](https://en.wikipedia.org/wiki/UAE_Third_Division_League)
- 벨기에: [2025–26 Division 2 참가·결과](https://en.wikipedia.org/wiki/2025%E2%80%9326_Belgian_Division_2)
- 이란: [2025–26 League 3 참가 구단](https://www.wikizero.org/wiki/fa/%D9%84%DB%8C%DA%AF_%D8%AF%D8%B3%D8%AA%D9%87_%D8%B3%D9%88%D9%85_%D9%81%D9%88%D8%AA%D8%A8%D8%A7%D9%84_%D8%A7%DB%8C%D8%B1%D8%A7%D9%86_%DB%B0%DB%B5-%DB%B1%DB%B4%DB%B0%DB%B4)
- 우즈베키스탄: [2025 First League 참가 구단](https://en.wikipedia.org/wiki/2025_Uzbekistan_First_League)
- 이라크: [하위 리그 구단 명부](https://en.wikipedia.org/wiki/List_of_football_clubs_in_Iraq)
- 태국: [2025–26 Thai League 3 참가·하위 리그 승격 구단](https://en.wikipedia.org/wiki/2025%E2%80%9326_Thai_League_3)

구단 명단은 [`world.js`](../world.js)에 기록했다. 게임은 실시간 리그 DB와 연결되지 않으므로 실제 참가·명칭 변경은 자동 동기화되지 않는다.
