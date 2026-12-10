package controller

import (
	"errors"
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

func GetReferralInfo(c *gin.Context) {
	rules, err := model.GetReferralRules()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{
		"enabled":  rules.Enabled && !rules.NeedsReview && (rules.AdminEnabled || rules.RedemptionEnabled || rules.OnlineEnabled),
		"rate_bps": rules.RateBPS,
	})
}

func GetReferralRules(c *gin.Context) {
	rules, err := model.GetReferralRules()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, rules)
}

func UpdateReferralRules(c *gin.Context) {
	var rules model.ReferralRules
	if err := c.ShouldBindJSON(&rules); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	updated, err := model.UpdateReferralRules(rules)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAuditFor(c, c.GetInt("id"), "referral.rules_update", map[string]any{"version": updated.Version, "enabled": updated.Enabled, "rate_bps": updated.RateBPS, "admin_enabled": updated.AdminEnabled, "redemption_enabled": updated.RedemptionEnabled, "online_enabled": updated.OnlineEnabled})
	common.ApiSuccess(c, updated)
}

func GetReferralEntries(c *gin.Context) {
	page, _ := strconv.Atoi(c.DefaultQuery("p", "1"))
	size, _ := strconv.Atoi(c.DefaultQuery("page_size", "20"))
	page = max(1, min(page, 1000000))
	size = max(1, min(size, 100))
	rows, total, err := model.GetReferralEntries(c.GetInt("id"), page, size)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"items": rows, "total": total})
}

func PreviewReferralRefund(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	var request struct {
		ClawbackRewards bool `json:"clawback_rewards"`
	}
	if c.Request.ContentLength != 0 {
		if err := c.ShouldBindJSON(&request); err != nil {
			common.ApiErrorT(c, "Invalid parameters")
			return
		}
	}
	preview, err := model.PreviewReferralRefund(id, c.GetInt("role"), request.ClawbackRewards)
	if err != nil {
		referralRefundError(c, err)
		return
	}
	common.ApiSuccess(c, preview)
}

func RefundReferralBalance(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	var request struct {
		ClawbackRewards bool   `json:"clawback_rewards"`
		RequestID       string `json:"request_id"`
		Fingerprint     string `json:"fingerprint"`
		ExpiresAt       int64  `json:"expires_at"`
	}
	if err := c.ShouldBindJSON(&request); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	entry, err := model.RefundReferralBalance(id, c.GetInt("id"), c.GetInt("role"), request.RequestID, request.Fingerprint, request.ExpiresAt, request.ClawbackRewards)
	if err != nil {
		referralRefundError(c, err)
		return
	}
	recordManageAuditFor(c, id, "user.refund", map[string]any{"clawback_rewards": entry.ClawbackRewards, "ledger_id": entry.ID, "quota": entry.CreditedQuota, "inviter_id": entry.InviterID, "reward_delta": entry.RewardQuota, "main_delta": entry.MainQuotaDelta, "rate_bps": entry.RateBPS})
	common.ApiSuccess(c, entry)
}

func referralRefundError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, model.ErrUserQuotaPermission):
		common.ApiErrorT(c, "No permission to update users of same or higher permission level")
	case errors.Is(err, model.ErrInvalidUserQuotaAdjustment):
		common.ApiErrorT(c, "Invalid parameters")
	default:
		common.ApiError(c, err)
	}
}
