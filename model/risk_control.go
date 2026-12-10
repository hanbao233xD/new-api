package model

import (
	"errors"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"

	"gorm.io/gorm"
)

// Subjects the risk control counts rejections for.
const (
	RiskSubjectToken = "token"
	RiskSubjectUser  = "user"
)

// Actions a risk control event records.
const (
	RiskActionRecorded           = "recorded"
	RiskActionTokenDisabled      = "token_disabled"
	RiskActionUserTokensDisabled = "user_tokens_disabled"
	RiskActionUserDisabled       = "user_disabled"
)

const riskDateLayout = "2006-01-02"

// RiskControlEvent is one request the request-filter plugin rejected. It is
// kept for good; its request text is a RiskControlPayload kept for days.
type RiskControlEvent struct {
	Id           int    `json:"id"`
	CreatedAt    int64  `json:"created_at" gorm:"bigint;index"`
	UserId       int    `json:"user_id" gorm:"index"`
	Username     string `json:"username" gorm:"type:varchar(64)"`
	TokenId      int    `json:"token_id" gorm:"index"`
	TokenName    string `json:"token_name" gorm:"type:varchar(128)"`
	ModelName    string `json:"model" gorm:"type:varchar(255)"`
	Path         string `json:"path" gorm:"type:varchar(255)"`
	Stage        string `json:"stage" gorm:"type:varchar(16)"`
	InstanceId   string `json:"instance_id" gorm:"type:varchar(64)"`
	InstanceName string `json:"instance_name" gorm:"type:varchar(128)"`
	RuleId       string `json:"rule_id" gorm:"type:varchar(255)"`
	// Matched is the JSON array of the words that matched.
	Matched string `json:"matched" gorm:"type:text"`
	Ip      string `json:"ip" gorm:"type:varchar(64)"`
	Action  string `json:"action" gorm:"type:varchar(32)"`
}

// RiskControlPayload is the request text of an event, without its media.
type RiskControlPayload struct {
	EventId     int    `json:"event_id" gorm:"primaryKey;autoIncrement:false"`
	CreatedAt   int64  `json:"created_at" gorm:"bigint;index"`
	RequestText string `json:"request_text" gorm:"type:text"`
	Truncated   bool   `json:"truncated"`
}

// RiskControlCounter counts the rejections of a token or a user: in all and
// on DailyDate, the server's date of the last one.
type RiskControlCounter struct {
	Id          int    `json:"id"`
	SubjectType string `json:"subject_type" gorm:"type:varchar(16);uniqueIndex:idx_risk_counter_subject,priority:1"`
	SubjectId   int    `json:"subject_id" gorm:"uniqueIndex:idx_risk_counter_subject,priority:2"`
	TotalCount  int64  `json:"total_count" gorm:"bigint"`
	DailyCount  int    `json:"daily_count"`
	DailyDate   string `json:"daily_date" gorm:"type:varchar(10)"`
	LastHitAt   int64  `json:"last_hit_at" gorm:"bigint"`
}

// Today returns the counter's count for date: DailyCount, or 0 when it
// belongs to another day.
func (counter RiskControlCounter) Today(date string) int {
	if counter.DailyDate != date {
		return 0
	}
	return counter.DailyCount
}

func RiskDate(now time.Time) string {
	return now.Format(riskDateLayout)
}

// CreateRiskControlEvent stores an event and, when text is not empty, its
// request text, in one transaction.
func CreateRiskControlEvent(event *RiskControlEvent, text string, truncated bool) error {
	return DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(event).Error; err != nil {
			return err
		}
		if text == "" {
			return nil
		}
		return tx.Create(&RiskControlPayload{EventId: event.Id, CreatedAt: event.CreatedAt, RequestText: text, Truncated: truncated}).Error
	})
}

func UpdateRiskControlEventAction(id int, action string) error {
	return DB.Model(&RiskControlEvent{}).Where("id = ?", id).Update("action", action).Error
}

