package service

import (
	"html"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/bytedance/gopkg/util/gopool"
	"github.com/gin-gonic/gin"
)

// RiskRejection is a request the request-filter plugin rejected, as the
// risk control records it. Text is the request text without media.
type RiskRejection struct {
	InstanceID   string
	InstanceName string
	RuleID       string
	Matched      []string
	Stage        string
	Model        string
	Path         string
	Text         string
	Truncated    bool
}

func RiskControlEnabled() bool {
	return operation_setting.GetRiskControlSetting().Enabled
}

func RiskControlReturnsMatchedWords() bool {
	return operation_setting.GetRiskControlSetting().ReturnMatchedWords
}

// RecordRiskEvent records a rejection, counts it for the request's token and
// user, and applies the penalties of the thresholds they reach. A failure is
// logged and never changes the client's answer.
func RecordRiskEvent(c *gin.Context, rejection RiskRejection) {
	setting := operation_setting.GetRiskControlSetting()
	if !setting.Enabled {
		return
	}
	now := time.Now()
	userId, tokenId := c.GetInt("id"), c.GetInt("token_id")
	tokenName := c.GetString("token_name")
	matched := rejection.Matched
	if matched == nil {
		matched = []string{}
	}
	matchedJSON, err := common.Marshal(matched)
	if err != nil {
		logger.LogWarn(c, common.LogText("risk control failed to record a rejection: %s", err.Error()))
		return
	}
	event := &model.RiskControlEvent{
		CreatedAt:    now.Unix(),
		UserId:       userId,
		Username:     c.GetString("username"),
		TokenId:      tokenId,
		TokenName:    tokenName,
		ModelName:    rejection.Model,
		Path:         rejection.Path,
		Stage:        rejection.Stage,
		InstanceId:   rejection.InstanceID,
		InstanceName: rejection.InstanceName,
		RuleId:       rejection.RuleID,
		Matched:      string(matchedJSON),
		Ip:           c.ClientIP(),
		Action:       model.RiskActionRecorded,
	}
	if err := model.CreateRiskControlEvent(event, rejection.Text, rejection.Truncated); err != nil {
		logger.LogWarn(c, common.LogText("risk control failed to record a rejection: %s", err.Error()))
		return
	}

	action := model.RiskActionRecorded
	if tokenId > 0 {
		counter, err := model.HitRiskControlCounter(model.RiskSubjectToken, tokenId, now)
		if err != nil {
			logger.LogWarn(c, common.LogText("risk control failed to count a rejection of token %d: %s", tokenId, err.Error()))
		} else if setting.TokenDailyThreshold > 0 && counter.DailyCount >= setting.TokenDailyThreshold && setting.TokenAction == operation_setting.RiskTokenActionDisableToken {
			if disableRiskToken(c, tokenId, setting) {
				action = model.RiskActionTokenDisabled
			}
		}
	}
	if userId > 0 {
		counter, err := model.HitRiskControlCounter(model.RiskSubjectUser, userId, now)
		if err != nil {
			logger.LogWarn(c, common.LogText("risk control failed to count a rejection of user %d: %s", userId, err.Error()))
		} else if setting.UserDailyThreshold > 0 && counter.DailyCount >= setting.UserDailyThreshold {
			if userAction := penalizeRiskUser(c, userId, setting.UserAction); userAction != "" {
				action = userAction
			}
		}
	}
	if action == model.RiskActionRecorded {
		return
	}
	if err := model.UpdateRiskControlEventAction(event.Id, action); err != nil {
		logger.LogWarn(c, common.LogText("risk control failed to update event %d: %s", event.Id, err.Error()))
	}
}

