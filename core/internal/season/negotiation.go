package season

import (
	"slices"
	"touchline/core/internal/finance"
	"touchline/core/internal/model"
)

func (e *Engine) settle(x *finance.Batch, d model.Deal) bool {
	s := e.s
	p := x.Player(d.Player)
	if _, busy := s.Books.Reservations[d.Player]; busy {
		return false
	}
	if x.Reserve(s, e.t, p, d) != nil {
		return false
	}
	if x.Commit(s, e.t, p, d) != nil {
		finance.Cancel(s, p.ID)
		return false
	}
	m := e.market
	a, b := s.Leagues[s.Clubs[d.From].League], s.Leagues[s.Clubs[d.To].League]
	switch d.Kind {
	case "option", "transfer":
		m.stats.Paid++
		m.stats.Prices = append(m.stats.Prices, d.Fee)
		if b.Flag == "NR" && b.Tier == 3 {
			m.stats.NoriaPaid++
		}
		if d.Kind == "option" {
			m.stats.Options++
		}
	case "loan":
		m.stats.Loans++
		up := a.Flag == "NR" && b.Flag == "NR" && a.Tier == 3 && b.Tier == 2
		if up {
			m.stats.NoriaUp++
		}
		m.loans[p.ID] = LoanResult{Player: p.ID, Start: s.Books.Tick, From: d.From, To: d.To, NoriaUp: up}
	case "sign":
		m.stats.Signings++
	}
	return true
}
func (e *Engine) negotiate() {
	s, m := e.s, e.market
	w := s.Books.Tick % 52
	if !open(w) && len(m.queue) == 0 {
		m.replies = nil
		return
	}
	if m.seen == nil || w == 0 || w == 11 || w == 40 {
		m.seen = map[[2]int]bool{}
	}
	last := w == 4 || w == 13 || w == 43
	x := finance.NewBatch(s)
	ratings := make(map[int]int, len(s.Players))
	pool := map[string][]*model.Player{}
	domestic := map[[2]string][]*model.Player{}
	for i := range s.Players {
		p := &s.Players[i]
		ratings[p.ID] = e.t.OVR(p)
		if open(w) && p.Active() && p.Registration.Contract != nil && x.CanLeave(e.t, p) && !(p.Club == 0 && (last || s.Leagues[s.Clubs[0].League].Country == "OFFICE")) {
			pool[p.Position] = append(pool[p.Position], p)
			k := [2]string{s.Leagues[s.Clubs[p.Club].League].Flag, p.Position}
			domestic[k] = append(domestic[k], p)
		}
	}
	needs := make([]demand, len(s.Clubs))
	e.parallel(len(needs), func(i int) { needs[i] = e.demand(x, i, ratings) })
	proposed := make([]offer, len(needs))
	e.parallel(len(needs), func(i int) {
		proposed[i] = e.propose(i, needs, pool[needs[i].need], domestic[[2]string{needs[i].flag, needs[i].need}], ratings)
	})
	if open(w) && !last && s.Leagues[s.Clubs[0].League].Country != "OFFICE" {
		for _, p := range x.Squad(0) {
			r := p.Registration
			if r.Listing == "" || r.Contract == nil || p.Loan != nil || !x.CanLeave(e.t, p) {
				continue
			}
			count := 0
			for id, n := range needs {
				if id == 0 || n.need != p.Position || n.cash <= 0 || n.wage < r.Contract.Wage || m.seen[[2]int{id, p.ID}] || ratings[p.ID] < n.level-12 || ratings[p.ID] > n.level+12 {
					continue
				}
				value := price(p, ratings[p.ID], false)
				d := model.Deal{From: 0, To: id, Player: p.ID, Kind: r.Listing, Wage: max(r.Contract.Wage, finance.MarketWage(ratings[p.ID])), Years: 4, Fee: min(n.cash, value)}
				if d.Kind == "loan" {
					if n.flag != needs[0].flag || n.loans <= 0 || r.Contract.EndSeason <= s.Season+1+boolInt(w >= 40) {
						continue
					}
					d.Wage = 0
					d.Years = 1
					d.Minutes = 450
					d.Fee = value * 15 / 100
					if id%2 == 0 {
						d.BuyOption = price(p, ratings[p.ID], true) * 105 / 100
					}
				} else if n.slots <= 0 || d.Fee < value*8/10 || d.Wage > n.wage {
					continue
				}
				if d.Fee < r.Minimum || d.Fee > n.cash {
					continue
				}
				proposed = append(proposed, offer{d: d})
				count++
				if count >= 3 {
					break
				}
			}
		}
	}
	m.replies = nil
	for _, d := range m.queue {
		proposed = append(proposed, offer{d: d, ceiling: d.Fee})
	}
	m.queue = nil
	for _, o := range m.pending {
		if o.approved {
			proposed = append(proposed, o)
		}
	}
	m.pending = nil
	groups := map[int][]offer{}
	ids := []int{}
	for _, o := range proposed {
		d := o.d
		if d.Kind == "" {
			continue
		}
		k := [2]int{d.To, d.Player}
		if d.From == 0 && d.To != 0 && !o.approved {
			r := x.Player(d.Player).Registration
			if r.Listing != "" && (r.Listing != d.Kind || d.Fee < r.Minimum) || slices.ContainsFunc(m.pending, func(v offer) bool { return v.d.Player == d.Player && v.d.To == d.To }) {
				continue
			}
		}
		if !m.seen[k] && d.Kind == "transfer" {
			m.stats.Offers++
			if needs[d.To].flag == "NR" && needs[d.To].tier == 3 {
				m.stats.NoriaOffers++
			}
		}
		m.seen[k] = true
		if d.From == 0 && d.Kind != "sign" && !o.approved {
			if d.To != 0 {
				m.pending = append(m.pending, o)
				m.replies = append(m.replies, Reply{d, "approval", 0})
			}
			continue
		}
		if groups[d.Player] == nil {
			ids = append(ids, d.Player)
		}
		groups[d.Player] = append(groups[d.Player], o)
	}
	// Give competing buyers the same seller quote. A rejected bid never
	// reveals a rival's offer or the buyer's private valuation.
	e.parallel(len(ids), func(i int) {
		id := ids[i]
		p := x.Player(id)
		bids := groups[id]
		slices.SortStableFunc(bids, func(a, b offer) int {
			if a.d.Fee > b.d.Fee {
				return -1
			}
			if a.d.Fee < b.d.Fee {
				return 1
			}
			return 0
		})
		for j, o := range bids {
			d := o.d
			ask := money(0)
			if d.Kind != "sign" && !o.approved {
				if p.Registration.Contract == nil || !x.CanLeave(e.t, p) {
					bids[j].ask = -1
					continue
				}
				ask = price(p, ratings[id], true)
				years := money(max(1, p.Registration.Contract.EndSeason-s.Season))
				ask -= ask / (10 * years)
				obj := s.Books.Accounts[d.From].Objective
				core := (obj == "title" || obj == "promotion") && slices.Contains(needs[d.From].core, id)
				if core {
					ask = ask * 3 / 2
				}
				if d.Kind == "loan" {
					if core {
						ask = -1
					} else {
						ask = ask * 15 / 100
					}
				}
				if d.Fee < ask*8/10 {
					ask = -1
				}
			}
			bids[j].ask = ask
		}
	})
	results := make([][]Reply, len(ids))
	e.parallel(len(ids), func(i int) {
		for j, o := range groups[ids[i]] {
			if o.ask > o.d.Fee {
				if o.ceiling >= o.ask && o.d.To != 0 {
					groups[ids[i]][j].d.Fee = o.ask
					groups[ids[i]][j].revised = true
				}
				if o.d.To == 0 && !last {
					results[i] = append(results[i], Reply{o.d, "counter", o.ask})
				}
			}
		}
	})
	e.stream(uint64(s.Books.Tick), 0).Shuffle(len(ids), func(i, j int) { ids[i], ids[j] = ids[j], ids[i] })
	// Hold cash for every agreement until player choices are resolved. These
	// temporary holds are private to this round, not persistent registrations.
	held := make([]money, len(s.Clubs))
	for _, id := range ids {
		for j, o := range groups[id] {
			if o.ask < 0 || o.ask > o.d.Fee {
				continue
			}
			a := s.Books.Accounts[o.d.To]
			cost := o.d.Fee + o.d.Compensation
			if cost > 0 && cost > a.Balance-a.Reserved-held[o.d.To] {
				groups[id][j].ask = -1
				m.stats.Failed++
				continue
			}
			held[o.d.To] += cost
		}
	}
	e.parallel(len(ids), func(i int) {
		id := ids[i]
		bids := groups[id]
		for j, o := range bids {
			bids[j].score = -1
			if o.ask >= 0 && o.d.Fee >= o.ask {
				bids[j].score = e.choice(x, needs, x.Player(id), o.d, ratings)
			}
		}
		slices.SortStableFunc(bids, rankOffers)
	})
	for i, id := range ids {
		m.replies = append(m.replies, results[i]...)
		for _, o := range groups[id] {
			if o.revised {
				m.stats.Revised++
				m.stats.Counters++
			} else if o.ask > o.d.Fee {
				m.stats.Counters++
			}
		}
	}
	for _, id := range ids {
		won := false
		for _, o := range groups[id] {
			d := o.d
			status := "declined"
			if d.Kind == "transfer" && needs[d.To].tier == 3 && needs[d.To].flag == "NR" {
				switch {
				case o.ask < 0 || o.ask > d.Fee:
					m.stats.NoriaRejected++
				case o.score < 0:
					m.stats.NoriaStayed++
				case won:
					m.stats.NoriaOutbid++
				}
			}
			if !won && o.score >= 0 {
				if e.settle(x, d) {
					if d.From == 0 {
						x.Player(d.Player).Registration.Listing = ""
						x.Player(d.Player).Registration.Minimum = 0
					}
					won = true
					status = "signed"
				} else {
					status = "invalid"
					m.stats.Failed++
					if d.Kind == "transfer" && needs[d.To].tier == 3 && needs[d.To].flag == "NR" {
						m.stats.NoriaFailed++
					}
				}
			} else if o.score < 0 && o.ask >= 0 && o.ask <= d.Fee {
				m.stats.Stayed++
			}
			if (d.To == 0 || o.approved) && (o.ask <= d.Fee || last) {
				m.replies = append(m.replies, Reply{d, status, 0})
			}
		}
	}
	if w == 0 || w == 11 || w == 40 {
		e.promoteReserves(x, ratings)
	}
	e.refresh()
}