// HitRiskControlCounter counts one rejection of a subject at now and returns
// the counter after it. The day's count starts over on a new date. Two
// first hits may insert the same subject at once; the one the unique index
// refuses tries once more and finds the other's row.
func HitRiskControlCounter(subjectType string, subjectId int, now time.Time) (RiskControlCounter, error) {
	today := RiskDate(now)
	var counter RiskControlCounter
	var err error
	for range 2 {
		inserted := false
		err = DB.Transaction(func(tx *gorm.DB) error {
			counter = RiskControlCounter{}
			findErr := lockForUpdate(tx).Where("subject_type = ? AND subject_id = ?", subjectType, subjectId).First(&counter).Error
			if errors.Is(findErr, gorm.ErrRecordNotFound) {
				inserted = true
				counter = RiskControlCounter{SubjectType: subjectType, SubjectId: subjectId, TotalCount: 1, DailyCount: 1, DailyDate: today, LastHitAt: now.Unix()}
				return tx.Create(&counter).Error
			}
			if findErr != nil {
				return findErr
			}
			counter.DailyCount = counter.Today(today) + 1
			counter.DailyDate = today
			counter.TotalCount++
			counter.LastHitAt = now.Unix()
			return tx.Model(&counter).Select("total_count", "daily_count", "daily_date", "last_hit_at").Updates(&counter).Error
		})
		if err == nil || !inserted {
			break
		}
	}
	return counter, err
}

// ResetRiskControlCounter sets a subject's day count, or with all both its
// counts, to 0.
func ResetRiskControlCounter(subjectType string, subjectId int, all bool) error {
	updates := map[string]any{"daily_count": 0}
	if all {
		updates["total_count"] = 0
	}
	return DB.Model(&RiskControlCounter{}).Where("subject_type = ? AND subject_id = ?", subjectType, subjectId).Updates(updates).Error
}

// RiskControlEventFilter narrows the event list; zero fields are ignored.
type RiskControlEventFilter struct {
	UserId    int
	TokenId   int
	Word      string
	StartTime int64
	EndTime   int64
}

func GetRiskControlEvents(filter RiskControlEventFilter, offset int, limit int) ([]*RiskControlEvent, int64, error) {
	tx := DB.Model(&RiskControlEvent{})
	if filter.UserId > 0 {
		tx = tx.Where("user_id = ?", filter.UserId)
	}
	if filter.TokenId > 0 {
		tx = tx.Where("token_id = ?", filter.TokenId)
	}
	if filter.StartTime > 0 {
		tx = tx.Where("created_at >= ?", filter.StartTime)
	}
	if filter.EndTime > 0 {
		tx = tx.Where("created_at <= ?", filter.EndTime)
	}
	if word := strings.TrimSpace(filter.Word); word != "" {
		escaped := strings.NewReplacer("!", "!!", "%", "!%", "_", "!_").Replace(word)
		tx = tx.Where("matched LIKE ? ESCAPE '!'", "%"+escaped+"%")
	}
	var total int64
	if err := tx.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	var events []*RiskControlEvent
	err := tx.Order("id desc").Offset(offset).Limit(limit).Find(&events).Error
	return events, total, err
}

// RiskControlEventDetail is an event with its request text; Expired marks
// text already removed after the retention days.
type RiskControlEventDetail struct {
	RiskControlEvent
	RequestText string `json:"request_text"`
	Truncated   bool   `json:"truncated"`
	Expired     bool   `json:"expired"`
}

// GetRiskControlEventDetail reads an event and its request text. A userId
// above 0 limits it to that user's events: another user's event is not found.
func GetRiskControlEventDetail(id int, userId int) (*RiskControlEventDetail, error) {
	var detail RiskControlEventDetail
	tx := DB.Where("id = ?", id)
	if userId > 0 {
		tx = tx.Where("user_id = ?", userId)
	}
	if err := tx.First(&detail.RiskControlEvent).Error; err != nil {
		return nil, err
	}
	var payload RiskControlPayload
	err := DB.Where("event_id = ?", id).First(&payload).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		detail.Expired = true
		return &detail, nil
	}
	if err != nil {
		return nil, err
	}
	detail.RequestText, detail.Truncated = payload.RequestText, payload.Truncated
	return &detail, nil
}

// DeleteRiskControlPayloadsBefore removes the request text of events created
// before the unix time before.
func DeleteRiskControlPayloadsBefore(before int64) (int64, error) {
	result := DB.Where("created_at < ?", before).Delete(&RiskControlPayload{})
	return result.RowsAffected, result.Error
}

// RiskControlTokenStat is a token's counter with the token and its owner.
// TokenStatus is 0 for a token that no longer exists.
type RiskControlTokenStat struct {
	TokenId     int    `json:"token_id"`
	TokenName   string `json:"token_name"`
	TokenStatus int    `json:"token_status"`
	UserId      int    `json:"user_id"`
	Username    string `json:"username"`
	TotalCount  int64  `json:"total_count"`
	DailyCount  int    `json:"daily_count"`
	DailyDate   string `json:"-"`
	LastHitAt   int64  `json:"last_hit_at"`
}