// disableRiskToken disables a token that reached its daily threshold, starts
// its day count over, logs it for the user and, when asked, emails the user.
// It reports whether it disabled the token.
func disableRiskToken(c *gin.Context, tokenId int, setting *operation_setting.RiskControlSetting) bool {
	token, err := model.DisableTokenForRisk(tokenId)
	if err != nil {
		logger.LogWarn(c, common.LogText("risk control failed to disable token %d: %s", tokenId, err.Error()))
		return false
	}
	if token == nil {
		return false
	}
	if err := model.ResetRiskControlCounter(model.RiskSubjectToken, tokenId, false); err != nil {
		logger.LogWarn(c, common.LogText("risk control failed to reset the counter of token %d: %s", tokenId, err.Error()))
	}
	model.RecordLog(token.UserId, model.LogTypeSystem, common.NewMessage("API key {{name}} was disabled by risk control after repeated blocked requests", map[string]any{"name": token.Name}))
	if setting.EmailEnabled {
		subject := setting.EmailSubject
		content := "<p>" + strings.ReplaceAll(setting.EmailContent, "{name}", html.EscapeString(token.Name)) + "</p>"
		userId := token.UserId
		gopool.Go(func() {
			sendRiskEmail(userId, subject, content)
		})
	}
	return true
}

// sendRiskEmail emails a user at the notification email of their settings,
// else their account email; a user without either, or a server without
// email delivery, gets none.
func sendRiskEmail(userId int, subject string, content string) {
	user, err := model.GetUserById(userId, false)
	if err != nil {
		common.SysLog(common.LogText("risk control failed to load user %d for email: %s", userId, err.Error()))
		return
	}
	receiver := strings.TrimSpace(user.GetSetting().NotificationEmail)
	if receiver == "" {
		receiver = strings.TrimSpace(user.Email)
	}
	if receiver == "" {
		return
	}
	if err := common.SendEmail(subject, receiver, content); err != nil {
		common.SysLog(common.LogText("risk control failed to email user %d: %s", userId, err.Error()))
	}
}

// penalizeRiskUser applies the user action of a user that reached its daily
// threshold and returns the event action, "" when it did nothing. An
// administrator is never disabled.
func penalizeRiskUser(c *gin.Context, userId int, userAction string) string {
	switch userAction {
	case operation_setting.RiskUserActionDisableAllTokens:
		disabled, err := model.DisableUserTokensForRisk(userId)
		if err != nil {
			logger.LogWarn(c, common.LogText("risk control failed to disable the tokens of user %d: %s", userId, err.Error()))
			return ""
		}
		if disabled == 0 {
			return ""
		}
		model.RecordLog(userId, model.LogTypeSystem, common.NewMessage("All API keys were disabled by risk control after repeated blocked requests"))
		return model.RiskActionUserTokensDisabled
	case operation_setting.RiskUserActionDisableUser:
		user, err := model.GetUserById(userId, true)
		if err != nil {
			logger.LogWarn(c, common.LogText("risk control failed to load user %d: %s", userId, err.Error()))
			return ""
		}
		if user.Role >= common.RoleAdminUser || user.Status == common.UserStatusDisabled {
			return ""
		}
		user.Status = common.UserStatusDisabled
		if err := user.Update(false); err != nil {
			logger.LogWarn(c, common.LogText("risk control failed to disable user %d: %s", userId, err.Error()))
			return ""
		}
		if err := model.InvalidateUserTokensCache(userId); err != nil {
			common.SysLog(common.LogText("failed to invalidate tokens cache for user %d: %s", userId, err.Error()))
		}
		model.RecordLog(userId, model.LogTypeSystem, common.NewMessage("Account was disabled by risk control after repeated blocked requests"))
		return model.RiskActionUserDisabled
	}
	return ""
}

const riskPayloadCleanupInterval = time.Hour

// StartRiskPayloadCleanup removes the request text of risk control events
// older than the retention days, every hour. Only the master node runs it.
func StartRiskPayloadCleanup() {
	if !common.IsMasterNode {
		return
	}
	go func() {
		ticker := time.NewTicker(riskPayloadCleanupInterval)
		defer ticker.Stop()
		for {
			days := max(operation_setting.GetRiskControlSetting().PayloadRetentionDays, 1)
			before := time.Now().Add(-time.Duration(days) * 24 * time.Hour).Unix()
			if _, err := model.DeleteRiskControlPayloadsBefore(before); err != nil {
				common.SysError(common.LogText("failed to delete old risk control payloads: %s", err.Error()))
			}
			<-ticker.C
		}
	}()
}
