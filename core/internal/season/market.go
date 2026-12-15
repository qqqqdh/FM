package season

import (
	"cmp"
	"fmt"
	"math"
	"slices"
	"touchline/core/internal/finance"
	"touchline/core/internal/model"
)

type money = model.Money
type MarketStats struct {
	Promotions, NoriaRejected, NoriaStayed, NoriaOutbid, NoriaFailed                                              int
	Offers, Counters, Revised, Stayed, Failed, Paid, Loans, Options, Signings, Renewals, Callups, Negative, Clubs int
	NoriaOffers, NoriaPaid, NoriaUp                                                                               int
	Prices                                                                                                        []money
	Completed                                                                                                     []LoanResult
}
type LoanResult struct {
	Player, From, To, Start, End, Minutes int
	NoriaUp                               bool
}
type market struct {
	summerHook func(week int)
	promoted   map[int]bool
	stats      MarketStats
	initial    []model.Account
	seen       map[[2]int]bool
	queue      []model.Deal
	replies    []Reply
	pending    []offer
	loans      map[int]LoanResult
}
type Reply struct {
	Deal   model.Deal
	Status string
	Ask    money
}
type offer struct {
	d                 model.Deal
	ceiling, ask      money
	score             int
	approved, revised bool
}
type demand struct {
	tier, level, slots, loans int
	flag, need                string
	cash, wage                money
	starters                  map[string]int
	core                      []int
}

func (e *Engine) EnableMarket() error {
	if e.s.Books == nil || e.market != nil {
		return fmt.Errorf("market requires a contract career and a single initialization")
	}
	e.market = &market{initial: slices.Clone(e.s.Books.Accounts), loans: map[int]LoanResult{}}
	return nil
}