// RiskControlUserStat is a user's counter with the user.
type RiskControlUserStat struct {
	UserId     int    `json:"user_id"`
	Username   string `json:"username"`
	UserStatus int    `json:"user_status"`
	TotalCount int64  `json:"total_count"`
	DailyCount int    `json:"daily_count"`
	DailyDate  string `json:"-"`
	LastHitAt  int64  `json:"last_hit_at"`
}

// riskCounterQuery lists the counters of subjectType by sort: "today" keeps
// those with hits today, most first; "total" orders by all hits; anything
// else by the last hit. subjectId > 0 keeps one subject.
func riskCounterQuery(subjectType string, subjectId int, sort string, today string) *gorm.DB {
	tx := DB.Table("risk_control_counters AS rc").Where("rc.subject_type = ?", subjectType)
	if subjectId > 0 {
		tx = tx.Where("rc.subject_id = ?", subjectId)
	}
	switch sort {
	case "today":
		tx = tx.Where("rc.daily_date = ? AND rc.daily_count > 0", today).Order("rc.daily_count desc").Order("rc.last_hit_at desc")
	case "total":
		tx = tx.Order("rc.total_count desc").Order("rc.last_hit_at desc")
	default:
		tx = tx.Order("rc.last_hit_at desc")
	}
	return tx
}

func GetRiskControlTokenStats(tokenId int, sort string, now time.Time, offset int, limit int) ([]*RiskControlTokenStat, int64, error) {
	today := RiskDate(now)
	tx := riskCounterQuery(RiskSubjectToken, tokenId, sort, today)
	var total int64
	if err := tx.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	var stats []*RiskControlTokenStat
	err := tx.Select("rc.subject_id AS token_id, rc.total_count, rc.daily_count, rc.daily_date, rc.last_hit_at, " +
		"tk.name AS token_name, tk.status AS token_status, tk.user_id AS user_id, us.username AS username").
		Joins("LEFT JOIN tokens tk ON tk.id = rc.subject_id AND tk.deleted_at IS NULL").
		Joins("LEFT JOIN users us ON us.id = tk.user_id").
		Offset(offset).Limit(limit).Scan(&stats).Error
	for _, stat := range stats {
		if stat.DailyDate != today {
			stat.DailyCount = 0
		}
	}
	return stats, total, err
}

func GetRiskControlUserStats(userId int, sort string, now time.Time, offset int, limit int) ([]*RiskControlUserStat, int64, error) {
	today := RiskDate(now)
	tx := riskCounterQuery(RiskSubjectUser, userId, sort, today)
	var total int64
	if err := tx.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	var stats []*RiskControlUserStat
	err := tx.Select("rc.subject_id AS user_id, rc.total_count, rc.daily_count, rc.daily_date, rc.last_hit_at, " +
		"us.username AS username, us.status AS user_status").
		Joins("LEFT JOIN users us ON us.id = rc.subject_id").
		Offset(offset).Limit(limit).Scan(&stats).Error
	for _, stat := range stats {
		if stat.DailyDate != today {
			stat.DailyCount = 0
		}
	}
	return stats, total, err
}

// DisableTokenForRisk disables a token, its cache first, as SelectUpdate
// does. It returns the token as it was, nil when it does not exist.
func DisableTokenForRisk(tokenId int) (*Token, error) {
	token, err := GetTokenById(tokenId)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, err
	}
	if token.Status == common.TokenStatusDisabled {
		return token, nil
	}
	if cacheErr := invalidateTokenCacheForMutation(token.Key); cacheErr != nil {
		common.SysLog(common.LogText("failed to invalidate token cache before status update: %s", cacheErr.Error()))
	}
	if err := DB.Model(&Token{}).Where("id = ?", token.Id).Update("status", common.TokenStatusDisabled).Error; err != nil {
		return nil, err
	}
	return token, nil
}

// DisableUserTokensForRisk disables every enabled token of a user, their
// caches first, and returns how many it disabled.
func DisableUserTokensForRisk(userId int) (int64, error) {
	var tokens []Token
	if err := DB.Select("id", commonKeyCol).Where("user_id = ? AND status = ?", userId, common.TokenStatusEnabled).Find(&tokens).Error; err != nil {
		return 0, err
	}
	if len(tokens) == 0 {
		return 0, nil
	}
	if err := invalidateTokensCache(tokens); err != nil {
		common.SysLog(common.LogText("failed to invalidate token cache before batch status update: %s", err.Error()))
	}
	ids := make([]int, 0, len(tokens))
	for _, token := range tokens {
		ids = append(ids, token.Id)
	}
	result := DB.Model(&Token{}).Where("id IN ? AND status = ?", ids, common.TokenStatusEnabled).Update("status", common.TokenStatusDisabled)
	return result.RowsAffected, result.Error
}
