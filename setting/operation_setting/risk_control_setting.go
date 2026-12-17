package operation_setting

import "github.com/QuantumNous/new-api/setting/config"

// Actions the risk control takes when a token reaches its daily threshold.
const (
	RiskTokenActionRecordOnly   = "record_only"
	RiskTokenActionDisableToken = "disable_token"
)

// Actions the risk control takes when a user reaches its daily threshold.
const (
	RiskUserActionRecordOnly       = "record_only"
	RiskUserActionDisableAllTokens = "disable_all_tokens"
	RiskUserActionDisableUser      = "disable_user"
)

// RiskControlSetting configures what happens after the request-filter plugin
// rejects a request: the record, the counters and the penalties. The words
// themselves stay in the plugin's instances.
type RiskControlSetting struct {
	Enabled bool `json:"enabled"`
	// ReturnMatchedWords names the matched words in the rejection message.
	ReturnMatchedWords bool `json:"return_matched_words"`
	// TokenDailyThreshold is the rejections a token may reach in a day
	// before TokenAction; 0 turns it off.
	TokenDailyThreshold int    `json:"token_daily_threshold"`
	TokenAction         string `json:"token_action"`
	// UserDailyThreshold is the same for a user, across its tokens.
	UserDailyThreshold   int    `json:"user_daily_threshold"`
	UserAction           string `json:"user_action"`
	PayloadRetentionDays int    `json:"payload_retention_days"`
	EmailEnabled         bool   `json:"email_enabled"`
	EmailSubject         string `json:"email_subject"`
	// EmailContent replaces {name} with the token name.
	EmailContent string `json:"email_content"`
}

var riskControlSetting = RiskControlSetting{
	Enabled:              true,
	ReturnMatchedWords:   true,
	TokenDailyThreshold:  20,
	TokenAction:          RiskTokenActionDisableToken,
	UserDailyThreshold:   0,
	UserAction:           RiskUserActionRecordOnly,
	PayloadRetentionDays: 7,
	EmailEnabled:         false,
	EmailSubject:         "【LittleAPI】APIKEY 已被禁用",
	EmailContent:         "【LittleAPI】您的 Apikey：{name} 由于多次触发风控已被禁用，您的额度不会受到影响",
}

func init() {
	config.GlobalConfig.Register("risk_control_setting", &riskControlSetting)
}

func GetRiskControlSetting() *RiskControlSetting {
	return &riskControlSetting
}