// OnSummerWeek runs before each summer round so the owner can review the
// previous replies, approve a sale or submit a new offer between rounds.
func (e *Engine) OnSummerWeek(f func(week int)) error {
	if e.market == nil {
		return fmt.Errorf("market disabled")
	}
	e.market.summerHook = f
	return nil
}
func open(w int) bool { return w < 5 || w >= 11 && w < 14 || w >= 40 && w <= 43 }
func (e *Engine) Submit(d model.Deal) error {
	p := e.players[d.Player]
	if e.market == nil || d.To != 0 || p == nil || p.Registration.Owner != d.From {
		return fmt.Errorf("invalid buyer or owner")
	}
	if d.Kind != "sign" && (d.Kind != "transfer" && d.Kind != "loan" || !open(e.s.Books.Tick%52)) {
		return fmt.Errorf("invalid offer or closed market")
	}
	if d.Fee < 0 || d.Fee > 1<<50 || d.Wage < 0 || d.Wage > 1<<50 || d.Years < 0 || d.Years > 14 || d.Compensation != 0 {
		return fmt.Errorf("invalid terms")
	}
	if d.Kind == "loan" {
		value := price(p, e.t.OVR(p), true)
		if d.Share != 0 || d.Minutes < 450 || d.BuyOption != 0 && d.BuyOption < value*105/100 {
			return fmt.Errorf("loan requires full wages, 450 minutes and an option of at least 105 percent")
		}
	}
	if d.Kind == "transfer" && d.Fee <= 0 {
		return fmt.Errorf("missing transfer fee")
	}
	if d.Kind == "sign" {
		if e.players[d.Player].Registration.Squad != model.FreeAgent {
			return fmt.Errorf("not a free agent")
		}
		e.compensation(&d)
	} else if d.From == 0 {
		return fmt.Errorf("cannot buy own player")
	}
	for _, v := range e.market.queue {
		if v.Player == d.Player {
			return fmt.Errorf("duplicate offer")
		}
	}
	e.market.queue = append(e.market.queue, d)
	return nil
}
func (e *Engine) Replies() []Reply {
	if e.market == nil {
		return nil
	}
	return slices.Clone(e.market.replies)
}
func (e *Engine) ApproveSale(d model.Deal) error {
	if e.market != nil {
		for i, v := range e.market.pending {
			if v.d == d && d.From == 0 && d.To != 0 {
				e.market.pending[i].approved = true
				return nil
			}
		}
	}
	return fmt.Errorf("no matching sale")
}
func basePrice(r int) float64 {
	q := float64(max(0, r-65))
	x := float64(max(0, r-45))
	if r <= 75 {
		return x * x / 27 * (1 + q/8)
	}
	if r >= 85 {
		return x * x / 27 * (1 + q*q/80)
	}
	start, lo, hi, a, b := 80, 100., 3200./9, 5., 1280./27
	if r < 80 {
		start, lo, hi, a, b = 75, 75, 100, 55./6, 5
	}
	u := float64(r-start) / 5
	return (2*u-3)*u*u*(lo-hi) + lo + u*(u-1)*5*((u-1)*a+u*b)
}
func price(p *model.Player, r int, known bool) money {
	v := basePrice(r)
	if p.Age > 30 {
		v *= .75
	}
	if p.Age < 24 {
		y := 24 - p.Age
		pot := min(110, r+y*2)
		if known {
			pot = p.Potential
		}
		v *= min(1.7, 1+.022*float64(max(0, pot-r)))
		if known {
			v = max(v, basePrice(min(pot, r+y*3))*math.Pow(.9, float64(y)))
		}
	}
	return money(max(1, math.Round(v))) * 10000
}
func (e *Engine) demand(x *finance.Batch, id int, ratings map[int]int) demand {
	s := e.s
	c := s.Clubs[id]
	l := s.Leagues[c.League]
	a := s.Books.Accounts[id]
	slots, loans, room := x.Capacity(id)
	team := slices.Clone(x.Squad(id))
	slices.SortStableFunc(team, func(a, b *model.Player) int { return ratings[b.ID] - ratings[a.ID] })
	n := demand{tier: l.Tier, flag: l.Flag, slots: slots, loans: loans, starters: map[string]int{}}
	for i, p := range team[:min(11, len(team))] {
		n.level += ratings[p.ID]
		if i < 3 {
			n.core = append(n.core, p.ID)
		}
	}
	n.level /= max(1, min(11, len(team)))
	n.cash = a.Balance - a.Reserved - max(0, a.PayrollLimit-room-a.WeeklyIncome)*24
	n.wage = min(room, a.WageLimit)
	weak := 1000
	for _, slot := range s.Plans[c.PlanID].Formations[c.Tactics.Formation] {
		role := slot.Role
		count := 0
		grade := 0
		for _, p := range team {
			if p.Position != role || p.Injury > 0 || p.Banned > 0 {
				continue
			}
			count++
			if count > n.starters[role] {
				grade = ratings[p.ID] - max(0, p.Age-29)*2
				break
			}
		}
		n.starters[role]++
		if grade < weak {
			weak = grade
			n.need = role
		}
	}
	return n
}
func (e *Engine) propose(id int, needs []demand, pool, domestic []*model.Player, ratings map[int]int) offer {
	s := e.s
	n := needs[id]
	w := s.Books.Tick % 52
	rng := e.stream(uint64(s.Books.Tick), uint64(id))
	if id == 0 || n.wage <= 0 || n.cash <= 0 || len(pool) == 0 {
		return offer{}
	}
	loan := n.loans > 0 && (n.slots <= 0 || rng.IntN(6) == 0)
	if n.slots <= 0 && (!loan || n.tier < 3 || n.slots <= -2) {
		return offer{}
	}
	if rng.IntN(100) >= 49+min(15, max(0, n.slots)*3) {
		return offer{}
	}
	if loan {
		pool = domestic
		if len(pool) == 0 {
			return offer{}
		}
	}
	var best offer
	start := rng.IntN(len(pool))
	for j := 0; j < min(96, len(pool)); j++ {
		p := pool[(start+j)%len(pool)]
		from := p.Club
		if s.Clubs[from].Parent == id && s.Clubs[from].IsReserve || id == from || e.market.seen[[2]int{id, p.ID}] || p.Age > 34 || s.Clubs[id].IsReserve && p.Age > 23 {
			continue
		}
		other := needs[from]
		r := ratings[p.ID]
		wage := finance.MarketWage(r)
		if r < n.level-12 || r > n.level+12 || p.Registration.Contract.EndSeason <= s.Season+1 && w >= 40 {
			continue
		}
		value := price(p, r, false)
		d := model.Deal{Player: p.ID, From: from, To: id, Kind: "transfer", Years: 4, Wage: wage * money(100+rng.IntN(16)) / 100}
		cap := min(n.cash, value*120/100)
		d.Fee = min(cap, value*money(85+rng.IntN(21))/100)
		// Cash-rich buyers can compensate for a drop in division with wages.
		if !loan && n.tier > other.tier && n.cash >= value*2 {
			d.Wage = min(n.wage, d.Wage+wage*money(n.tier-other.tier)/4)
		}
		if loan {
			if other.flag != n.flag || other.tier > n.tier+2 || p.Age > 23 && other.tier <= n.tier || p.Registration.Contract.EndSeason <= s.Season+1+boolInt(w >= 40) {
				continue
			}
			d.Kind = "loan"
			d.Wage = 0
			d.Minutes = 450
			d.Years = 1
			d.Fee = price(p, r, true) * 15 / 100
			cap = d.Fee
			if rng.IntN(2) == 0 {
				d.BuyOption = price(p, r, true) * 105 / 100
			}
			wage = p.Registration.Contract.Wage
		} else {
			wage = d.Wage
		}
		if wage > n.wage || d.Fee > n.cash || d.Fee < value*8/10 && !loan {
			continue
		}
		score := r*3 + min(8, 27-p.Age) + rng.IntN(13) - int(10*d.Fee/n.cash)
		if n.flag == other.flag {
			score += 7
		}
		if s.Clubs[id].Parent == from || s.Clubs[from].Parent == id {
			score += 10
		}
		if score > best.score {
			best = offer{d: d, ceiling: cap, score: score}
		}
	}
	return best
}
func boolInt(v bool) int {
	if v {
		return 1
	}
	return 0
}
func (e *Engine) choice(x *finance.Batch, n []demand, p *model.Player, d model.Deal, ratings map[int]int) int {
	r := ratings[p.ID]
	a := n[d.To]
	b := n[d.From]
	chance := func(id int) int {
		ahead := 0
		for _, q := range x.Squad(id) {
			if q != p && q.Position == p.Position && ratings[q.ID] >= r {
				ahead++
			}
		}
		return min(1, n[id].starters[p.Position]-ahead)
	}
	if d.Kind == "sign" {
		return 1
	}
	old := finance.MarketWage(r)
	if p.Registration.Contract != nil {
		old = p.Registration.Contract.Wage
	}
	wage := d.Wage
	if d.Kind == "loan" {
		wage = old
	}
	ambition := p.Registration.Ambition
	loyalty := min(6, max(0, int(p.Morale)/20))
	objective := e.s.Books.Accounts[d.To].Objective
	return (a.level-b.level)/2 + (b.tier-a.tier)*(1+ambition/35) + 8*(chance(d.To)-chance(d.From)) + int(20*(wage-old)/max(1, old)) + d.Years + 3*boolInt(objective == "promotion" || objective == "title") - loyalty
}
func rankOffers(a, b offer) int {
	if a.score != b.score {
		return cmp.Compare(b.score, a.score)
	}
	return cmp.Compare(b.d.Fee, a.d.Fee)
}
