package model

import (
	"errors"
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

var (
	ErrInvalidUserQuotaAdjustment = errors.New("invalid user quota adjustment")
	ErrUserQuotaPermission        = errors.New("cannot adjust quota for this user role")
)

// UserQuotaAdjustment is the immutable database snapshot of a committed manual
// adjustment. Pending relay deductions in the quota cache are not part of it.
type UserQuotaAdjustment struct {
	InviterID       int
	RewardDeduction int
	MainDeduction   int
	RateBPS         int
	Replayed        bool
	UserID          int
	Username        string
	Before          int
	After           int
}

func AdjustUserQuota(userID, operatorRole int, mode string, value int) (*UserQuotaAdjustment, error) {
	return AdjustUserQuotaWithRequest(userID, 0, operatorRole, mode, value, common.GetRandomString(32), false)
}

func AdjustUserQuotaWithRequest(userID, operatorID, operatorRole int, mode string, value int, requestID string, clawbackRewards bool) (*UserQuotaAdjustment, error) {
	if userID <= 0 || (mode != "add" && mode != "subtract" && mode != "override") {
		return nil, ErrInvalidUserQuotaAdjustment
	}
	if (clawbackRewards && mode != "subtract") || (mode != "override" && value <= 0) {
		return nil, ErrInvalidUserQuotaAdjustment
	}
	if value > common.MaxWalletQuota || value < -common.MaxWalletQuota {
		return nil, ErrWalletQuotaLimitExceeded
	}

	id, err := referralRequestID(operatorID, requestID)
	if err != nil {
		return nil, err
	}
	hash, err := referralRequestHash([]any{userID, mode, value, clawbackRewards})
	if err != nil {
		return nil, err
	}
	var adjustment UserQuotaAdjustment
	err = DB.Transaction(func(tx *gorm.DB) error {
		rules, err := lockReferralRules(tx)
		if err != nil {
			return err
		}
		previous, err := referralReplay(tx, "adjustment", id, hash)
		if err != nil {
			return err
		}
		if previous != nil {
			var current User
			if err := tx.First(&current, userID).Error; err != nil {
				return err
			}
			if operatorRole != common.RoleRootUser && operatorRole <= current.Role {
				return ErrUserQuotaPermission
			}
			if clawbackRewards && previous.InviterID > 0 {
				var inviter User
				if err := tx.First(&inviter, previous.InviterID).Error; err != nil {
					return err
				}
				if operatorRole != common.RoleRootUser && operatorRole <= inviter.Role {
					return ErrUserQuotaPermission
				}
			}
			adjustment = UserQuotaAdjustment{UserID: userID, Username: current.Username, Before: previous.BeforeQuota, After: previous.AfterQuota, InviterID: previous.InviterID, RewardDeduction: -previous.RewardQuota, MainDeduction: -previous.MainQuotaDelta, RateBPS: previous.RateBPS, Replayed: true}
			return nil
		}
		user, inviter, err := lockReferralUsers(tx, userID)
		if err != nil {
			return err
		}
		if operatorRole != common.RoleRootUser && operatorRole <= user.Role {
			return ErrUserQuotaPermission
		}
		if user.Quota > common.MaxWalletQuota || user.Quota < -common.MaxWalletQuota {
			return ErrWalletQuotaLimitExceeded
		}
		quota := decimal.NewFromInt(int64(value))
		switch mode {
		case "add":
			quota = decimal.NewFromInt(int64(user.Quota)).Add(quota)
		case "subtract":
			quota = decimal.NewFromInt(int64(user.Quota)).Sub(quota)
		}
		after, err := common.WalletQuotaFromDecimalStrict(quota)
		if err != nil {
			return ErrWalletQuotaLimitExceeded
		}
		entry := ReferralEntry{SourceType: "adjustment", SourceID: id, RequestHash: hash, InviteeID: userID, OperatorID: operatorID, ClawbackRewards: clawbackRewards, CreditedQuota: value, BeforeQuota: user.Quota, AfterQuota: after, Status: mode}
		if err := tx.Create(&entry).Error; err != nil {
			return err
		}
		if mode == "add" {
			if err := creditReferralTopUp(tx, userID, value, "admin_adjustment", strconv.Itoa(entry.ID)); err != nil {
				return err
			}
		}
		if clawbackRewards {
			deduction := ReferralEntry{SourceType: "admin_deduction", SourceID: strconv.Itoa(entry.ID), InviteeID: userID, OperatorID: operatorID, ClawbackRewards: true, CreditedQuota: value, RateBPS: rules.RateBPS, RuleVersion: rules.Version, Status: "no_inviter"}
			if inviter != nil {
				reward, main, err := referralClawback(inviter, value, rules.RateBPS, operatorRole)
				if err != nil {
					return err
				}
				if err := tx.Model(&User{}).Where("id = ?", inviter.Id).Updates(map[string]any{"aff_quota": gorm.Expr("aff_quota - ?", reward), "quota": gorm.Expr("quota - ?", main)}).Error; err != nil {
					return err
				}
				if err := queueReferralQuotaDelta(tx, inviter.Id, -int64(main)); err != nil {
					return err
				}
				deduction.InviterID, deduction.RewardQuota, deduction.MainQuotaDelta, deduction.Status = inviter.Id, -reward, -main, "deducted"
			}
			if err := tx.Create(&deduction).Error; err != nil {
				return err
			}
			entry.InviterID, entry.RewardQuota, entry.MainQuotaDelta, entry.RateBPS, entry.RuleVersion = deduction.InviterID, deduction.RewardQuota, deduction.MainQuotaDelta, deduction.RateBPS, deduction.RuleVersion
			if err := tx.Model(&entry).Updates(map[string]any{"inviter_id": entry.InviterID, "reward_quota": entry.RewardQuota, "main_quota_delta": entry.MainQuotaDelta, "rate_bps": entry.RateBPS, "rule_version": entry.RuleVersion}).Error; err != nil {
				return err
			}
		}
		// An unchanged override is a successful operation, including on MySQL
		// configurations that count only changed rows in RowsAffected.
		if after != user.Quota {
			result := tx.Model(&User{}).Where("id = ?", userID).Update("quota", after)
			if result.Error != nil {
				return result.Error
			}
			if result.RowsAffected != 1 {
				return gorm.ErrRecordNotFound
			}
		}
		adjustment = UserQuotaAdjustment{UserID: user.Id, Username: user.Username, Before: user.Quota, After: after, InviterID: entry.InviterID, RewardDeduction: -entry.RewardQuota, MainDeduction: -entry.MainQuotaDelta, RateBPS: entry.RateBPS}
		return queueReferralQuotaDelta(tx, userID, int64(after)-int64(user.Quota))
	})
	if err != nil {
		return nil, err
	}

	syncReferralQuotaCacheAfterCommit()
	// A credit that lifts the balance back above the reminder threshold lets
	// the low-quota reminder fire again.
	if adjustment.After > adjustment.Before {
		rearmWalletQuotaReminderIfRecovered(userID)
	}
	return &adjustment, nil
}
