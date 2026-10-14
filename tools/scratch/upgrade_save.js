
const fs = require('fs');
const FM = require('./engine.js');
const s = JSON.parse(fs.readFileSync('../touchline-2026-R0-codex.json', 'utf8'));

try {
  const fresh = FM.newGame(s.seed);
  s.competitions = fresh.competitions;
  s.honors = fresh.honors;
  s.promotionNews = fresh.promotionNews;
  s.loans = fresh.loans;
  s.loanHistory = fresh.loanHistory;
  s.reserve = fresh.reserve;
  s.youth = fresh.youth;
  s.cupResults = fresh.cupResults || [];
  s.totalWeeks = fresh.totalWeeks;
  
  if (!s.asianClubGames) s.asianClubGames = fresh.asianClubGames || [];
  if (!s.worldClubGames) s.worldClubGames = fresh.worldClubGames || [];
  if (!s.cups) s.cups = fresh.cups || [];
  
  if (!s.stats) s.stats = fresh.stats || [];
  if (!s.shortlists) s.shortlists = fresh.shortlists || [];
  if (!s.userHistory) s.userHistory = fresh.userHistory || [];
  if (!s.youthLeague) s.youthLeague = fresh.youthLeague || [];
  if (!s.coachSeasons) s.coachSeasons = [];
  
  fs.writeFileSync('../touchline-2026-R0-codex.json', JSON.stringify(s));
  console.log('Upgraded successfully! validSave:', FM.validSave(s));
} catch (e) {
  console.log(e);
}
