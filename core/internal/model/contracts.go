package model

// Money is measured in units of KRW 10,000.
type Money int64
type Squad uint8

const (
	FreeAgent Squad = iota
	Youth
	FirstTeam
)

type Contract struct {
	Wage                              Money
	EndSeason, SignedTick, SignedTier int
}
type Registration struct {
	Listing          string `json:",omitempty"`
	Minimum          Money  `json:",omitempty"`
	Talked           int    `json:",omitempty"`
	Former, Released int    `json:",omitempty"`
	Ambition         int    `json:",omitempty"`
	CallupWage       Money  `json:",omitempty"`
	Owner            int
	Squad            Squad
	Contract         *Contract
	InYouthTeam      bool
	FirstTeamClubs   []int
	LastPurchase     int
}
type LoanTerms struct {
	Fee                  Money `json:",omitempty"`
	Club, WageShare      int
	YouthWage, BuyOption Money
}

// Club is the playing club. In a legacy sporting projection only registered
// seniors have a nonnegative club. In a contract career status is explicit.
func (p *Player) Active() bool {
	r := p.Registration
	if r == nil {
		return p.Club >= 0
	}
	return p.Loan != nil || r.Squad == FirstTeam && !r.InYouthTeam
}

type Account struct {
	Grant                                       Money  `json:",omitempty"`
	Objective                                   string `json:",omitempty"`
	Opening, Balance, Reserved                  Money
	WeeklyIncome, Gate, WageLimit, PayrollLimit Money
	Entries                                     []Entry
	// Rebuild from the current season's journal when a save is loaded.
	CheckedEntries int   `json:"-"`
	CheckedChange  Money `json:"-"`
}

type ClubTotals struct {
	Expenses                                Money `json:",omitempty"`
	Opening, Closing, Income, Gate, Payroll Money
	FeesIn, FeesOut                         Money
}

type SeasonBooks struct {
	Season, Checks, Transactions int
	Clubs                        []ClubTotals
}
type Entry struct {
	Tick, Player int
	Kind         string
	Amount       Money
}
type Deal struct {
	Release               int
	Kind                  string
	Player, From, To      int
	Fee, Wage, BuyOption  Money
	Years, Share, Minutes int
	Youth                 bool
	// Compensation is paid to the former club on an FA signing.
	Compensation Money
	Former       int
}
type Transfer struct {
	Tick int
	Deal
}
type Books struct {
	History       []SeasonBooks
	TransferStart int
	Accounts      []Account
	Reservations  map[int]Deal
	Transfers     []Transfer
	Tick, Checks  int
}
