package controller

import (
	"errors"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

func GetRiskControlEvents(c *gin.Context) {
	pageInfo := common.GetPageQuery(c)
	filter := model.RiskControlEventFilter{Word: c.Query("word")}
	filter.UserId, _ = strconv.Atoi(c.Query("user_id"))
	filter.TokenId, _ = strconv.Atoi(c.Query("token_id"))
	filter.StartTime, _ = strconv.ParseInt(c.Query("start_timestamp"), 10, 64)
	filter.EndTime, _ = strconv.ParseInt(c.Query("end_timestamp"), 10, 64)
	events, total, err := model.GetRiskControlEvents(filter, pageInfo.GetStartIdx(), pageInfo.GetPageSize())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(events)
	common.ApiSuccess(c, pageInfo)
}

func GetRiskControlEvent(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	detail, err := model.GetRiskControlEventDetail(id, 0)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		common.ApiErrorT(c, "Risk control event not found")
		return
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, detail)
}

// hideRiskRuleConfig clears the filter instance and rule of an event shown to
// its user, so the blocked-word setup stays with the administrators.
func hideRiskRuleConfig(event *model.RiskControlEvent) {
	event.InstanceId = ""
	event.InstanceName = ""
	event.RuleId = ""
}

// GetSelfRiskControlEvents lists the blocked requests of the signed-in user.
// The user comes from the session only; a user_id query is ignored.
func GetSelfRiskControlEvents(c *gin.Context) {
	userId := c.GetInt("id")
	if userId <= 0 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	pageInfo := common.GetPageQuery(c)
	filter := model.RiskControlEventFilter{UserId: userId, Word: c.Query("word")}
	filter.TokenId, _ = strconv.Atoi(c.Query("token_id"))
	filter.StartTime, _ = strconv.ParseInt(c.Query("start_timestamp"), 10, 64)
	filter.EndTime, _ = strconv.ParseInt(c.Query("end_timestamp"), 10, 64)
	events, total, err := model.GetRiskControlEvents(filter, pageInfo.GetStartIdx(), pageInfo.GetPageSize())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	for _, event := range events {
		hideRiskRuleConfig(event)
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(events)
	common.ApiSuccess(c, pageInfo)
}

// GetSelfRiskControlEvent reads one blocked request of the signed-in user.
// Another user's event answers as not found.
func GetSelfRiskControlEvent(c *gin.Context) {
	userId := c.GetInt("id")
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 || userId <= 0 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	detail, err := model.GetRiskControlEventDetail(id, userId)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		common.ApiErrorT(c, "Risk control event not found")
		return
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	hideRiskRuleConfig(&detail.RiskControlEvent)
	common.ApiSuccess(c, detail)
}

func GetRiskControlTokenStats(c *gin.Context) {
	pageInfo := common.GetPageQuery(c)
	tokenId, _ := strconv.Atoi(c.Query("token_id"))
	stats, total, err := model.GetRiskControlTokenStats(tokenId, c.Query("sort"), time.Now(), pageInfo.GetStartIdx(), pageInfo.GetPageSize())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(stats)
	common.ApiSuccess(c, pageInfo)
}

func GetRiskControlUserStats(c *gin.Context) {
	pageInfo := common.GetPageQuery(c)
	userId, _ := strconv.Atoi(c.Query("user_id"))
	stats, total, err := model.GetRiskControlUserStats(userId, c.Query("sort"), time.Now(), pageInfo.GetStartIdx(), pageInfo.GetPageSize())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(stats)
	common.ApiSuccess(c, pageInfo)
}

type riskCounterResetRequest struct {
	SubjectType string `json:"subject_type"`
	SubjectId   int    `json:"subject_id"`
	Scope       string `json:"scope"`
}

func ResetRiskControlCounter(c *gin.Context) {
	var req riskCounterResetRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if (req.SubjectType != model.RiskSubjectToken && req.SubjectType != model.RiskSubjectUser) || req.SubjectId <= 0 || (req.Scope != "daily" && req.Scope != "all") {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if err := model.ResetRiskControlCounter(req.SubjectType, req.SubjectId, req.Scope == "all"); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccessT(c, "Counter reset", nil)
}
