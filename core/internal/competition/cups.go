package competition

import (
	"fmt"
	"math/bits"
	"math/rand/v2"
	"slices"
	"strconv"
	"touchline/core/internal/model"
)

// The cup calendar advances a whole round. A bye has id -1 and never invokes play.
type Cup struct {
	ID, Kind      string
	Weeks         []int
	Round         int
	Groups        [][]int
	GroupRounds   Calendar
	Places        []int
	Next          []Game
	Table         map[int]model.Table
	Winner        int
	Games         int
	International bool
}
type Score struct{ Home, Away int }
type Play func(games []Game, neutral bool) []Score

func OpeningCups(draws []model.CupDraw, clubCount int) ([]*Cup, error) {
	cups := make([]*Cup, 0, len(draws))
	for _, d := range draws {
		var c *Cup
		if len(d.Groups) > 0 {
			international := d.Kind == "world" || d.Kind == "asia" || d.Kind == "europe"
			slots := d.Places
			if international {
				slots = make([]int, len(d.Groups))
				for i := range slots {
					slots[i] = 2
				}
			}
			if len(slots) != len(d.Groups) {
				return nil, fmt.Errorf("invalid qualifying places for %s", d.ID)
			}
			seen := map[int]bool{}
			for _, g := range d.Groups {
				if len(g) < 2 || len(g) > 4 || international && len(g) != 4 {
					return nil, fmt.Errorf("invalid group in %s", d.ID)
				}
				for _, id := range g {
					if id < 0 || id >= clubCount || seen[id] {
						return nil, fmt.Errorf("invalid participant in %s", d.ID)
					}
					seen[id] = true
				}
			}
			c = groupCup(d.ID, d.Kind, d.Groups, slots, international)
			if !slices.Equal(c.Weeks, d.Weeks) {
				return nil, fmt.Errorf("calendar mismatch in %s", d.ID)
			}
		} else {
			c = &Cup{ID: d.ID, Kind: d.Kind, Weeks: d.Weeks, Winner: -1}
		}
		next := make([]Game, len(d.Next))
		for i, p := range d.Next {
			if p[0] == p[1] || p[0] < -1 || p[1] < -1 || p[0] >= clubCount || p[1] >= clubCount {
				return nil, fmt.Errorf("invalid opening fixture in %s", d.ID)
			}
			next[i] = Game(p)
		}
		if d.Round == 0 && len(c.Groups) > 0 && !slices.Equal(c.Next, next) {
			return nil, fmt.Errorf("group fixtures differ in %s", d.ID)
		}
		if d.Round < 0 || d.Round > len(c.Weeks) {
			return nil, fmt.Errorf("invalid cup round")
		}
		c.Round, c.Games = d.Round, d.Games
		if d.Winner != nil {
			c.Winner = *d.Winner
		}
		if d.Table != nil {
			c.Table = d.Table
		}
		c.Next = next
		cups = append(cups, c)
	}
	return cups, nil
}

func shuffle(r *rand.Rand, ids []int) []int {
	a := slices.Clone(ids)
	r.Shuffle(len(a), func(i, j int) { a[i], a[j] = a[j], a[i] })
	return a
}
func pairs(r *rand.Rand, ids []int) []Game {
	a := shuffle(r, ids)
	size := 1 << bits.Len(uint(max(0, len(a)-1)))
	for len(a) < size {
		a = append(a, -1)
	}
	out := make([]Game, size/2)
	for i := range out {
		out[i] = Game{a[i], a[size-1-i]}
	}
	return out
}
func spread(ids []int, n int) [][]int {
	g := make([][]int, n)
	for i, id := range ids {
		g[i%n] = append(g[i%n], id)
	}
	return g
}
func knock(r *rand.Rand, id, kind string, ids []int, start int) *Cup {
	c := &Cup{ID: id, Kind: kind, Winner: -1, Next: pairs(r, ids)}
	for i := 0; i < bits.Len(uint(len(ids)-1)); i++ {
		c.Weeks = append(c.Weeks, min(39, start+4*i))
	}
	return c
}
func groupCup(id, kind string, groups [][]int, places []int, international bool) *Cup {
	c := &Cup{ID: id, Kind: kind, Groups: groups, Places: places, Winner: -1, GroupRounds: make(Calendar, 6), Table: map[int]model.Table{}, International: international}
	for _, group := range groups {
		var rounds Calendar
		if international {
			rounds = Calendar{{{group[0], group[3]}, {group[1], group[2]}}, {{group[0], group[2]}, {group[3], group[1]}}, {{group[0], group[1]}, {group[2], group[3]}}}
		} else {
			rounds = robin(group)
		}
		rounds = append(slices.Clone(rounds), reverse(rounds)...)
		if len(group) == 2 {
			rounds = append(rounds, rounds...)
		}
		for i, row := range rounds {
			c.GroupRounds[i] = append(c.GroupRounds[i], row...)
		}
	}
	c.Next = c.GroupRounds[0]
	n := 0
	for _, p := range places {
		n += p
	}
	for i := 0; i < 6+bits.Len(uint(n-1)); i++ {
		c.Weeks = append(c.Weeks, 2+3*i)
	}
	if international {
		c.Weeks = []int{1, 3, 5, 7, 9, 11, 13, 16, 19, 22}
		if kind == "world" {
			c.Weeks = []int{2, 4, 6, 8, 10, 12, 15, 17, 20, 23}
		}
	}
	return c
}
func (c *Cup) Step(week int, r *rand.Rand, play Play) error {
	if c.Winner >= 0 || c.Round >= len(c.Weeks) || c.Weeks[c.Round] != week {
		return nil
	}
	group := c.Round < len(c.GroupRounds)
	var scheduled []Game
	for _, g := range c.Next {
		if g[0] >= 0 && g[1] >= 0 {
			scheduled = append(scheduled, g)
		}
	}
	scores := play(scheduled, c.Kind == "world" || !group && len(c.Next) == 1)
	if len(scores) != len(scheduled) {
		return fmt.Errorf("cup %s missing results", c.ID)
	}
	var winners []int
	i := 0
	for _, g := range c.Next {
		if g[0] < 0 || g[1] < 0 {
			winners = append(winners, max(g[0], g[1]))
			continue
		}
		sc := scores[i]
		i++
		c.Games++
		if group {
			a, b := c.Table[g[0]], c.Table[g[1]]
			a.Add(sc.Home, sc.Away)
			b.Add(sc.Away, sc.Home)
			c.Table[g[0]], c.Table[g[1]] = a, b
		} else if sc.Home > sc.Away || sc.Home == sc.Away && r.IntN(2) == 0 {
			winners = append(winners, g[0])
		} else {
			winners = append(winners, g[1])
		}
	}
	c.Round++
	switch {
	case group && c.Round < len(c.GroupRounds):
		c.Next = c.GroupRounds[c.Round]
	case group:
		ranked := make([][]int, len(c.Groups))
		for i, g := range c.Groups {
			ranked[i] = Rank(g, func(id int) model.Table { return c.Table[id] })
		}
		c.Next = nil
		if c.International {
			for j, g := range ranked {
				c.Next = append(c.Next, Game{g[0], ranked[(j+1)%len(ranked)][1]})
			}
		} else {
			var ids []int
			for i, g := range ranked {
				ids = append(ids, g[:min(len(g), c.Places[i])]...)
			}
			c.Next = pairs(r, ids)
		}
	case len(winners) == 1:
		c.Winner = winners[0]
		c.Next = nil
	default:
		c.Next = pairs(r, winners)
	}
	return nil
}

type LowerEntry struct {
	Club, Tier int
	Flag       string
}
type Qualification struct {
	Europe []int
	Lower  []LowerEntry
}

func ordered(s *model.Career, asian bool) []int {
	type seed struct{ id, score int }
	var list []seed
	for li, l := range s.Leagues {
		if l.Tier != 1 || asian && !l.Asian || !asian && !l.European {
			continue
		}
		bonus := 0
		if asian {
			switch l.Flag {
			case "KR", "JP", "SA":
				bonus = 14
			case "CN", "AE", "QA", "IR":
				bonus = 7
			}
		} else if l.Pyramid >= 3 {
			bonus = 18
		}
		for i, id := range standings(s, li) {
			list = append(list, seed{id, (i+1)*10 - bonus})
		}
	}
	slices.SortFunc(list, func(a, b seed) int {
		if a.score != b.score {
			return a.score - b.score
		}
		return a.id - b.id
	})
	var ids []int
	for _, v := range list {
		ids = append(ids, v.id)
	}
	return ids
}
func standings(s *model.Career, li int) []int {
	var ids []int
	for i := range s.Clubs {
		if s.Clubs[i].League == li {
			ids = append(ids, i)
		}
	}
	return Rank(ids, func(id int) model.Table { return s.Clubs[id].Table })
}
func Qualify(s *model.Career) Qualification {
	q := Qualification{Europe: ordered(s, false)}
	for li, l := range s.Leagues {
		if l.Tier < 3 {
			continue
		}
		groups := Groups(s, li)
		all := standings(s, li)
		rank := map[int]int{}
		for _, g := range groups {
			for j, id := range Rank(g, func(id int) model.Table { return s.Clubs[id].Table }) {
				rank[id] = j
			}
		}
		slices.SortStableFunc(all, func(a, b int) int { return rank[a] - rank[b] })
		for _, id := range all[:min(2, len(all))] {
			q.Lower = append(q.Lower, LowerEntry{id, l.Tier, l.Flag})
		}
	}
	return q
}
func Cups(s *model.Career, r *rand.Rand, q Qualification) ([]*Cup, error) {
	asia := ordered(s, true)
	var brazil []int
	for li, l := range s.Leagues {
		if l.Flag == "BR" && l.Tier == 1 {
			brazil = standings(s, li)
		}
	}
	if len(q.Europe) < 64 || len(asia) < 32 || len(brazil) < 6 {
		return nil, fmt.Errorf("insufficient continental qualifiers")
	}
	var cups []*Cup
	addInt := func(id, kind string, ids []int) {
		cups = append(cups, groupCup(id, kind, spread(ids, 8), []int{2, 2, 2, 2, 2, 2, 2, 2}, true))
	}
	if (s.Season-2026)%4 == 0 {
		ids := append(slices.Clone(ordered(s, false)[:14]), brazil[:6]...)
		addInt("club-world-cup", "world", append(ids, asia[:12]...))
	}
	addInt("champions", "europe", q.Europe[:32])
	addInt("afc-champions", "asia", asia[:32])
	addInt("europa", "europe", q.Europe[32:64])
	seen := map[string]bool{}
	for _, l := range s.Leagues {
		if seen[l.Country] || l.Country == "OFFICE" {
			continue
		}
		seen[l.Country] = true
		var ids []int
		for i, c := range s.Clubs {
			if s.Leagues[c.League].Country == l.Country {
				ids = append(ids, i)
			}
		}
		cups = append(cups, knock(r, "cup-"+strconv.Itoa(len(seen)-1), "domestic", ids, 3))
	}
	idx := 0
	for li, l := range s.Leagues {
		if l.Tier != 1 {
			continue
		}
		cups = append(cups, knock(r, "league-cup-"+strconv.Itoa(idx), "league-cup", standings(s, li), 2))
		idx++
	}
	for li, l := range s.Leagues {
		if l.Tier < 3 {
			continue
		}
		ids := shuffle(r, standings(s, li))
		n := 1 << max(1, bits.Len(uint((len(ids)+3)/4-1)))
		places := make([]int, n)
		for i := range places {
			places[i] = 2
		}
		cups = append(cups, groupCup("lower-cup-"+strconv.Itoa(li), "lower-cup", spread(ids, n), places, false))
	}
	zones := [][][]string{{{"EN", "FR", "SC"}, {"ES", "PT"}, {"DE", "NL", "BE"}, {"IT", "TR", "NR"}}, {{"KR", "JP", "CN"}, {"TH", "MY", "AU"}, {"SA", "AE", "QA"}, {"UZ", "IR", "IQ"}}, {{"BR"}}}
	for ri, z := range zones {
		var groups [][]int
		var places []int
		for _, flags := range z {
			for _, tier := range []int{3, 4} {
				var ids []int
				for _, e := range q.Lower {
					if e.Tier == tier && slices.Contains(flags, e.Flag) {
						ids = append(ids, e.Club)
					}
				}
				n := 1
				if len(ids) > 4 {
					n = 2
				}
				for _, g := range spread(shuffle(r, ids), n) {
					groups = append(groups, g)
					places = append(places, 3-n)
				}
			}
		}
		region := []string{"europe", "asia", "south-america"}[ri]
		cups = append(cups, groupCup("lower-continent-"+region, "lower-continental", groups, places, false))
	}
	return cups, nil
}
